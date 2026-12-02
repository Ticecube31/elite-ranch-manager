import React, { createContext, useState, useContext, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { appParams } from '@/lib/app-params';
import { createAxiosClient } from '@base44/sdk/dist/utils/axios-client';

const AuthContext = createContext();

// With a weak signal the start-up checks could hang for a minute; the app opens anyway after
// this long (with no signal they fail at once). Screens then work from the herd on the phone.
const SETTINGS_WAIT_MS = 4000;

// The last answer to the start-up check is kept on the phone, so the app opens at once on later
// launches and repeats the check in the background (it rarely changes).
const SETTINGS_KEY = 'ranch_public_settings';
const USER_KEY = 'ranch_signed_in_user'; // written by api/base44Client.js

function readSaved(key) {
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

function saveSettings(settings) {
  try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* storage blocked */ }
}

function forgetSettings() {
  try { window.localStorage.removeItem(SETTINGS_KEY); } catch { /* storage blocked */ }
}

function appErrorFor(appError) {
  const reason = appError?.data?.extra_data?.reason;
  if (appError?.status !== 403 || !reason) return null;
  if (reason === 'auth_required') return { type: 'auth_required', message: 'Authentication required' };
  if (reason === 'user_not_registered') return { type: 'user_not_registered', message: 'User not registered for this app' };
  return { type: reason, message: appError.message };
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('No answer from the server')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [appPublicSettings, setAppPublicSettings] = useState(null); // Contains only { id, public_settings }

  useEffect(() => {
    if (!openFromSaved()) checkAppState();
  }, []);

  const settingsClient = () => createAxiosClient({
    baseURL: `/api/apps/public`,
    headers: { 'X-App-Id': appParams.appId },
    token: appParams.token,
    interceptResponses: true,
  });

  /** Opens the app straight away from the last start-up check; returns false when there is none. */
  const openFromSaved = () => {
    const saved = readSaved(SETTINGS_KEY);
    const savedUser = appParams.token ? readSaved(USER_KEY) : null;
    if (!saved || (appParams.token && !savedUser)) return false;
    setAppPublicSettings(saved);
    if (savedUser) {
      setUser(savedUser);
      setIsAuthenticated(true);
    }
    setIsLoadingAuth(false);
    setIsLoadingPublicSettings(false);
    checkInBackground();
    return true;
  };

  /** The start-up check, run behind an app that is already open. Only a definite answer changes anything. */
  const checkInBackground = async () => {
    try {
      const publicSettings = await settingsClient().get(`/prod/public-settings/by-id/${appParams.appId}`);
      saveSettings(publicSettings);
      setAppPublicSettings(publicSettings);
    } catch (appError) {
      const error = appErrorFor(appError);
      if (error) {
        forgetSettings();
        setAuthError(error);
      }
      return;
    }
    if (!appParams.token) return;
    try {
      const currentUser = await base44.auth.me();
      setUser(currentUser);
      setIsAuthenticated(true);
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        forgetSettings();
        setIsAuthenticated(false);
        setAuthError({ type: 'auth_required', message: 'Authentication required' });
      }
    }
  };

  const checkAppState = async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);

      // First, check app public settings (with token if available)
      // This will tell us if auth is required, user not registered, etc.
      const appClient = createAxiosClient({
        baseURL: `/api/apps/public`,
        headers: {
          'X-App-Id': appParams.appId
        },
        token: appParams.token, // Include token if available
        interceptResponses: true
      });

      try {
        const publicSettings = await withTimeout(
          appClient.get(`/prod/public-settings/by-id/${appParams.appId}`),
          SETTINGS_WAIT_MS
        );
        setAppPublicSettings(publicSettings);
        saveSettings(publicSettings);

        // If we got the app public settings successfully, check if user is authenticated
        if (appParams.token) {
          await checkUserAuth();
        } else {
          setIsLoadingAuth(false);
          setIsAuthenticated(false);
        }
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        console.error('App state check failed:', appError);

        // Handle app-level errors
        if (appError.status === 403 && appError.data?.extra_data?.reason) {
          const reason = appError.data.extra_data.reason;
          if (reason === 'auth_required') {
            setAuthError({
              type: 'auth_required',
              message: 'Authentication required'
            });
          } else if (reason === 'user_not_registered') {
            setAuthError({
              type: 'user_not_registered',
              message: 'User not registered for this app'
            });
          } else {
            setAuthError({
              type: reason,
              message: appError.message
            });
          }
          setIsLoadingAuth(false);
        } else {
          // No signal or no answer: open the app and work from the phone.
          setAuthError({
            type: 'unknown',
            message: appError.message || 'Failed to load app'
          });
          if (appParams.token) await checkUserAuth();
          else setIsLoadingAuth(false);
        }
        setIsLoadingPublicSettings(false);
      }
    } catch (error) {
      console.error('Unexpected error:', error);
      setAuthError({
        type: 'unknown',
        message: error.message || 'An unexpected error occurred'
      });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  };

  const checkUserAuth = async () => {
    try {
      // Now check if the user is authenticated (answers from the phone when there is no signal)
      setIsLoadingAuth(true);
      const currentUser = await base44.auth.me();
      setUser(currentUser);
      setIsAuthenticated(true);
      setIsLoadingAuth(false);
    } catch (error) {
      console.error('User auth check failed:', error);
      setIsLoadingAuth(false);
      setIsAuthenticated(false);

      // If user auth fails, it might be an expired token
      if (error.status === 401 || error.status === 403) {
        setAuthError({
          type: 'auth_required',
          message: 'Authentication required'
        });
      }
    }
  };

  const logout = (shouldRedirect = true) => {
    setUser(null);
    setIsAuthenticated(false);

    if (shouldRedirect) {
      // Use the SDK's logout method which handles token cleanup and redirect
      base44.auth.logout(window.location.href);
    } else {
      // Just remove the token without redirect
      base44.auth.logout();
    }
  };

  const navigateToLogin = () => {
    // Use the SDK's redirectToLogin method
    base44.auth.redirectToLogin(window.location.href);
  };

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated,
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      logout,
      navigateToLogin,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

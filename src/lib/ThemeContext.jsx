/**
 * Theme: one palette for the whole app (tokens in index.css), shown in light, dark or
 * high-contrast mode. The chosen mode is remembered on this device.
 */
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const STORAGE_KEY = 'rm_theme_mode';
const ThemeCtx = createContext({ mode: 'light', setMode: () => {}, headerStyle: {} });

function savedMode() {
  try {
    return localStorage.getItem(STORAGE_KEY) || 'light';
  } catch {
    return 'light';
  }
}

export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(savedMode);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', mode === 'dark');
    root.classList.toggle('high-contrast', mode === 'high-contrast');
  }, [mode]);

  const setMode = useCallback((next) => {
    setModeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private browsing can refuse storage; the mode still applies for this visit.
    }
  }, []);

  // headerStyle stays in the value for screens that still read it; the header is no longer recoloured per section.
  return <ThemeCtx.Provider value={{ mode, setMode, headerStyle: {} }}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);

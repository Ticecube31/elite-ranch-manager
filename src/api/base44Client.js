import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';
import { initOfflineStore } from '@/lib/offline/store';

const { appId, token, functionsVersion, appBaseUrl } = appParams;

const client = createClient({
  appId,
  token,
  functionsVersion,
  serverUrl: '',
  requiresAuth: false,
  appBaseUrl
});

// Every table goes through the offline store (lib/offline/store.js): the herd is kept on the
// phone so the app works with no signal, and changes made without signal are sent when it
// returns. list() and filter() calls without a limit get a high one, because every screen
// needs the whole herd (tag lookups, duplicate checks, mother matching).
const entities = initOfflineStore(client, { appId });

// Who is signed in is remembered on the phone, so a weak signal neither stalls a save
// (history rows record who made them) nor shows a signed-in user as signed out.
const USER_KEY = 'ranch_signed_in_user';
const ME_WAIT_MS = 5000;

function hasToken() {
  try {
    return Boolean(appParams.token || window.localStorage.getItem('base44_access_token'));
  } catch {
    return false;
  }
}

function rememberedUser() {
  try {
    const saved = window.localStorage.getItem(USER_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

async function me() {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('No answer from the server')), ME_WAIT_MS);
  });
  try {
    const user = await Promise.race([client.auth.me(), timeout]);
    try { window.localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch { /* storage blocked */ }
    return user;
  } catch (error) {
    if (error && error.status) {
      // The server answered: nobody is signed in.
      try { window.localStorage.removeItem(USER_KEY); } catch { /* storage blocked */ }
      throw error;
    }
    const saved = hasToken() ? rememberedUser() : null;
    if (saved) return saved;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

const auth = new Proxy(client.auth, {
  get(target, prop) {
    if (prop === 'me') return me;
    const value = target[prop];
    return typeof value === 'function' ? value.bind(target) : value;
  },
});

export const base44 = new Proxy(client, {
  get(target, prop) {
    if (prop === 'entities') return entities;
    if (prop === 'auth') return auth;
    return target[prop];
  },
});

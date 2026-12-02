/**
 * Registers the service worker that lets the app open with no signal (public/ranch-sw.js),
 * and offers a reload when a new version of the app has been published.
 */
import { toast } from 'sonner';
import { isIframe } from '@/lib/utils';

// The host may serve the worker at either address; the one that works is remembered.
const WORKER_URLS = ['/ranch-sw.js', '/sw.js'];
const WORKER_KEY = 'ranch_sw_url';
const UPDATE_CHECK_MS = 30 * 60 * 1000;

/** The path of the page's main script, which changes with every release. */
function entryScript(doc) {
  const script = doc.querySelector('script[type="module"][src*="/assets/"]');
  return script ? new URL(script.getAttribute('src'), window.location.href).pathname : null;
}

async function register() {
  let preferred = null;
  try { preferred = window.localStorage.getItem(WORKER_KEY); } catch { /* storage blocked */ }
  const order = WORKER_URLS.includes(preferred)
    ? [preferred, ...WORKER_URLS.filter((url) => url !== preferred)]
    : WORKER_URLS;
  for (const url of order) {
    try {
      const registration = await navigator.serviceWorker.register(url, { scope: '/' });
      try { window.localStorage.setItem(WORKER_KEY, url); } catch { /* storage blocked */ }
      return registration;
    } catch (error) {
      console.warn(`Offline launch: no service worker at ${url}:`, error?.message || error);
    }
  }
  return null;
}

let updateShown = false;

/** Asks the worker to save the release whose main script is `entry`; resolves when done (or after 10 s). */
function saveRelease(entry) {
  return new Promise((resolve) => {
    const worker = navigator.serviceWorker.controller;
    if (!worker || typeof MessageChannel === 'undefined') return resolve();
    const channel = new MessageChannel();
    const timer = setTimeout(resolve, 10000);
    channel.port1.onmessage = () => { clearTimeout(timer); resolve(); };
    worker.postMessage({ type: 'save-app', entry }, [channel.port2]);
  });
}

async function checkForUpdate(registration) {
  if (updateShown || navigator.onLine === false) return;
  registration.update().catch(() => {});
  const current = entryScript(document);
  if (!current) return;
  try {
    const response = await fetch('/', { cache: 'no-store' });
    if (!response.ok) return;
    const latest = entryScript(new DOMParser().parseFromString(await response.text(), 'text/html'));
    if (latest && latest !== current) {
      updateShown = true;
      toast('A new version of the app is ready', {
        id: 'app-update',
        duration: Infinity,
        // The phone opens its saved copy of the app, so save the new release before reloading.
        action: { label: 'Reload', onClick: () => saveRelease(latest).then(() => window.location.reload()) },
      });
    }
  } catch {
    // No signal; the next check will try again.
  }
}

const isStandalone = () =>
  window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;

export function registerServiceWorker() {
  if (import.meta.env.DEV || isIframe || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  const start = async () => {
    const registration = await register();
    if (!registration) return;

    // Ask the phone not to clear the saved app and herd when space runs low (home-screen app only:
    // some desktop browsers show a permission prompt for this).
    if (isStandalone()) navigator.storage?.persist?.().catch(() => {});

    // This page loaded before the worker was running, so ask it to save the app now.
    navigator.serviceWorker.ready
      .then((ready) => ready.active?.postMessage({ type: 'save-app', entry: entryScript(document) }))
      .catch(() => {});

    // The saved copy opens first, so look for a newer release right after opening.
    setTimeout(() => checkForUpdate(registration), 3000);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) checkForUpdate(registration);
    });
    window.addEventListener('online', () => checkForUpdate(registration));
    setInterval(() => checkForUpdate(registration), UPDATE_CHECK_MS);
  };

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

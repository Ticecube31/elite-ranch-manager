/* Elite Ranch Manager: lets the app open on the phone with no signal.
 *
 * Pages: the copy of the app saved on the phone opens at once, signal or not, and the page is
 * fetched in the background to save any newer release (the app then offers "Reload"). With
 * nothing saved yet, the network answers. A page that loads from the network is saved with the
 * app files it names, and it replaces the previous copy only once those files are saved, so the
 * saved copy always opens.
 * App files (/assets/): their names change with every release, so a saved file never goes stale.
 * Fonts: served from the phone and refreshed in the background.
 * Data (/api/) is left to the app, which keeps its own copy of the herd (src/lib/offline).
 *
 * public/sw.js is an identical copy: the host may serve the worker at either address.
 */
const SHELL_CACHE = 'ranch-shell-v1';  // keep: holds the saved app between releases
const ASSET_CACHE = 'ranch-assets-v1';
const FONT_CACHE = 'ranch-fonts-v1';
const KNOWN_CACHES = [SHELL_CACHE, ASSET_CACHE, FONT_CACHE];
const SHELL_KEY = '/__ranch_shell__';
const RELEASES_KEY = '/__ranch_releases__';
const NAV_WAIT_MS = 4000;
const MAX_ASSETS = 160; // two releases of ~40 files each, plus room
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const KEPT_HEADERS = ['content-type', 'content-security-policy', 'permissions-policy', 'referrer-policy', 'x-content-type-options'];
// Sign-in and platform pages always come from the network.
const NETWORK_ONLY = /^\/(api|static|auth|oauth|login|logout)(\/|$)/;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(saveApp().catch(() => {}));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith('ranch-') && !KNOWN_CACHES.includes(name))
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

// The page asks for the app to be saved after it registers the worker (its own load came
// before the worker was running), and again before it reloads into a new release. It names the
// main script it wants, so an up-to-date copy is kept; a reply port is told when saving is done.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'save-app') return;
  const reply = event.ports && event.ports[0];
  event.waitUntil((async () => {
    const saved = await caches.open(SHELL_CACHE).then((cache) => cache.match(SHELL_KEY));
    if (saved && data.entry && (await saved.text()).includes(data.entry)) return;
    await saveApp();
  })().catch(() => {}).finally(() => reply && reply.postMessage('saved')));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    if (url.origin === self.location.origin && !NETWORK_ONLY.test(url.pathname)) event.respondWith(openPage(event));
    return;
  }
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/assets/')) event.respondWith(appFile(request));
    return;
  }
  if (FONT_HOSTS.includes(url.hostname)) event.respondWith(font(event));
});

// ── Pages ──────────────────────────────────────────────────────────────────────────

function isAppPage(response) {
  return Boolean(response) && response.ok && response.type === 'basic' && !response.redirected &&
    (response.headers.get('content-type') || '').includes('text/html');
}

function openPage(event) {
  // Keep the worker alive until the page that came from the network has been saved.
  let finish;
  event.waitUntil(new Promise((resolve) => {
    finish = resolve;
    setTimeout(resolve, 30000);
  }));

  const network = fetch(event.request).then((response) => {
    if (isAppPage(response)) saveApp(response.clone()).catch(() => {}).finally(finish);
    else finish();
    return response;
  }, (error) => {
    finish();
    throw error;
  });

  network.catch(() => {}); // with a saved copy open, a failed background fetch is expected
  return caches.open(SHELL_CACHE)
    .then((cache) => cache.match(SHELL_KEY))
    .catch(() => null)
    .then((saved) => {
      if (saved) return saved;
      // Nothing saved yet: the network, or a server error page after NAV_WAIT_MS of nothing.
      return Promise.race([network, wait(NAV_WAIT_MS).then(() => null)])
        .catch(() => null)
        .then((response) => response || network);
    });
}

// ── Saving the app ───────────────────────────────────────────────────────────────

let saving = Promise.resolve();

/** Saves the app page and its files; with no page given, fetches the start page. One save at a time. */
function saveApp(response) {
  const run = async () => storeRelease(response || await fetch('/', { cache: 'no-store' }));
  saving = saving.catch(() => {}).then(run);
  return saving;
}

/** The /assets/ files a page, script or stylesheet names. */
function filesIn(text, from) {
  const found = new Set();
  const add = (name) => found.add('/assets/' + name);
  const absolute = /(?:^|[^\w/.-])\/?assets\/([\w.-]+\.(?:js|css|woff2?|ttf|png|jpe?g|svg|gif|webp|ico))/g;
  for (const match of text.matchAll(absolute)) add(match[1]);
  if (from.startsWith('/assets/')) {
    for (const match of text.matchAll(/["'`]\.\/([\w.-]+\.(?:js|css))["'`]/g)) add(match[1]);
  }
  return [...found];
}

async function cachedOrFetch(cache, path) {
  const saved = await cache.match(path, { ignoreVary: true });
  if (saved) return saved;
  try {
    const response = await fetch(path);
    if (!response.ok || response.type !== 'basic') return null;
    await cache.put(path, response.clone());
    return response;
  } catch {
    return null;
  }
}

function keptHeaders(headers) {
  const out = new Headers();
  KEPT_HEADERS.forEach((name) => {
    const value = headers.get(name);
    if (value) out.set(name, value);
  });
  if (!out.has('content-type')) out.set('content-type', 'text/html; charset=utf-8');
  return out;
}

async function storeRelease(response) {
  if (!isAppPage(response)) return;
  const html = await response.text();
  const pageFiles = filesIn(html, '/');
  if (!pageFiles.some((file) => file.endsWith('.js'))) return; // not the app page (an error page, say)

  const assets = await caches.open(ASSET_CACHE);
  const all = new Set(pageFiles);
  const missing = new Set();
  // Each script names the scripts it loads later (screens load on first use, and some of those
  // load their own parts, such as the PDF maker), so every script found is read in turn.
  // The stylesheet names the fonts.
  const queue = [...pageFiles];
  while (queue.length) {
    const file = queue.shift();
    const saved = await cachedOrFetch(assets, file);
    if (!saved) { missing.add(file); continue; }
    if (!/\.(js|css)$/.test(file)) continue;
    const text = await saved.clone().text();
    filesIn(text, file).forEach((name) => {
      if (!all.has(name)) { all.add(name); queue.push(name); }
    });
    if (file.endsWith('.css')) await saveFonts(text);
  }
  // Switch to this release only once the files the page itself loads are on the phone.
  if (pageFiles.some((file) => missing.has(file))) return;

  const shell = await caches.open(SHELL_CACHE);
  await shell.put(SHELL_KEY, new Response(html, { headers: keptHeaders(response.headers) }));
  await recordRelease(shell, assets, [...all].filter((file) => !missing.has(file)));
}

const sameFiles = (a, b) => a.length === b.length && a.every((file) => b.includes(file));

/** Keeps the files of this release and the one before; files only older releases used are removed. */
async function recordRelease(shell, assets, files) {
  const savedList = await shell.match(RELEASES_KEY);
  const releases = savedList ? await savedList.json().catch(() => []) : [];
  const next = [files, ...releases.filter((release) => !sameFiles(release, files))].slice(0, 5);
  await shell.put(RELEASES_KEY, new Response(JSON.stringify(next), { headers: { 'content-type': 'application/json' } }));

  const keep = new Set([...next[0], ...(next[1] || [])]);
  const old = new Set(next.slice(2).flat());
  for (const request of await assets.keys()) {
    const path = new URL(request.url).pathname;
    if (!keep.has(path) && old.has(path)) await assets.delete(request);
  }
  // Files saved while browsing that no release names: keep the newest few.
  const keys = await assets.keys();
  if (keys.length > MAX_ASSETS) {
    const loose = keys.filter((request) => !keep.has(new URL(request.url).pathname));
    for (const request of loose.slice(0, keys.length - MAX_ASSETS)) await assets.delete(request);
  }
}

// ── App files and fonts ────────────────────────────────────────────────────────

async function appFile(request) {
  const cache = await caches.open(ASSET_CACHE);
  const saved = await cache.match(request, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') cache.put(request, response.clone()).catch(() => {});
  return response;
}

const fontRequest = (url) => fetch(url, { mode: 'cors', credentials: 'omit' });

/** The Google Fonts the stylesheet imports (Latin letters only), so text looks the same offline.
 *  The address holds semicolons (wght@400;500;...), so it ends only at a quote, bracket or space. */
async function saveFonts(css) {
  const cache = await caches.open(FONT_CACHE);
  const imports = [...css.matchAll(/@import\s*(?:url\()?\s*["']?(https:\/\/fonts\.googleapis\.com\/[^"')\s]+)/g)].map((match) => match[1]);
  for (const url of imports) {
    try {
      let sheet = await cache.match(url);
      if (!sheet) {
        const response = await fontRequest(url);
        if (!response.ok) continue;
        await cache.put(url, response.clone());
        sheet = response;
      }
      const text = await sheet.text();
      const files = [...text.matchAll(/\/\*\s*latin(?:-ext)?\s*\*\/\s*@font-face\s*{[^}]*?url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((match) => match[1]);
      for (const file of new Set(files)) {
        if (await cache.match(file)) continue;
        const response = await fontRequest(file).catch(() => null);
        if (response && response.ok) await cache.put(file, response);
      }
    } catch {
      // Fonts are a nicety; the app works with the phone's own fonts.
    }
  }
}

async function font(event) {
  const url = event.request.url;
  const cache = await caches.open(FONT_CACHE);
  const saved = await cache.match(url);
  const fresh = fontRequest(url).then((response) => {
    if (response.ok) cache.put(url, response.clone()).catch(() => {});
    return response;
  });
  if (saved) {
    event.waitUntil(fresh.catch(() => {}));
    return saved;
  }
  // Nothing saved and no signal: an empty stylesheet (the phone's own fonts are used) or a plain miss.
  return fresh.catch(() => (url.includes('fonts.googleapis.com')
    ? new Response('', { headers: { 'content-type': 'text/css' } })
    : Response.error()));
}

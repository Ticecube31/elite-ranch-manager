/**
 * Minimal key-value storage on the phone (IndexedDB), used by the offline store.
 * If IndexedDB cannot be opened, values are kept in memory for this visit only.
 */
const DB_NAME = 'ranch-offline';
const STORE = 'kv';

const memory = new Map();
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      // Safari can close an idle connection while the app sits in the background; reopen on next use.
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB open was blocked'));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

export async function kvGet(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result === undefined ? memory.get(key) : request.result);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return memory.get(key);
  }
}

export async function kvSet(key, value) {
  memory.set(key, value);
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Kept in memory only; it will be written on the next successful save.
  }
}

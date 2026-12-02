/**
 * Offline store: keeps the herd on this phone so the app works with no signal.
 *
 * Every screen reads and writes through base44.entities, and base44Client.js routes those
 * calls through here.
 *  - Reads: once a table is on the phone (IndexedDB), the phone copy answers at once and the
 *    table is brought up to date in the background (at most once every FRESH_MS); when that
 *    download changes anything, the screens re-read. Before the first download, the server
 *    answers, or the copy after READ_WAIT_MS with a weak signal.
 *  - Writes: sent straight to the server when there is signal and nothing else is waiting.
 *    Otherwise the change is saved on the phone, shown at once, and queued; the queue is
 *    sent in order when the signal returns.
 *  - A record created with no signal gets a temporary id ("local-…"). When the server
 *    assigns the real id, every queued change that points at the temporary id is rewritten,
 *    and the temporary id keeps resolving to the real record.
 *  - A change the server refuses (as opposed to a lost connection) is set aside as failed so
 *    the rest of the queue can go through; the status bar offers to retry or discard it.
 */
import { kvGet, kvSet } from './idb';

export const OFFLINE_ENTITIES = ['Animals', 'AnimalEvents', 'CalvingSeasons', 'Pastures', 'SortingSessions', 'AnimalMovements', 'RanchSettings', 'AuditLog'];
const DOWNLOAD_ENTITIES = OFFLINE_ENTITIES.filter((name) => name !== 'AuditLog');
// Tables whose changes are queued with no signal but whose rows are not kept on the phone.
const QUEUE_ONLY = new Set(['AuditLog']);
const TEMP_PREFIX = 'local-';
const PAGE = 5000;
let READ_WAIT_MS = 4000;        // weak signal: answer from the phone after this long
let WRITE_WAIT_MS = 8000;       // weak signal: keep the change on the phone after this long
let PROBE_MS = 15000;           // while offline, how often to check for signal
const REFRESH_EVERY_MS = 2 * 60 * 1000;
// A read answered from the phone downloads its table again only when the last download is older
// than this, so moving between tabs costs no data and never waits on the signal.
const FRESH_MS = 60 * 1000;
const SLOW = Symbol('slow');

// Field defaults the server fills in, so records made offline look the same in lists and counts.
const DEFAULTS = {
  Animals: { status: 'Alive', is_archived: false, twin: false },
  SortingSessions: { status: 'Active', left_count: 0, right_count: 0, total_sorted: 0, left_pen_label: 'Left', right_pen_label: 'Right' },
  Pastures: { current_herd_count: 0, status: 'Inactive' },
  CalvingSeasons: { total_animals: 0 },
};

let sdk = null;          // the SDK's own entity handlers
let appId = null;
let readyPromise = Promise.resolve();
let isReady = false;
const base = {};         // entity -> Map(id -> record), as last received from the server
let outbox = [];         // queued changes, oldest first
let failed = [];         // changes the server refused
let idMap = {};          // temporary id -> server id
let meta = { lastSync: null, fullAt: {} };
let online = typeof navigator === 'undefined' || navigator.onLine !== false;
let syncing = false;
let downloading = false;
let seq = 0;
let version = 0;
let viewCache = {};
let snapshot = null;
let changeHandler = null;
let probeTimer = null;
let retryTimer = null;
let kickTimer = null;
let flushTimer = null;
let queueTimer = null;
let stopped = false;
const dirty = new Set();
const revalidating = {};  // entity -> background download in progress
const writeEpoch = {};    // entity -> count of server answers applied, to spot writes during a download
const listeners = new Set();

OFFLINE_ENTITIES.forEach((name) => { base[name] = new Map(); });

// ── Small helpers ──────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isTemp = (value) => typeof value === 'string' && value.startsWith(TEMP_PREFIX);
const newTempId = () => TEMP_PREFIX + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
// Same shape as the server's timestamps (UTC, microseconds, no zone letter), so sorting mixes cleanly.
const stamp = (date = new Date()) => date.toISOString().replace('Z', '000');
const parseStamp = (value) => {
  if (!value) return 0;
  const text = String(value);
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : text + 'Z') || 0;
};
const isOptions = (value) => typeof value === 'object' && value !== null;

function clone(value) {
  if (value === undefined || value === null) return value;
  try {
    return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}

function deepMap(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((item) => deepMap(item, fn));
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out = {};
    for (const key of Object.keys(value)) out[key] = deepMap(value[key], fn);
    return out;
  }
  return value;
}

/** Swap temporary ids that the server has since replaced for the real ones. */
const resolveIds = (value) => deepMap(value, (text) => (isTemp(text) && idMap[text] ? idMap[text] : text));

/** True when the value still points at a record the server has not created yet. */
function hasTemp(value) {
  let found = false;
  deepMap(value, (text) => {
    if (isTemp(text) && !idMap[text]) found = true;
    return text;
  });
  return found;
}

/** A lost connection, as opposed to the server answering with an error. */
export function isNetworkError(error) {
  if (!error) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (error.status) return false;
  const code = error.code || (error.originalError && error.originalError.code);
  if (code === 'ERR_NETWORK' || code === 'ECONNABORTED' || code === 'ETIMEDOUT') return true;
  return /network|failed to fetch|load failed|timed? ?out|aborted/i.test(String(error.message || ''));
}

function errorText(error) {
  const data = error && error.data;
  return (data && ((data.error && data.error.message) || data.message || data.detail)) || (error && error.message) || 'The server refused this change.';
}

function notFound(entity, id) {
  const error = new Error(`${entity} ${id} is not on this phone`);
  error.status = 404;
  return error;
}

// ── Local queries ──────────────────────────────────────────────────────────

const getPath = (record, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), record);

function same(a, b) {
  if (Array.isArray(a)) return a.some((item) => same(item, b));
  if (a === b) return true;
  return (a === null || a === undefined) && (b === null || b === undefined);
}

function compare(a, b) {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : 1;
}

/** Evaluates the simple Mongo-style filters the screens use: equality, $in, $ne, ranges, $or/$and. */
export function matches(record, query) {
  if (!query) return true;
  return Object.entries(query).every(([key, condition]) => {
    if (key === '$or') return condition.some((part) => matches(record, part));
    if (key === '$and') return condition.every((part) => matches(record, part));
    const value = getPath(record, key);
    const isOperator = condition && typeof condition === 'object' && !Array.isArray(condition) &&
      Object.keys(condition).some((name) => name.startsWith('$'));
    if (!isOperator) return same(value, condition);
    return Object.entries(condition).every(([op, arg]) => {
      switch (op) {
        case '$eq': return same(value, arg);
        case '$ne': return !same(value, arg);
        case '$in': return (arg || []).some((item) => same(value, item));
        case '$nin': return !(arg || []).some((item) => same(value, item));
        case '$gt': return value != null && compare(value, arg) > 0;
        case '$gte': return value != null && compare(value, arg) >= 0;
        case '$lt': return value != null && compare(value, arg) < 0;
        case '$lte': return value != null && compare(value, arg) <= 0;
        case '$exists': return (value !== undefined && value !== null) === Boolean(arg);
        case '$regex': return new RegExp(arg, condition.$options || '').test(String(value ?? ''));
        case '$options': return true;
        default: return false;
      }
    });
  });
}

/** Sorts like the server: "-field" for newest first; empty values first going up, last going down. */
function sortRows(rows, sort) {
  if (!sort || typeof sort !== 'string') return rows;
  const keys = sort.split(',').map((part) => part.trim()).filter(Boolean).map((part) =>
    part.startsWith('-') ? { key: part.slice(1), dir: -1 } : { key: part.replace(/^\+/, ''), dir: 1 });
  return [...rows].sort((a, b) => {
    for (const { key, dir } of keys) {
      const result = compare(getPath(a, key), getPath(b, key));
      if (result !== 0) return result * dir;
    }
    // Ties (records saved in one batch share a timestamp) fall back to record id, so the order
    // stays the same from one read to the next.
    return compare(a.id, b.id) * (keys[0] ? keys[0].dir : 1);
  });
}

function pick(record, fields) {
  const names = Array.isArray(fields) ? fields : String(fields).split(',');
  const out = { id: record.id };
  names.forEach((name) => { out[name.trim()] = record[name.trim()]; });
  return out;
}

// ── The record set each screen sees: the server's copy with queued changes applied ──

function bump() {
  version += 1;
}

function applyOp(map, op) {
  if (op.type === 'create') {
    map.set(op.id, { ...op.record });
  } else if (op.type === 'update') {
    const current = map.get(op.id);
    if (current) map.set(op.id, { ...current, ...op.data, updated_date: op.stamp });
  } else if (op.type === 'delete') {
    map.delete(op.id);
  }
}

function view(entity) {
  const cached = viewCache[entity];
  if (cached && cached.version === version) return cached.map;
  const map = new Map(base[entity] || []);
  for (const op of outbox) if (op.entity === entity) applyOp(map, op);
  viewCache[entity] = { version, map };
  return map;
}

function localRead(entity, kind, args) {
  const map = view(entity);
  if (kind === 'get') {
    const record = map.get(args.id);
    if (!record) throw notFound(entity, args.id);
    return clone(record);
  }
  let rows = [...map.values()];
  if (kind === 'filter') rows = rows.filter((record) => matches(record, args.query));
  rows = sortRows(rows, args.sort);
  const skip = args.skip || 0;
  rows = rows.slice(skip, skip + (args.limit || PAGE));
  if (args.fields) rows = rows.map((record) => pick(record, args.fields));
  return rows.map(clone);
}

function signature(entity) {
  let latest = '';
  for (const record of base[entity].values()) if (record.updated_date && record.updated_date > latest) latest = record.updated_date;
  return `${base[entity].size}:${latest}`;
}

const pendingFor = (entity) => !QUEUE_ONLY.has(entity) && outbox.some((op) => op.entity === entity);
const hasCopy = (entity) => Boolean(meta.fullAt[entity]) || base[entity].size > 0;

// ── Saving to the phone ────────────────────────────────────────────────────

function markDirty(entity) {
  if (entity) dirty.add(entity);
  if (!flushTimer) flushTimer = setTimeout(flushBase, 400);
}

async function flushBase() {
  flushTimer = null;
  const names = [...dirty];
  dirty.clear();
  await Promise.all(names.map((name) => kvSet('base:' + name, [...base[name].values()])));
  await kvSet('meta', meta);
}

// Queue, failures and the id map are saved at once: they hold work not yet on the server.
async function saveQueue() {
  const keys = Object.keys(idMap);
  if (keys.length > 2000) idMap = Object.fromEntries(keys.slice(-1000).map((key) => [key, idMap[key]]));
  await Promise.all([kvSet('outbox', outbox), kvSet('failed', failed), kvSet('idmap', idMap)]);
}

async function load() {
  const [savedOutbox, savedFailed, savedIds, savedMeta, ...saved] = await Promise.all([
    kvGet('outbox'), kvGet('failed'), kvGet('idmap'), kvGet('meta'),
    ...OFFLINE_ENTITIES.map((name) => kvGet('base:' + name)),
  ]);
  outbox = (savedOutbox || []).map((op) => ({ ...op, inflight: false }));
  failed = savedFailed || [];
  idMap = savedIds || {};
  meta = { lastSync: null, fullAt: {}, ...(savedMeta || {}) };
  OFFLINE_ENTITIES.forEach((name, i) => {
    base[name] = new Map((saved[i] || []).filter((record) => record && record.id).map((record) => [record.id, record]));
  });
  seq = [...outbox, ...failed].reduce((max, op) => Math.max(max, op.seq || 0), 0);
  bump();
}

// ── Status for the screens ─────────────────────────────────────────────────

function emit() {
  snapshot = null;
  listeners.forEach((listener) => {
    try { listener(); } catch { /* a screen's listener must not stop the others */ }
  });
}

function changed(entities) {
  if (changeHandler) {
    try { changeHandler(entities || DOWNLOAD_ENTITIES); } catch { /* ignore */ }
  }
}

const ENTITY_LABEL = {
  Animals: 'Animal', AnimalEvents: 'History entry', CalvingSeasons: 'Calving season', Pastures: 'Pasture',
  SortingSessions: 'Sorting session', AnimalMovements: 'Pasture move', RanchSettings: 'Ranch settings', AuditLog: 'Change log entry',
};

function describeOp(op) {
  const record = (op.type === 'create' ? op.record : view(op.entity).get(op.id) || base[op.entity].get(op.id)) || {};
  const data = { ...record, ...(op.data || {}) };
  let what = ENTITY_LABEL[op.entity] || op.entity;
  if (op.entity === 'Animals' && data.tag_number) what = `Animal #${data.tag_number}`;
  else if (op.entity === 'AnimalEvents' && data.summary) what = data.summary;
  else if (op.entity === 'SortingSessions' && data.session_name) what = data.session_name;
  else if (op.entity === 'Pastures' && data.pasture_name) what = data.pasture_name;
  else if (op.entity === 'AnimalMovements' && data.to_location) what = `Move to ${data.to_location}`;
  else if (op.entity === 'CalvingSeasons' && (data.label || data.year)) what = data.label || `Calving Season ${data.year}`;
  const action = { create: 'Add', update: 'Change', delete: 'Delete' }[op.type] || op.type;
  return { seq: op.seq, entity: op.entity, action, what, error: op.error || op.lastError || null, at: op.at };
}

export function getStatus() {
  if (!snapshot) {
    snapshot = {
      ready: isReady,
      online,
      syncing,
      downloading,
      pending: outbox.length,
      failed: failed.map(describeOp),
      lastSync: meta.lastSync,
      hasCopy: DOWNLOAD_ENTITIES.every((name) => Boolean(meta.fullAt[name])),
    };
  }
  return snapshot;
}

/** How many records of each table are on this phone, queued changes included. */
export function getCounts() {
  const counts = {};
  DOWNLOAD_ENTITIES.forEach((name) => { counts[name] = view(name).size; });
  return counts;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Called with the entity names whose data changed in the background, so screens can refetch. */
export function setChangeHandler(handler) {
  changeHandler = handler;
}

// ── Signal ─────────────────────────────────────────────────────────────────

function goOffline() {
  if (online) {
    online = false;
    bump();
    emit();
  }
  if (!probeTimer && typeof window !== 'undefined') probeTimer = setInterval(probe, PROBE_MS);
}

function goOnline() {
  if (probeTimer) {
    clearInterval(probeTimer);
    probeTimer = null;
  }
  if (!online) {
    online = true;
    bump();
    emit();
  }
  kick();
  refresh();
}

/** Checks for signal by asking the server a tiny public question. */
export async function probe() {
  if (stopped) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (typeof fetch !== 'function' || !appId) return false;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller && controller.abort(), 5000);
  try {
    const response = await fetch(`/api/apps/public/prod/public-settings/by-id/${appId}`, {
      cache: 'no-store',
      headers: { 'X-App-Id': appId },
      signal: controller ? controller.signal : undefined,
    });
    if (response.status < 500) {
      goOnline();
      return true;
    }
  } catch {
    // still offline
  } finally {
    clearTimeout(timer);
  }
  return false;
}

// ── Reads ──────────────────────────────────────────────────────────────────

function callRead(entity, kind, args) {
  const handler = sdk[entity];
  if (kind === 'get') return handler.get(args.id);
  if (kind === 'list') return handler.list(args.sort, args.limit || PAGE, args.skip, args.fields);
  return handler.filter(args.query, args.sort, args.limit || PAGE, args.skip, args.fields);
}

function absorb(entity, kind, args, result) {
  if (QUEUE_ONLY.has(entity)) return false;
  const before = signature(entity);
  const map = base[entity];
  if (kind === 'get') {
    if (result && result.id) map.set(result.id, result);
  } else if (Array.isArray(result) && !args.fields) {
    const complete = !args.skip && result.length < (args.limit || PAGE);
    if (kind === 'list' && complete) {
      base[entity] = new Map(result.filter((record) => record && record.id).map((record) => [record.id, record]));
      meta.fullAt[entity] = Date.now();
      markDirty();
    } else {
      if (kind === 'filter' && complete) {
        const returned = new Set(result.map((record) => record && record.id));
        for (const [id, record] of map) if (!returned.has(id) && matches(record, args.query)) map.delete(id);
      }
      result.forEach((record) => { if (record && record.id) map.set(record.id, record); });
    }
  }
  // Any edit moves updated_date forward and any add or removal changes the count, so an
  // unchanged signature means the phone already had this answer: nothing to save again.
  const didChange = signature(entity) !== before;
  if (didChange) {
    bump();
    markDirty(entity);
  }
  return didChange;
}

/**
 * Downloads one table again in the background when the copy on the phone is older than FRESH_MS.
 * The screens are told only when something changed. A download that overlaps a save to the same
 * table is dropped (it may predate the save); the next read starts a fresh one.
 */
function revalidate(entity, { force = false } = {}) {
  if (stopped || !online || downloading || revalidating[entity]) return;
  if (!force && Date.now() - (meta.fullAt[entity] || 0) < FRESH_MS) return;
  const epoch = writeEpoch[entity] || 0;
  revalidating[entity] = (async () => {
    try {
      const rows = await listAll(entity);
      if ((writeEpoch[entity] || 0) !== epoch || downloading) return;
      const before = signature(entity);
      base[entity] = new Map(rows.filter((record) => record && record.id).map((record) => [record.id, record]));
      meta.fullAt[entity] = Date.now();
      bump();
      markDirty(entity);
      if (signature(entity) !== before) changed([entity]);
    } catch (error) {
      if (isNetworkError(error)) goOffline();
    } finally {
      delete revalidating[entity];
    }
  })();
}

async function read(entity, kind, rawArgs) {
  await readyPromise;
  const args = resolveIds(rawArgs);
  const local = () => localRead(entity, kind, args);
  if (!online || hasTemp(args)) return local();

  // The whole table is on the phone: answer from it now and refresh it in the background.
  if (meta.fullAt[entity] && !QUEUE_ONLY.has(entity) && (kind !== 'get' || view(entity).has(args.id))) {
    revalidate(entity);
    return local();
  }

  const network = callRead(entity, kind, args).then((result) => {
    const didChange = absorb(entity, kind, args, result);
    return { result: pendingFor(entity) ? local() : result, didChange };
  });

  try {
    if (!hasCopy(entity)) return (await network).result;
    const winner = await Promise.race([network, sleep(READ_WAIT_MS).then(() => SLOW)]);
    if (winner !== SLOW) return winner.result;
    // Weak signal: answer from the phone now; refresh the screen if the server's answer differs.
    network.then(({ didChange }) => { if (didChange) changed([entity]); }, (error) => { if (isNetworkError(error)) goOffline(); });
    return local();
  } catch (error) {
    if (isNetworkError(error)) {
      goOffline();
      return local();
    }
    throw error;
  }
}

// ── Writes ─────────────────────────────────────────────────────────────────

function makeOp(entity, type, id, data) {
  const now = new Date();
  const op = { seq: ++seq, entity, type, id, data: data ? clone(data) : undefined, at: now.toISOString(), stamp: stamp(now) };
  if (type === 'create') {
    op.id = newTempId();
    op.record = { ...(DEFAULTS[entity] || {}), ...clone(data || {}), id: op.id, created_date: op.stamp, updated_date: op.stamp };
  }
  return op;
}

function send(op) {
  const handler = sdk[op.entity];
  if (op.type === 'create') return handler.create(op.data);
  if (op.type === 'update') return handler.update(op.id, op.data);
  return handler.delete(op.id);
}

/** Records the server's answer for a change that reached it. */
function settle(op, result) {
  writeEpoch[op.entity] = (writeEpoch[op.entity] || 0) + 1;
  const map = base[op.entity];
  if (QUEUE_ONLY.has(op.entity)) {
    if (op.type === 'create' && op.queued && result && result.id && op.id !== result.id) mapId(op.id, result.id);
    return;
  }
  if (op.type === 'create') {
    if (result && result.id) {
      map.set(result.id, result);
      // Only a queued create ever handed its temporary id to the screens.
      if (op.queued && op.id !== result.id) mapId(op.id, result.id);
    }
  } else if (op.type === 'update') {
    if (result && result.id) map.set(result.id, result);
    else if (map.has(op.id)) map.set(op.id, { ...map.get(op.id), ...op.data });
  } else if (op.type === 'delete') {
    map.delete(op.id);
  }
  bump();
  markDirty(op.entity);
}

function mapId(tempId, realId) {
  idMap[tempId] = realId;
  const swap = (value) => deepMap(value, (text) => (text === tempId ? realId : text));
  for (const list of [outbox, failed]) {
    for (const op of list) {
      op.id = swap(op.id);
      if (op.data) op.data = swap(op.data);
      if (op.record) op.record = swap(op.record);
    }
  }
}

/** True when the change points at a record the server has not created yet (a create's own id does not count). */
const dependsOnQueued = (op) => (op.type !== 'create' && hasTemp(op.id)) || hasTemp(op.data);

function optimistic(op) {
  if (op.type === 'create') return clone(op.record);
  if (op.type === 'delete') return { id: op.id };
  const current = view(op.entity).get(op.id);
  return clone(current || { id: op.id, ...op.data });
}

async function enqueue(op, { wait = false } = {}) {
  const lastForRecord = [...outbox].reverse().find((item) => item.entity === op.entity && item.id === op.id);
  const queuedCreate = outbox.find((item) => item.entity === op.entity && item.type === 'create' && item.id === op.id && !item.inflight);

  if (op.type === 'update' && queuedCreate) {
    // Not on the server yet: fold the change into the queued record.
    queuedCreate.data = { ...queuedCreate.data, ...op.data };
    queuedCreate.record = { ...queuedCreate.record, ...op.data, updated_date: op.stamp };
  } else if (op.type === 'update' && lastForRecord && lastForRecord.type === 'update' && !lastForRecord.inflight) {
    lastForRecord.data = { ...lastForRecord.data, ...op.data };
    lastForRecord.stamp = op.stamp;
  } else if (op.type === 'delete' && queuedCreate) {
    // Created and deleted with no signal: the server never needs to hear about it.
    outbox = outbox.filter((item) => !(item.entity === op.entity && item.id === op.id));
  } else {
    if (op.type === 'delete') {
      outbox = outbox.filter((item) => !(item.entity === op.entity && item.id === op.id && item.type === 'update' && !item.inflight));
    }
    outbox.push(op);
  }
  op.queued = true;
  bump();
  await saveQueue();
  emit();
  if (!wait) kick();
  return optimistic(op);
}

async function finishInflight(op, result) {
  const index = outbox.indexOf(op);
  if (index === -1) return;
  outbox.splice(index, 1);
  settle(op, result);
  await saveQueue();
  emit();
  changed([op.entity]);
  kick();
}

async function inflightFailed(op, error) {
  op.inflight = false;
  if (isNetworkError(error)) {
    goOffline();
  } else if (outbox.includes(op)) {
    outbox = outbox.filter((item) => item !== op);
    failed.push({ ...op, error: errorText(error), failedAt: new Date().toISOString() });
    bump();
  }
  await saveQueue();
  emit();
  kick();
}

async function write(entity, type, rawId, rawData) {
  await readyPromise;
  const op = makeOp(entity, type, resolveIds(rawId), resolveIds(rawData));
  const direct = online && outbox.length === 0 && !dependsOnQueued(op);
  if (!direct) return enqueue(op);

  const request = send(op);
  let outcome;
  try {
    outcome = await Promise.race([request.then((result) => ({ result })), sleep(WRITE_WAIT_MS).then(() => SLOW)]);
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    goOffline();
    op.uncertain = op.type === 'create';
    return enqueue(op);
  }
  if (outcome !== SLOW) {
    settle(op, outcome.result);
    changed([op.entity]);
    return outcome.result;
  }
  // No answer yet. Keep the change on the phone; the request may still land, so the queue waits for it.
  op.uncertain = op.type === 'create';
  op.inflight = true;
  request.then((result) => finishInflight(op, result), (error) => inflightFailed(op, error));
  return enqueue(op, { wait: true });
}

async function bulkCreate(entity, rows) {
  await readyPromise;
  if (online && outbox.length === 0 && !hasTemp(rows)) {
    try {
      const result = await sdk[entity].bulkCreate(rows);
      writeEpoch[entity] = (writeEpoch[entity] || 0) + 1;
      (Array.isArray(result) ? result : []).forEach((record) => { if (record && record.id) base[entity].set(record.id, record); });
      bump();
      markDirty(entity);
      changed([entity]);
      return result;
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      goOffline();
    }
  }
  const created = [];
  for (const row of rows || []) created.push(await write(entity, 'create', null, row));
  return created;
}

// ── Sending the queue ──────────────────────────────────────────────────────

function kick() {
  if (kickTimer) return;
  kickTimer = setTimeout(() => {
    kickTimer = null;
    sync();
  }, 0);
}

/** A create sent before the signal dropped may have landed; look for it before sending it again. */
async function findLanded(op) {
  const fields = {};
  Object.entries(op.data || {}).forEach(([key, value]) => {
    // Dates and empty text can come back reformatted, so they are left out of the match.
    if (value === null || value === undefined || value === '' || typeof value === 'object') return;
    if (key === 'date' || key.endsWith('_date')) return;
    fields[key] = value;
  });
  if (!Object.keys(fields).length) return undefined;
  try {
    const rows = await sdk[op.entity].filter(fields, '-created_date', 5);
    const since = Date.parse(op.at) - 5 * 60 * 1000;
    return (rows || []).find((record) => parseStamp(record.created_date) >= since);
  } catch (error) {
    if (isNetworkError(error)) throw error;
    return undefined;
  }
}

function failHead(op, message) {
  outbox.shift();
  failed.push({ ...op, error: message, failedAt: new Date().toISOString() });
  bump();
}

export async function sync() {
  await readyPromise;
  if (stopped || syncing || !online || !outbox.length) return;
  syncing = true;
  emit();
  let sent = 0;
  try {
    while (outbox.length && online) {
      const op = outbox[0];
      if (op.inflight) break;
      op.id = resolveIds(op.id);
      if (op.data) op.data = resolveIds(op.data);
      if (dependsOnQueued(op)) {
        failHead(op, 'Depends on another change that could not be saved.');
        await saveQueue();
        continue;
      }
      try {
        let result;
        if (op.type === 'create' && op.uncertain) result = await findLanded(op);
        if (result === undefined) result = await send(op);
        outbox.shift();
        settle(op, result);
        sent += 1;
        await saveQueue();
        emit();
      } catch (error) {
        if (isNetworkError(error)) {
          goOffline();
          break;
        }
        const status = error && error.status;
        if (status >= 500 || status === 429) {
          op.tries = (op.tries || 0) + 1;
          op.lastError = errorText(error);
          await saveQueue();
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = setTimeout(kick, Math.min(60000, 2000 * 2 ** op.tries));
          break;
        }
        if (op.type === 'delete' && status === 404) {
          outbox.shift();
          settle(op, null);
          await saveQueue();
          continue;
        }
        failHead(op, errorText(error));
        await saveQueue();
      }
    }
  } finally {
    syncing = false;
    if (!outbox.length && sent) meta.lastSync = new Date().toISOString();
    bump();
    markDirty();
    emit();
    if (sent) changed();
    if (!outbox.length && sent) refresh({ force: true });
  }
}

// ── Downloading the whole herd ─────────────────────────────────────────────

async function listAll(entity) {
  const rows = [];
  for (let skip = 0; ; skip += PAGE) {
    const page = await sdk[entity].list('created_date', PAGE, skip || undefined);
    rows.push(...(page || []));
    if (!page || page.length < PAGE) break;
  }
  return rows;
}

/** Brings every table onto the phone. Skips tables refreshed in the last two minutes unless forced. */
export async function refresh({ force = false } = {}) {
  await readyPromise;
  if (stopped || !online || downloading) return;
  const due = DOWNLOAD_ENTITIES.filter((name) => force || !meta.fullAt[name] || Date.now() - meta.fullAt[name] > REFRESH_EVERY_MS);
  if (!due.length) return;
  downloading = true;
  emit();
  const changedNames = [];
  try {
    for (const name of due) {
      const epoch = writeEpoch[name] || 0;
      const rows = await listAll(name);
      if ((writeEpoch[name] || 0) !== epoch) continue; // a save landed meanwhile: the next read refreshes it
      const before = signature(name);
      base[name] = new Map(rows.filter((record) => record && record.id).map((record) => [record.id, record]));
      meta.fullAt[name] = Date.now();
      markDirty(name);
      if (signature(name) !== before) changedNames.push(name);
    }
    meta.lastSync = new Date().toISOString();
  } catch (error) {
    if (isNetworkError(error)) goOffline();
  } finally {
    downloading = false;
    bump();
    markDirty();
    emit();
    if (changedNames.length) changed(changedNames);
  }
}

// ── Failed changes ─────────────────────────────────────────────────────────

export async function retryFailed() {
  outbox = [...failed.map(({ error, failedAt, ...op }) => ({ ...op, inflight: false })).sort((a, b) => a.seq - b.seq), ...outbox];
  failed = [];
  bump();
  await saveQueue();
  emit();
  changed();
  kick();
}

export async function discardFailed() {
  failed = [];
  bump();
  await saveQueue();
  emit();
  changed();
}

/** Sends anything waiting, then refreshes the copy on the phone. */
export async function syncNow() {
  if (!online) await probe();
  if (!online) throw new Error('No signal');
  await sync();
  await refresh({ force: true });
  if (!online) throw new Error('No signal');
}

// ── Wiring ─────────────────────────────────────────────────────────────────

function wrapEntity(name) {
  const real = () => sdk[name];
  const own = {
    list: (sort, limit, skip, fields) => (isOptions(sort) ? real().list(sort) : read(name, 'list', { sort, limit, skip, fields })),
    filter: (query, sort, limit, skip, fields) =>
      (isOptions(sort) ? real().filter(query, sort) : read(name, 'filter', { query, sort, limit, skip, fields })),
    get: (id) => read(name, 'get', { id }),
    create: (data) => write(name, 'create', null, data),
    update: (id, data) => write(name, 'update', id, data),
    delete: (id) => write(name, 'delete', id),
    bulkCreate: (rows) => bulkCreate(name, rows),
  };
  return new Proxy(own, {
    get(target, prop) {
      if (prop in target) return target[prop];
      const handler = real();
      const value = handler[prop];
      return typeof value === 'function' ? value.bind(handler) : value;
    },
  });
}

// Tables kept on the phone go through the store; any other (User, for example) goes straight to the SDK.
function wrapPassThrough(handler) {
  return new Proxy(handler, {
    get(target, prop) {
      const value = target[prop];
      if (prop === 'list') return (sort, limit, ...rest) => (isOptions(sort) ? value.call(target, sort) : value.call(target, sort, limit ?? PAGE, ...rest));
      if (prop === 'filter') return (query, sort, limit, ...rest) => (isOptions(sort) ? value.call(target, query, sort) : value.call(target, query, sort, limit ?? PAGE, ...rest));
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

/**
 * Starts the store and returns the entities object the app uses in place of client.entities.
 * Call once, when the Base44 client is created.
 */
export function initOfflineStore(client, options = {}) {
  sdk = client.entities;
  appId = options.appId || null;
  if (options.timing) {
    READ_WAIT_MS = options.timing.readWait ?? READ_WAIT_MS;
    WRITE_WAIT_MS = options.timing.writeWait ?? WRITE_WAIT_MS;
    PROBE_MS = options.timing.probe ?? PROBE_MS;
  }
  readyPromise = load()
    .catch(() => {})
    .then(() => {
      isReady = true;
      emit();
    });

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { probe(); });
    window.addEventListener('offline', () => goOffline());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (!online) probe();
      else {
        kick();
        refresh();
      }
    });
    queueTimer = setInterval(() => { if (online && outbox.length) kick(); }, 30000);
    readyPromise.then(() => {
      if (!online) goOffline();
      else {
        kick();
        setTimeout(() => refresh(), 2500);
      }
    });
  }

  const wrapped = {};
  return new Proxy({}, {
    get(_, name) {
      if (typeof name !== 'string') return undefined;
      if (!wrapped[name]) {
        if (OFFLINE_ENTITIES.includes(name)) wrapped[name] = wrapEntity(name);
        else {
          const handler = client.entities[name];
          wrapped[name] = handler && typeof handler === 'object' ? wrapPassThrough(handler) : handler;
        }
      }
      return wrapped[name];
    },
  });
}

/** For tests: stop timers and background work of this instance. */
export function stopOfflineStore() {
  stopped = true;
  [probeTimer, queueTimer].forEach((timer) => timer && clearInterval(timer));
  [retryTimer, kickTimer, flushTimer].forEach((timer) => timer && clearTimeout(timer));
}

/** For tests: wait until the phone copy has loaded. */
export const whenReady = () => readyPromise;
export const isTempId = isTemp;

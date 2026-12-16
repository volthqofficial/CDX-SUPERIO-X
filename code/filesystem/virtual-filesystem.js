/**
 * code/filesystem/virtual-filesystem.js
 * IndexedDB for project files, history, agents, and tasks.
 * Separate database from CODE projects so a schema change cannot wipe cards.
 */
(function (global) {
  'use strict';

  const DB_NAME = 'superio-x-workspace';
  const DB_VERSION = 1;
  const STORES = Object.freeze({
    NODES: 'nodes',
    HISTORY: 'history',
    AGENTS: 'agents',
    TASKS: 'tasks',
    ACTIVITY: 'activity'
  });

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (err) { reject(err); return; }
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.NODES)) {
          const nodes = db.createObjectStore(STORES.NODES, { keyPath: 'key' });
          nodes.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.HISTORY)) {
          const history = db.createObjectStore(STORES.HISTORY, { keyPath: 'id' });
          history.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.AGENTS)) {
          const agents = db.createObjectStore(STORES.AGENTS, { keyPath: 'id' });
          agents.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.TASKS)) {
          const tasks = db.createObjectStore(STORES.TASKS, { keyPath: 'id' });
          tasks.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.ACTIVITY)) {
          const activity = db.createObjectStore(STORES.ACTIVITY, { keyPath: 'id' });
          activity.createIndex('projectId', 'projectId', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { dbPromise = null; reject(req.error); };
    });
    return dbPromise;
  }

  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('Transaction aborted')); };
    });
  }

  async function getAll(store) {
    const db = await openDb();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function get(store, key) {
    const db = await openDb();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function put(store, value) {
    const db = await openDb();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await txDone(tx);
    return value;
  }

  async function putMany(store, values) {
    const db = await openDb();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    values.forEach(function (v) { os.put(v); });
    await txDone(tx);
  }

  async function remove(store, key) {
    const db = await openDb();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await txDone(tx);
  }

  async function removeMany(store, keys) {
    if (!keys.length) return;
    const db = await openDb();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    keys.forEach(function (k) { os.delete(k); });
    await txDone(tx);
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.vfs = {
    STORES: STORES,
    open: openDb,
    getAll: getAll,
    get: get,
    put: put,
    putMany: putMany,
    remove: remove,
    removeMany: removeMany
  };
})(typeof window !== 'undefined' ? window : globalThis);

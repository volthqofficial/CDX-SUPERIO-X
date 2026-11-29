/**
 * code-db.js — IndexedDB persistence layer for CODE.
 * Con fallback a localStorage para evitar bloqueos en file:///
 */
(function(global) {
  'use strict';
  
  const DB_NAME = 'superio-x-code';
  const DB_VERSION = 1;
  const STORES = Object.freeze({ PROJECTS: 'projects' });
  const LS_KEY = 'superio-x-code-fallback';
  
  let dbPromise = null;
  let useFallback = false;
  
  function isAvailable() {
    try {
      return typeof indexedDB !== 'undefined' && indexedDB !== null;
    } catch (_e) {
      return false;
    }
  }
  
  // Fallback usando localStorage (funciona en file:///)
  const fallbackDb = {
    getAll: async () => {
      try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } 
      catch { return []; }
    },
    get: async (key) => {
      const all = await fallbackDb.getAll();
      return all.find(p => p.id === key) || null;
    },
    put: async (val) => {
      const all = await fallbackDb.getAll();
      const idx = all.findIndex(p => p.id === val.id);
      if (idx >= 0) all[idx] = val; else all.push(val);
      localStorage.setItem(LS_KEY, JSON.stringify(all));
      return val.id;
    },
    remove: async (key) => {
      let all = await fallbackDb.getAll();
      all = all.filter(p => p.id !== key);
      localStorage.setItem(LS_KEY, JSON.stringify(all));
      return true;
    },
    clear: async () => {
      localStorage.removeItem(LS_KEY);
      return true;
    }
  };
  
  function openDb() {
    if (useFallback) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    
    if (!isAvailable()) {
      useFallback = true;
      return Promise.resolve(null);
    }
    
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        useFallback = true;
        resolve(null);
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.PROJECTS)) {
          const store = db.createObjectStore(STORES.PROJECTS, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
          store.createIndex('archived', 'archived', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => {
        useFallback = true;
        resolve(null); // No rechazar, usar fallback
      };
      req.onblocked = () => {
        useFallback = true;
        resolve(null);
      };
    });
    return dbPromise;
  }
  
  async function getAll(storeName) {
    const db = await openDb();
    if (!db || useFallback) return fallbackDb.getAll();
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, 'readonly');
      const req = t.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve(fallbackDb.getAll()); // Fallback en error
    });
  }
  
  async function get(storeName, key) {
    const db = await openDb();
    if (!db || useFallback) return fallbackDb.get(key);
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, 'readonly');
      const req = t.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(fallbackDb.get(key));
    });
  }
  
  async function put(storeName, value) {
    const db = await openDb();
    if (!db || useFallback) return fallbackDb.put(value);
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, 'readwrite');
      const req = t.objectStore(storeName).put(value);
      req.onsuccess = () => resolve(req.result);
      t.onerror = () => resolve(fallbackDb.put(value));
    });
  }
  
  async function remove(storeName, key) {
    const db = await openDb();
    if (!db || useFallback) return fallbackDb.remove(key);
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, 'readwrite');
      t.objectStore(storeName).delete(key);
      t.oncomplete = () => resolve(true);
      t.onerror = () => resolve(fallbackDb.remove(key));
    });
  }
  
  async function clear(storeName) {
    const db = await openDb();
    if (!db || useFallback) return fallbackDb.clear();
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, 'readwrite');
      t.objectStore(storeName).clear();
      t.oncomplete = () => resolve(true);
      t.onerror = () => resolve(fallbackDb.clear());
    });
  }
  
  const API = {
    DB_NAME, DB_VERSION, STORES, isAvailable, open: openDb,
    getAll, get, put, remove, clear
  };
  
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else {
    global.SuperioX = global.SuperioX || {};
    global.SuperioX.codeDb = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
/**
 * history.js — SUPERIO-X-BENCHMARK History & Data
 *
 * Manages locally stored benchmark runs, simulated results, and imported reports.
 * No backend or database is required; localStorage is used when available.
 *
 * @module history
 */

(function (global) {
  'use strict';

  // ---------------------------------------------------------------------------
  // Constants & storage abstraction
  // ---------------------------------------------------------------------------
  const STORAGE_KEY = 'superio-x-benchmark-history';
  const SCHEMA_VERSION = 1;

  const memoryStore = new Map(); // fallback when localStorage is unavailable

  function isStorageAvailable() {
    try {
      const test = '__storage_test__';
      global.localStorage.setItem(test, test);
      global.localStorage.removeItem(test);
      return true;
    } catch {
      return false;
    }
  }

  const hasStorage = isStorageAvailable();

  function readRaw() {
    if (hasStorage) {
      try {
        return global.localStorage.getItem(STORAGE_KEY);
      } catch (err) {
        console.warn('[history] Failed to read localStorage:', err);
        return null;
      }
    }
    return memoryStore.get(STORAGE_KEY) || null;
  }

  function writeRaw(value) {
    if (hasStorage) {
      try {
        global.localStorage.setItem(STORAGE_KEY, value);
        return true;
      } catch (err) {
        console.error('[history] Failed to write to localStorage (quota?):', err);
        return false;
      }
    }
    memoryStore.set(STORAGE_KEY, value);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Schema validation
  // ---------------------------------------------------------------------------
  const REQUIRED_FIELDS = ['id', 'timestamp', 'variant', 'evaluatorVersion', 'status', 'sourceType'];

  function validateRecord(record) {
    if (!record || typeof record !== 'object') {
      return { valid: false, reason: 'Record is not an object' };
    }
    for (const field of REQUIRED_FIELDS) {
      if (record[field] === undefined || record[field] === null) {
        return { valid: false, reason: `Missing required field: ${field}` };
      }
    }
    const validStatuses = ['completed', 'failed', 'partial'];
    if (!validStatuses.includes(record.status)) {
      return { valid: false, reason: `Invalid status: ${record.status}` };
    }
    const validSources = ['local', 'simulated', 'imported'];
    if (!validSources.includes(record.sourceType)) {
      return { valid: false, reason: `Invalid sourceType: ${record.sourceType}` };
    }
    if (typeof record.timestamp !== 'string' || isNaN(Date.parse(record.timestamp))) {
      return { valid: false, reason: 'timestamp must be a valid ISO 8601 string' };
    }
    return { valid: true };
  }

  // ---------------------------------------------------------------------------
  // Internal store loading / persisting
  // ---------------------------------------------------------------------------
  function loadStore() {
    const raw = readRaw();
    if (!raw) return { version: SCHEMA_VERSION, records: [] };

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      console.warn('[history] Corrupted JSON in storage, starting empty:', err);
      return { version: SCHEMA_VERSION, records: [] };
    }

    // Support both array-only and { version, records } shapes for backward compat
    let records = [];
    if (Array.isArray(parsed)) {
      records = parsed;
    } else if (parsed && Array.isArray(parsed.records)) {
      records = parsed.records;
    }

    // Filter out invalid / corrupted entries
    const validRecords = [];
    for (const rec of records) {
      const check = validateRecord(rec);
      if (check.valid) {
        validRecords.push(rec);
      } else {
        console.warn('[history] Skipping invalid record:', check.reason, rec);
      }
    }

    return { version: SCHEMA_VERSION, records: validRecords };
  }

  function saveStore(store) {
    const payload = JSON.stringify({
      version: SCHEMA_VERSION,
      records: store.records,
    });
    return writeRaw(payload);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------
  const history = {};

  /**
   * Return a deep clone of all valid records.
   * @returns {Array<object>}
   */
  history.getAll = function () {
    const store = loadStore();
    return store.records.map((r) => JSON.parse(JSON.stringify(r)));
  };

  /**
   * Get a single record by ID.
   * @param {string} id
   * @returns {object|null}
   */
  history.getById = function (id) {
    const store = loadStore();
    const found = store.records.find((r) => r.id === id);
    return found ? JSON.parse(JSON.stringify(found)) : null;
  };

  /**
   * Add a locally executed or simulated record.
   * @param {object} record
   * @returns {object} The added record
   * @throws {Error} If record is invalid or duplicate
   */
  history.add = function (record) {
    const check = validateRecord(record);
    if (!check.valid) throw new Error(`Invalid record: ${check.reason}`);

    const store = loadStore();
    if (store.records.some((r) => r.id === record.id)) {
      throw new Error(`Duplicate record id: ${record.id}`);
    }

    // Ensure provenance exists for non-imported records too
    if (!record.provenance) {
      record.provenance = { origin: 'local' };
    }

    store.records.push(JSON.parse(JSON.stringify(record)));
    if (!saveStore(store)) throw new Error('Failed to persist record (storage full?)');
    return JSON.parse(JSON.stringify(record));
  };

  /**
   * Import records from a JSON string or parsed array.
   * Preserves provenance and rejects duplicates unless overwrite is explicitly true.
   *
   * @param {string|Array} input — JSON string or array of records
   * @param {{ overwrite?: boolean }} options
   * @returns {{ imported: number, skipped: number, errors: string[] }}
   */
  history.importRecords = function (input, options = {}) {
    const overwrite = options.overwrite === true;

    let records;
    if (typeof input === 'string') {
      try {
        records = JSON.parse(input);
      } catch (err) {
        return { imported: 0, skipped: 0, errors: [`JSON parse error: ${err.message}`] };
      }
    } else {
      records = input;
    }

    if (!Array.isArray(records)) {
      // Accept a single record object
      if (records && typeof records === 'object') records = [records];
      else return { imported: 0, skipped: 0, errors: ['Import must be an array or object'] };
    }

    const store = loadStore();
    const existingIds = new Set(store.records.map((r) => r.id));
    const result = { imported: 0, skipped: 0, errors: [] };

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const check = validateRecord(rec);
      if (!check.valid) {
        result.skipped++;
        result.errors.push(`Record #${i}: ${check.reason}`);
        continue;
      }

      // Ensure imported records carry provenance
      if (!rec.provenance) {
        rec.provenance = { origin: 'imported', createdBy: 'unknown' };
      }
      rec.sourceType = 'imported'; // force correct classification

      if (existingIds.has(rec.id)) {
        if (!overwrite) {
          result.skipped++;
          result.errors.push(`Duplicate id "${rec.id}" — skipped (use overwrite: true to replace)`);
          continue;
        }
        // Replace existing
        const idx = store.records.findIndex((r) => r.id === rec.id);
        store.records[idx] = JSON.parse(JSON.stringify(rec));
        result.imported++;
      } else {
        store.records.push(JSON.parse(JSON.stringify(rec)));
        existingIds.add(rec.id);
        result.imported++;
      }
    }

    if (result.imported > 0) {
      if (!saveStore(store)) {
        result.errors.push('Failed to persist imported records (storage full?)');
      }
    }

    return result;
  };

  /**
   * Export records as a JSON string, preserving provenance.
   * @param {string[]} [ids] — optional subset of IDs; if omitted, export all
   * @returns {string}
   */
  history.exportRecords = function (ids) {
    const store = loadStore();
    let records = store.records;
    if (Array.isArray(ids) && ids.length > 0) {
      const idSet = new Set(ids);
      records = records.filter((r) => idSet.has(r.id));
    }
    return JSON.stringify(records, null, 2);
  };

  /**
   * Delete a record. Requires explicit confirmation.
   * @param {string} id
   * @param {{ confirm: boolean }} options
   * @throws {Error} If not confirmed or record missing
   */
  history.deleteRecord = function (id, options = {}) {
    if (options.confirm !== true) {
      throw new Error('Deletion requires { confirm: true }');
    }
    const store = loadStore();
    const idx = store.records.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error(`Record not found: ${id}`);
    store.records.splice(idx, 1);
    if (!saveStore(store)) throw new Error('Failed to persist deletion');
  };

  /**
   * Clear all history. Requires double confirmation.
   * @param {{ confirm: boolean }} options
   */
  history.clearAll = function (options = {}) {
    if (options.confirm !== true) {
      throw new Error('Clear all requires { confirm: true }');
    }
    const store = { version: SCHEMA_VERSION, records: [] };
    if (!saveStore(store)) throw new Error('Failed to clear history');
  };

  /**
   * Search records by query string (case‑insensitive).
   * @param {string} query
   * @returns {Array<object>}
   */
  history.search = function (query) {
    if (!query || typeof query !== 'string') return history.getAll();
    const q = query.toLowerCase();
    return history.getAll().filter((r) => {
      return (
        r.id.toLowerCase().includes(q) ||
        r.variant.toLowerCase().includes(q) ||
        r.evaluatorVersion.toLowerCase().includes(q) ||
        r.sourceType.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  };

  /**
   * Filter records by metadata fields.
   * @param {{ sourceType?: string, status?: string, variant?: string, dateFrom?: string, dateTo?: string }} criteria
   * @returns {Array<object>}
   */
  history.filter = function (criteria = {}) {
    return history.getAll().filter((r) => {
      if (criteria.sourceType && r.sourceType !== criteria.sourceType) return false;
      if (criteria.status && r.status !== criteria.status) return false;
      if (criteria.variant && r.variant !== criteria.variant) return false;
      if (criteria.dateFrom && new Date(r.timestamp) < new Date(criteria.dateFrom)) return false;
      if (criteria.dateTo && new Date(r.timestamp) > new Date(criteria.dateTo)) return false;
      return true;
    });
  };

  /**
   * Sort an array of records (non‑mutating).
   * @param {Array<object>} records
   * @param {{ field: string, direction?: 'asc'|'desc' }} options
   * @returns {Array<object>}
   */
  history.sort = function (records, { field = 'timestamp', direction = 'desc' } = {}) {
    const dir = direction === 'asc' ? 1 : -1;
    return [...records].sort((a, b) => {
      let va = a[field];
      let vb = b[field];
      if (field === 'timestamp') {
        va = new Date(va).getTime();
        vb = new Date(vb).getTime();
      }
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return 0;
    });
  };

  /**
   * Update the shared navigation to the History & Data view without reloading.
   * Relies on window.__dynamicIsland if present; otherwise dispatches a custom event.
   */
  history.navigateToHistory = function () {
    if (global.__dynamicIsland && typeof global.__dynamicIsland.setActive === 'function') {
      global.__dynamicIsland.setActive('history-data');
      return;
    }
    global.dispatchEvent(new CustomEvent('navigation:change', { detail: { route: 'history-data' } }));
  };

  // ---------------------------------------------------------------------------
  // Expose (UMD‑style)
  // ---------------------------------------------------------------------------
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = history;
  } else {
    global.SuperioHistory = history;
  }

})(typeof window !== 'undefined' ? window : globalThis);
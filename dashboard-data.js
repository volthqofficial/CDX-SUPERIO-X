/* ============================================================================
 * dashboard-data.js — SUPERIO-X-BENCHMARK real-data bridge
 * ----------------------------------------------------------------------------
 * WHY THIS FILE EXISTS
 *   dashboard.js renders from window.SuperioX.state, search.js reads the
 *   same state, and app.js passes SuperioXBench.state into overview.js —
 *   but NOTHING ever created that state. state.js only stores the current
 *   view, so app.js was passing `state: null` and the dashboard had no
 *   real data inside.
 *
 * WHAT IT DOES (real records only, nothing invented)
 *   1. Creates ONE shared state object and exposes it as both
 *      window.SuperioX.state (dashboard.js / search.js) and
 *      window.SuperioXBench.state (app.js -> overview.js ctx.state).
 *      This script is classic and app.js is a deferred module, so the
 *      state exists before app.js boots. app.js needs NO changes.
 *   2. Loads real benchmark runs from localStorage
 *      'superio-x-benchmark-history' (the same records search.js reads)
 *      and normalizes them into state.experiments. Score, duration and
 *      metrics are copied ONLY when the record actually has numeric
 *      values; missing data stays missing and renders as "—".
 *   3. Derives state.registry from the variants/categories that really
 *      appear in those records. No records = empty registry.
 *   4. Provides SuperioX.data.recordRun(record) so the Code section can
 *      save a run when it really finishes. That is how real data starts
 *      accumulating if history is still empty.
 *
 * LOAD ORDER (index.html): dashboard.js -> dashboard-data.js -> search.js
 * ============================================================================
 */
(function (global) {
  'use strict';

  if (global.SuperioX && global.SuperioX.data) return; // idempotent

  var HISTORY_KEY = 'superio-x-benchmark-history';

  // Category labels only (definitions, not data). Keys match search.js.
  var TAXONOMY = {
    categories: {
      reasoning:             { label: 'Reasoning' },
      language:              { label: 'Language' },
      factual_accuracy:      { label: 'Factual Accuracy' },
      instruction_following: { label: 'Instruction Following' },
      tool_use:              { label: 'Tool Use' },
      retrieval:             { label: 'Retrieval' },
      verification:          { label: 'Verification' },
      efficiency:            { label: 'Efficiency' },
      uncategorized:         { label: 'Uncategorized' }
    }
  };

  // ---- One shared state object (mutated in place, never replaced, so
  // ---- every reference handed out earlier stays live) -------------------
  var state = {
    experiments: [],
    experimentsMeta: { loaded: false, error: null },
    registry: [],
    taxonomy: TAXONOMY
  };

  if (!global.SuperioX) global.SuperioX = {};
  if (!global.SuperioXBench) global.SuperioXBench = {};
  global.SuperioX.state = state;
  global.SuperioXBench.state = state;

  // ---- Bus dashboard.js can bind to (on/off/emit) -----------------------
  var listeners = {};
  var bus = global.SuperioX.bus || {
    on: function (evt, fn) {
      (listeners[evt] = listeners[evt] || []).push(fn);
    },
    off: function (evt, fn) {
      var arr = listeners[evt] || [];
      var i = arr.indexOf(fn);
      if (i !== -1) arr.splice(i, 1);
    },
    emit: function (evt, detail) {
      (listeners[evt] || []).slice().forEach(function (fn) {
        try { fn(detail); } catch (_e) { /* listener errors stay theirs */ }
      });
      try {
        global.document.dispatchEvent(
          new global.CustomEvent('superio:' + evt, { detail: detail })
        );
      } catch (_e) { /* non-DOM environment */ }
    }
  };
  global.SuperioX.bus = bus;

  // ---- Defensive field readers: copy only what the record really has ---
  function num(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : null;
  }
  function iso(v) {
    if (!v) return null;
    var t = new Date(v).getTime();
    return isNaN(t) ? null : new Date(t).toISOString();
  }
  function firstNum(r, keys) {
    for (var i = 0; i < keys.length; i++) {
      var v = num(r[keys[i]]);
      if (v !== null) return v;
    }
    return null;
  }
  function firstIso(r, keys) {
    for (var i = 0; i < keys.length; i++) {
      var v = iso(r[keys[i]]);
      if (v) return v;
    }
    return null;
  }

  function normalizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    var category = String(r.category || r.variant || 'uncategorized');
    var exp = {
      id: String(r.id || ''),
      name: r.name || r.variant || r.id || 'unnamed',
      category: category,
      status: r.status || 'unavailable',
      startedAt: firstIso(r, ['startedAt', 'start', 'createdAt', 'timestamp', 'date']),
      completedAt: firstIso(r, ['completedAt', 'endedAt', 'finishedAt']),
      durationMs: firstNum(r, ['durationMs', 'duration', 'executionTimeMs']),
      score: firstNum(r, ['score', 'overallScore', 'overall_score']),
      metrics: (r.metrics && typeof r.metrics === 'object') ? r.metrics : {}
    };
    if (r.source) exp.source = r.source; // live/imported/simulated, only if recorded
    if (!exp.id) return null;            // a record without identity is not data
    return exp;
  }

  function readHistory() {
    var raw = global.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    var parsed = JSON.parse(raw);
    var records = Array.isArray(parsed) ? parsed : (parsed.records || []);
    return Array.isArray(records) ? records : [];
  }

  function refresh(reason) {
    try {
      var experiments = readHistory()
        .map(normalizeRecord)
        .filter(Boolean);

      // Registry = variants/categories that really appear in records.
      var seen = {};
      var registry = [];
      experiments.forEach(function (e) {
        if (!seen[e.category]) {
          seen[e.category] = true;
          registry.push({ id: e.category, name: e.name, category: e.category });
        }
      });

      state.experiments = experiments;
      state.registry = registry;
      state.experimentsMeta.loaded = true;
      state.experimentsMeta.error = null;
    } catch (err) {
      state.experimentsMeta.loaded = true;
      state.experimentsMeta.error = err;
    }

    bus.emit('state:changed', { reason: reason || 'refresh' });
    return state;
  }

  // ---- Record a run when it REALLY happens ------------------------------
  // Usage from the Code section when a run finishes:
  //   SuperioX.data.recordRun({
  //     name: 'NEXUS reasoning v3', category: 'reasoning',
  //     status: 'completed', source: 'live',
  //     startedAt: startIso, durationMs: performance.now() - t0,
  //     score: measuredScore,               // only if actually measured
  //     metrics: { accuracy: { value: 0.91, unit: '', status: 'measured' } }
  //   });
  function recordRun(record) {
    if (!record || typeof record !== 'object') return null;
    var now = new Date().toISOString();
    var entry = {};
    Object.keys(record).forEach(function (k) { entry[k] = record[k]; });
    if (!entry.id) {
      entry.id = 'run-' + Date.now().toString(36) + '-' +
        Math.random().toString(36).slice(2, 8);
    }
    if (!entry.completedAt && entry.status === 'completed') {
      entry.completedAt = now; // real recording time, not invented
    }
    var records = [];
    try { records = readHistory(); } catch (_e) { records = []; }
    records.push(entry);
    try {
      global.localStorage.setItem(
        HISTORY_KEY, JSON.stringify({ records: records })
      );
    } catch (_e) { /* storage full/blocked: state still updates below */ }
    refresh('recordRun');
    bus.emit('experiment:completed', { id: entry.id });
    return entry;
  }

  // ---- Stay live ---------------------------------------------------------
  global.addEventListener('storage', function (e) {
    if (e.key === HISTORY_KEY) refresh('storage');
  });
  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('superio:view-change', function () {
      refresh('view-change'); // re-read history when entering a view
    });
  }
  global.SuperioX.data = {
    refresh: refresh,
    recordRun: recordRun,
    getState: function () { return state; },
    HISTORY_KEY: HISTORY_KEY
  };

  refresh('init');
})(typeof window !== 'undefined' ? window : globalThis);

/* settings-store.js — SUPERIO-X · single source of truth for user preferences.
 * Loaded in <head> (before first paint) so the theme can be applied with no flash.
 * Exposes window.SuperioSettings. Local only: nothing here talks to a server.
 */
(function (global) {
  'use strict';
  if (global.SuperioSettings) return;

  var KEY = 'superio-x-benchmark:settings-v1';
  var SCHEMA = 1;
  var APP_VERSION = '0.1.0';

  // Allowed values per setting. Anything else is rejected by set().
  var RULES = {
    'appearance.theme':     ['auto', 'light', 'dark'],
    'appearance.density':   ['comfortable', 'compact'],
    'appearance.animations': 'boolean',
    'appearance.language':  ['auto', 'en', 'es'],
    'personalization.accent': 'color-or-null',
    'developer.mode':       'boolean',
    'developer.debugLogs':  'boolean'
  };

  function defaults() {
    return {
      schema: SCHEMA,
      appearance: { theme: 'auto', density: 'comfortable', animations: true, language: 'auto' },
      personalization: { accent: null },
      developer: { mode: false, debugLogs: false }
    };
  }

  var data = defaults();
  var listeners = [];
  var persistent = true;

  function isValid(path, value) {
    var rule = RULES[path];
    if (!rule) return false;
    if (rule === 'boolean') return typeof value === 'boolean';
    if (rule === 'color-or-null') return value === null || /^#[0-9a-f]{6}$/i.test(String(value));
    return rule.indexOf(value) !== -1;
  }

  function readPath(obj, path) {
    var parts = path.split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (!cur || typeof cur !== 'object') return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function writePath(obj, path, value) {
    var parts = path.split('.');
    var cur = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  // Merge stored JSON over defaults, keeping only valid values.
  function sanitize(raw) {
    var clean = defaults();
    if (!raw || typeof raw !== 'object') return clean;
    Object.keys(RULES).forEach(function (path) {
      var v = readPath(raw, path);
      if (v !== undefined && isValid(path, v)) writePath(clean, path, v);
    });
    return clean;
  }

  function load() {
    try {
      var raw = global.localStorage.getItem(KEY);
      data = raw ? sanitize(JSON.parse(raw)) : defaults();
    } catch (e) {
      data = defaults();
      persistent = false;
    }
  }

  function save() {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(data));
      persistent = true;
    } catch (e) {
      persistent = false; // private mode / quota: keep working in memory
    }
  }

  function notify(path) {
    listeners.slice().forEach(function (fn) {
      try { fn(path, api.getAll()); } catch (e) { /* a bad listener must not break others */ }
    });
  }

  var api = {
    KEY: KEY,
    SCHEMA: SCHEMA,
    APP_VERSION: APP_VERSION,
    get: function (path) {
      var v = readPath(data, path);
      return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    },
    getAll: function () { return JSON.parse(JSON.stringify(data)); },
    set: function (path, value) {
      if (!isValid(path, value)) return false;
      if (readPath(data, path) === value) return true;
      writePath(data, path, value);
      save();
      notify(path);
      return true;
    },
    reset: function () {
      data = defaults();
      save();
      notify('*');
    },
    isPersistent: function () { return persistent; },
    subscribe: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i !== -1) listeners.splice(i, 1);
      };
    },
    // Runtime errors captured since page load (only while Debug logs is on).
    debugLog: []
  };

  load();

  // Keep several open tabs in sync.
  global.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    load();
    notify('*');
  });

  // Debug logs (Developer Settings): capture runtime errors, max 100 entries.
  function capture(kind, message) {
    if (!data.developer.debugLogs) return;
    api.debugLog.push({ time: new Date().toISOString(), kind: kind, message: String(message).slice(0, 500) });
    if (api.debugLog.length > 100) api.debugLog.shift();
  }
  global.addEventListener('error', function (e) {
    capture('error', (e && (e.message || (e.error && e.error.message))) || 'Unknown error');
  });
  global.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    capture('promise', (r && r.message) || r || 'Unhandled rejection');
  });

  global.SuperioSettings = api;
})(window);

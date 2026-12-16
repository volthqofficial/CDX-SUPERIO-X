/**
 * code/state/preferences.js — workspace editor preferences on this device.
 */
(function (global) {
  'use strict';

  const KEY = 'cdx.ws.prefs';
  const DEFAULTS = {
    fontSize: 13,
    tabSize: 2,
    wordWrap: 'off',
    minimap: true,
    thinking: 'medium'
  };

  function read() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      return Object.assign({}, DEFAULTS, raw && typeof raw === 'object' ? raw : {});
    } catch (_e) {
      return Object.assign({}, DEFAULTS);
    }
  }

  let current = read();
  const listeners = new Set();

  function get() { return current; }

  function set(partial) {
    current = Object.assign({}, current, partial || {});
    try { localStorage.setItem(KEY, JSON.stringify(current)); } catch (_e) { /* quota */ }
    listeners.forEach(function (fn) { fn(current); });
  }

  function subscribe(fn) {
    listeners.add(fn);
    return function () { listeners.delete(fn); };
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsPrefs = { get: get, set: set, subscribe: subscribe, DEFAULTS: DEFAULTS };
})(typeof window !== 'undefined' ? window : globalThis);

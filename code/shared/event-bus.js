/**
 * code/shared/event-bus.js — in-process events for the CDX workspace.
 * No external listeners. Payloads stay inside this page.
 */
(function (global) {
  'use strict';

  const map = new Map();

  function on(type, fn) {
    if (typeof fn !== 'function') return function () {};
    let set = map.get(type);
    if (!set) { set = new Set(); map.set(type, set); }
    set.add(fn);
    return function off() { set.delete(fn); };
  }

  function emit(type, detail) {
    const set = map.get(type);
    if (!set) return;
    for (const fn of Array.from(set)) {
      try { fn(detail); } catch (err) {
        if (global.console) console.error('[workspace] listener failed', type, err);
      }
    }
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsBus = { on: on, emit: emit };
})(typeof window !== 'undefined' ? window : globalThis);

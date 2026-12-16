/**
 * code/state/workspace-store.js — live workspace state for the open project.
 * Switching IDE / HYBRID / AGENTS updates this store. It does not create projects.
 */
(function (global) {
  'use strict';

  const listeners = new Set();

  function fresh() {
    return {
      open: false,
      project: null,
      mode: 'ide',
      explorerOpen: true,
      explorerWidth: 248,
      bottomOpen: false,
      bottomHeight: 196,
      bottomTab: 'terminal',
      hybridRatio: 0.58,
      split: false,
      splitPath: null,
      openPaths: [],
      activePath: null,
      dirty: {},
      cursor: { line: 1, column: 1 },
      language: 'plaintext',
      selectionText: ''
    };
  }

  let state = fresh();

  function get() { return state; }

  function emit() {
    listeners.forEach(function (fn) {
      try { fn(state); } catch (err) {
        if (global.console) console.error('[workspace-store]', err);
      }
    });
  }

  function patch(partial) {
    state = Object.assign({}, state, partial || {});
    emit();
    return state;
  }

  function reset() {
    state = fresh();
    emit();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return function () { listeners.delete(fn); };
  }

  function isDirty(path) {
    return !!(path && state.dirty && state.dirty[path]);
  }

  function dirtyCount() {
    return Object.keys(state.dirty || {}).length;
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsStore = {
    get: get, patch: patch, reset: reset, subscribe: subscribe,
    isDirty: isDirty, dirtyCount: dirtyCount
  };
})(typeof window !== 'undefined' ? window : globalThis);

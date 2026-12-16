/**
 * code/state/layout-persistence.js — per-project layout and editor session.
 */
(function (global) {
  'use strict';

  function layoutKey(id) { return 'cdx.ws.layout.' + id; }
  function sessionKey(id) { return 'cdx.ws.session.' + id; }
  function draftKey(id, path) { return 'cdx.ws.draft.' + id + '.' + encodeURIComponent(path); }

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_e) { /* quota */ }
  }

  const LAYOUT_DEFAULT = {
    mode: 'ide',
    explorerWidth: 248,
    explorerOpen: true,
    bottomOpen: false,
    bottomHeight: 196,
    bottomTab: 'terminal',
    hybridRatio: 0.58,
    split: false
  };

  function loadLayout(projectId) {
    return Object.assign({}, LAYOUT_DEFAULT, readJSON(layoutKey(projectId), {}));
  }

  function saveLayout(projectId, layout) {
    if (!projectId) return;
    const next = {};
    Object.keys(LAYOUT_DEFAULT).forEach(function (k) {
      if (layout[k] !== undefined) next[k] = layout[k];
    });
    writeJSON(layoutKey(projectId), next);
  }

  function loadSession(projectId) {
    const s = readJSON(sessionKey(projectId), {});
    return {
      openPaths: Array.isArray(s.openPaths) ? s.openPaths.filter(function (p) { return typeof p === 'string'; }) : [],
      activePath: typeof s.activePath === 'string' ? s.activePath : null,
      splitPath: typeof s.splitPath === 'string' ? s.splitPath : null
    };
  }

  function saveSession(projectId, session) {
    if (!projectId) return;
    writeJSON(sessionKey(projectId), {
      openPaths: session.openPaths || [],
      activePath: session.activePath || null,
      splitPath: session.splitPath || null
    });
  }

  function loadDraft(projectId, path) {
    try { return localStorage.getItem(draftKey(projectId, path)); } catch (_e) { return null; }
  }

  function saveDraft(projectId, path, value) {
    try { localStorage.setItem(draftKey(projectId, path), value); } catch (_e) { /* quota */ }
  }

  function clearDraft(projectId, path) {
    try { localStorage.removeItem(draftKey(projectId, path)); } catch (_e) { /* noop */ }
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsLayout = {
    LAYOUT_DEFAULT: LAYOUT_DEFAULT,
    loadLayout: loadLayout,
    saveLayout: saveLayout,
    loadSession: loadSession,
    saveSession: saveSession,
    loadDraft: loadDraft,
    saveDraft: saveDraft,
    clearDraft: clearDraft
  };
})(typeof window !== 'undefined' ? window : globalThis);

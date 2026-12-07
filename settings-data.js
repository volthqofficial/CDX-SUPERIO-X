/* settings-data.js — SUPERIO-X · Data & Storage (export, import, usage,
 * clear cache, reset preferences). Local only. Exposes window.SuperioSettingsData.
 *
 * What a backup contains:
 *   - localStorage keys that belong to the app (profile, settings, view,
 *     benchmark history, NEWS custom sources)
 *   - CODE projects from IndexedDB (via window.SuperioX.codeDb)
 * What it never contains: the NEWS article cache (re-downloadable).
 */
(function (global) {
  'use strict';
  if (global.SuperioSettingsData) return;

  var FORMAT = 'superio-x-backup';
  var FORMAT_VERSION = 1;
  var NEWS_CACHE_KEY = 'nexus_source_cache';
  var CODE_FALLBACK_KEY = 'superio-x-code-fallback'; // exported through codeDb instead

  function isAppKey(key) {
    if (key === NEWS_CACHE_KEY || key === CODE_FALLBACK_KEY) return false;
    return key.indexOf('superio-x-benchmark') === 0 || key === 'nexus_custom_config';
  }

  function bytesOf(str) {
    try { return new Blob([str]).size; } catch (e) { return String(str).length * 2; }
  }

  function localKeys() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        out.push({ key: k, bytes: bytesOf(k) + bytesOf(localStorage.getItem(k) || '') });
      }
    } catch (e) { /* storage blocked */ }
    return out.sort(function (a, b) { return b.bytes - a.bytes; });
  }

  function codeDb() { return global.SuperioX && global.SuperioX.codeDb; }

  function readProjects() {
    var db = codeDb();
    if (!db) return Promise.resolve([]);
    return db.getAll(db.STORES.PROJECTS).then(function (list) { return list || []; })
      .catch(function () { return []; });
  }

  function buildBackup() {
    return readProjects().then(function (projects) {
      var storage = {};
      localKeys().forEach(function (entry) {
        if (isAppKey(entry.key)) storage[entry.key] = localStorage.getItem(entry.key);
      });
      return {
        format: FORMAT,
        formatVersion: FORMAT_VERSION,
        appVersion: global.SuperioSettings ? global.SuperioSettings.APP_VERSION : 'unknown',
        exportedAt: new Date().toISOString(),
        localStorage: storage,
        codeProjects: projects
      };
    });
  }

  function download(text, filename) {
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  function exportAll() {
    return buildBackup().then(function (backup) {
      var stamp = backup.exportedAt.slice(0, 10);
      download(JSON.stringify(backup, null, 2), 'superio-x-backup-' + stamp + '.json');
      return { keys: Object.keys(backup.localStorage).length, projects: backup.codeProjects.length };
    });
  }

  // Returns { ok, error?, backup? }. Never writes anything.
  function validateBackup(text) {
    var b;
    try { b = JSON.parse(text); } catch (e) { return { ok: false, error: 'invalidJson' }; }
    if (!b || b.format !== FORMAT) return { ok: false, error: 'notBackup' };
    if (b.formatVersion !== FORMAT_VERSION) return { ok: false, error: 'version' };
    if (!b.localStorage || typeof b.localStorage !== 'object') return { ok: false, error: 'notBackup' };
    if (!Array.isArray(b.codeProjects)) return { ok: false, error: 'notBackup' };
    var keys = Object.keys(b.localStorage).filter(function (k) {
      return isAppKey(k) && typeof b.localStorage[k] === 'string';
    });
    var projects = b.codeProjects.filter(function (p) { return p && typeof p.id === 'string'; });
    return { ok: true, backup: b, keys: keys, projects: projects };
  }

  // Merge import: imported keys/projects overwrite same-named ones; nothing else is deleted.
  function applyBackup(checked) {
    checked.keys.forEach(function (k) { localStorage.setItem(k, checked.backup.localStorage[k]); });
    var db = codeDb();
    if (!db || !checked.projects.length) return Promise.resolve({ keys: checked.keys.length, projects: 0 });
    return checked.projects.reduce(function (p, project) {
      return p.then(function () { return db.put(db.STORES.PROJECTS, project); });
    }, Promise.resolve()).then(function () {
      return { keys: checked.keys.length, projects: checked.projects.length };
    });
  }

  function pickFile() {
    return new Promise(function (resolve) {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      document.body.appendChild(input);
      input.onchange = function () {
        var file = input.files && input.files[0];
        input.remove();
        if (!file) return resolve(null);
        var reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result || '')); };
        reader.onerror = function () { resolve(null); };
        reader.readAsText(file);
      };
      input.click();
    });
  }

  function usage() {
    var groups = { profile: 0, settings: 0, newsCache: 0, other: 0 };
    localKeys().forEach(function (e) {
      if (e.key === 'superio-x-benchmark:profile-v1') groups.profile += e.bytes;
      else if (e.key === 'superio-x-benchmark:settings-v1') groups.settings += e.bytes;
      else if (e.key === NEWS_CACHE_KEY) groups.newsCache += e.bytes;
      else groups.other += e.bytes;
    });
    var estimate = (navigator.storage && navigator.storage.estimate)
      ? navigator.storage.estimate().catch(function () { return null; })
      : Promise.resolve(null);
    return Promise.all([readProjects(), estimate]).then(function (r) {
      return {
        groups: groups,
        projects: { count: r[0].length, bytes: bytesOf(JSON.stringify(r[0])) },
        estimate: r[1] && r[1].quota ? { usage: r[1].usage || 0, quota: r[1].quota } : null
      };
    });
  }

  // Clears only re-creatable data. Never touches profile, settings, CODE projects or history.
  function clearCache() {
    var removed = [];
    try {
      if (localStorage.getItem(NEWS_CACHE_KEY) !== null) {
        localStorage.removeItem(NEWS_CACHE_KEY);
        removed.push(NEWS_CACHE_KEY);
      }
    } catch (e) { /* storage blocked */ }
    if (global.App && global.App.state && global.App.state.sourceCache) global.App.state.sourceCache.clear();
    try {
      if (sessionStorage.length) { sessionStorage.clear(); removed.push('sessionStorage'); }
    } catch (e) { /* storage blocked */ }
    return removed;
  }

  function resetPreferences() {
    if (global.SuperioSettings) global.SuperioSettings.reset();
  }

  function formatBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  global.SuperioSettingsData = {
    exportAll: exportAll,
    buildBackup: buildBackup,
    validateBackup: validateBackup,
    applyBackup: applyBackup,
    pickFile: pickFile,
    usage: usage,
    clearCache: clearCache,
    resetPreferences: resetPreferences,
    localKeys: localKeys,
    formatBytes: formatBytes
  };
})(window);

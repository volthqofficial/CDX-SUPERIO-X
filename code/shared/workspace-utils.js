/**
 * code/shared/workspace-utils.js — small helpers shared by workspace modules.
 */
(function (global) {
  'use strict';

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&', '<': '<', '>': '>', '"': '"', "'": '&#39;' })[c];
    });
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function svg(pathD, size) {
    const s = size || 16;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + pathD + '</svg>';
  }

  const ICONS = {
    back: '<path d="M15 18l-6-6 6-6"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="21" y2="21"/>',
    command: '<path d="M9 6h6"/><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M8 13h8"/>',
    git: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 8v8M8 12h8"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    chevron: '<polyline points="9 6 15 12 9 18"/>',
    chevronDown: '<polyline points="6 9 12 15 18 9"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><polyline points="14 3 14 8 19 8"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/>',
    send: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="15" x2="21" y2="15"/>',
    more: '<circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/>'
  };

  function icon(name, size) {
    return svg(ICONS[name] || ICONS.file, size);
  }

  const LANG = {
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
    ts: 'typescript', tsx: 'typescript',
    json: 'json', css: 'css', scss: 'scss', html: 'html', htm: 'html',
    md: 'markdown', markdown: 'markdown', py: 'python',
    xml: 'xml', svg: 'xml', yml: 'yaml', yaml: 'yaml',
    sh: 'shell', bash: 'shell', txt: 'plaintext',
    rs: 'rust', go: 'go', java: 'java', c: 'c', h: 'c', cpp: 'cpp',
    sql: 'sql', toml: 'ini', ini: 'ini'
  };

  function languageFromPath(path) {
    const base = String(path || '').split('/').pop() || '';
    const dot = base.lastIndexOf('.');
    if (dot < 0) return 'plaintext';
    return LANG[base.slice(dot + 1).toLowerCase()] || 'plaintext';
  }

  function baseName(path) {
    const parts = String(path || '').split('/');
    return parts[parts.length - 1] || path || '';
  }

  function dirName(path) {
    const i = String(path || '').lastIndexOf('/');
    return i === -1 ? '' : path.slice(0, i);
  }

  function joinPath(dir, name) {
    if (!dir) return name;
    return dir.replace(/\/+$/, '') + '/' + name.replace(/^\/+/, '');
  }

  function normalizePath(input) {
    if (typeof input !== 'string') return '';
    let p = input.replace(/\\/g, '/').trim();
    if (p.startsWith('/')) p = p.slice(1);
    const parts = [];
    const segs = p.split('/');
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') { parts.pop(); continue; }
      if (seg.length > 180) return '';
      parts.push(seg);
    }
    return parts.join('/');
  }

  function isDesktop() {
    return window.matchMedia('(min-width: 860px)').matches;
  }

  function debounce(fn, ms) {
    let t = null;
    return function () {
      const args = arguments;
      const self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function formatBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsUtil = {
    esc: esc, el: el, icon: icon, languageFromPath: languageFromPath,
    baseName: baseName, dirName: dirName, joinPath: joinPath,
    normalizePath: normalizePath, isDesktop: isDesktop,
    debounce: debounce, formatBytes: formatBytes
  };
})(typeof window !== 'undefined' ? window : globalThis);

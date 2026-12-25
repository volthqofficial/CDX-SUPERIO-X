/**
 * search.js — SUPERIO-X-BENCHMARK / CDX CODE
 * Universal search.
 *
 * Searches, in one bar:
 *  - Projects, files and exact LINES of code (via SuperioX.codeService,
 *    the same service the workspace uses). Tapping a line opens the
 *    project, opens the file and jumps to that line.
 *  - Settings and Account: every real row of
 *    SuperioSettingsRegistry + your profile. Tapping lands on the
 *    exact settings screen and flashes the exact row.
 *  - Dashboard, AI and data: real SuperioX.state experiments,
 *    status cards, categories, measured metrics, registered
 *    experiments, AI provider and agents.
 *  - Go-to shortcuts for every section.
 *
 * Filter: sliders button INSIDE the right side of the search bar.
 * Choose exactly what you want to see and what not. Persisted.
 *
 * Matching is accent-insensitive (codigo = código), multi-token AND,
 * with scoring. Duplicate runs are deduped. No silent empty state.
 *
 * Under the top search bar: Explore / Trending / Software / AI /
 * Accounts discovery feed with areas and infinite scroll, in
 * explore-icons.js + explore-data.js + explore.js + explore.css.
 * This file only mounts it and bridges your real creations.
 */
(function () {
  'use strict';

  var VIEW_ID = 'search';
  var DEBOUNCE_MS = 140;
  var FILTER_KEY = 'superio:search:filters';
  var RECENT_KEY = 'superio:search:recent';
  var CODE_TTL_MS = 20000;

  var section = null;
  var shellEl = null;
  var inputEl = null;
  var suggestionsEl = null;
  var clearBtn = null;
  var filterBtn = null;
  var filterBadge = null;
  var filterPanel = null;
  var exploreEl = null;

  var FILTERS = [
    { key: 'projects',  label: 'Projects',         desc: 'Your CDX projects' },
    { key: 'files',     label: 'Files',            desc: 'File names and paths' },
    { key: 'lines',     label: 'Code Lines',       desc: 'Exact lines inside code' },
    { key: 'settings',  label: 'Settings',         desc: 'Appearance, language and more' },
    { key: 'account',   label: 'Account',          desc: 'Profile and plan' },
    { key: 'dashboard', label: 'Dashboard & Data', desc: 'Scores, runs and metrics' },
    { key: 'ai',        label: 'AI',               desc: 'Models, provider, agent tasks' },
    { key: 'views',     label: 'Go To',            desc: 'Sections of the app' }
  ];

  var state = {
    query: '',
    timer: null,
    filters: loadFilters(),
    filterOpen: false,
    results: [],
    selected: -1
  };

  var codeIndex = {
    status: 'idle', /* idle | loading | ready | error */
    at: 0,
    projects: [],
    files: [],
    tasks: [],
    promise: null
  };

  var ICONS = {
    search:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="11" cy="11" r="7"/><line x1="16.65" y1="16.65" x2="21" y2="21"/></svg>',
    sliders:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/>' +
      '<circle cx="9" cy="7" r="2.2" fill="currentColor" stroke="none"/>' +
      '<line x1="4" y1="12" x2="20" y2="12"/>' +
      '<circle cx="15" cy="12" r="2.2" fill="currentColor" stroke="none"/>' +
      '<line x1="4" y1="17" x2="20" y2="17"/>' +
      '<circle cx="7" cy="17" r="2.2" fill="currentColor" stroke="none"/></svg>'
  };


  /* Filter icons: inline SVG, SF Symbols style. Account is the
     user PFP, handled in filterIconHtml(). */
  function svgIcon(body) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }
  var FILTER_ICONS = {
    projects: svgIcon('<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8A2 2 0 0 1 21 9.5v8A2 2 0 0 1 19 19.5H5A2 2 0 0 1 3 17.5z"/>'),
    files: svgIcon('<path d="M6 3h7l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/>' +
      '<path d="M13 3v5h5"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="16.5" x2="13" y2="16.5"/>'),
    lines: svgIcon('<polyline points="8 7 3.5 12 8 17"/><polyline points="16 7 20.5 12 16 17"/>' +
      '<line x1="13.5" y1="5" x2="10.5" y2="19"/>'),
    settings: svgIcon('<circle cx="12" cy="12" r="3.2"/>' +
      '<path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>'),
    account: svgIcon('<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'),
    dashboard: svgIcon('<line x1="4" y1="20" x2="20" y2="20"/>' +
      '<line x1="7" y1="20" x2="7" y2="12"/><line x1="12" y1="20" x2="12" y2="5"/>' +
      '<line x1="17" y1="20" x2="17" y2="9"/>'),
    ai: svgIcon('<rect x="7" y="7" width="10" height="10" rx="2.5"/><rect x="10.4" y="10.4" width="3.2" height="3.2" rx="1"/>' +
      '<path d="M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3"/>'),
    views: svgIcon('<circle cx="12" cy="12" r="9"/>' +
      '<polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5" fill="currentColor" stroke="none"/>')
  };

  function filterIconHtml(f) {
    if (f.key === 'account') {
      var profile = readProfile();
      var avatar = profile.avatar;
      if (!avatar) {
        var btn = document.getElementById('profile-avatar-btn');
        var img = btn && btn.querySelector('img');
        if (img && img.getAttribute('src')) avatar = img.getAttribute('src');
      }
      if (avatar) {
        return '<img class="defs-filter-row__pfp" src="' + esc(avatar) + '" alt="">';
      }
      var initials = String(profile.name || 'You').trim().split(/\s+/)
        .slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
      if (initials && profile.name !== 'You') {
        return '<span class="defs-filter-row__initials">' + esc(initials) + '</span>';
      }
    }
    return FILTER_ICONS[f.key] || '';
  }

  var CATEGORY_IMAGES = {
    reasoning: '🧠',
    language: '💬',
    factual_accuracy: '✓',
    instruction_following: '🎯',
    tool_use: '🔧',
    retrieval: '🔍',
    verification: '🛡️',
    efficiency: '⚡',
    uncategorized: '📦'
  };

  /* ==========================================================
   * Small helpers
   * ========================================================== */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* Accent-insensitive lowercase: código -> codigo, ñ -> n */
  function norm(v) {
    var s = String(v == null ? '' : v).toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* noop */ }
    return s;
  }

  function buildText(parts) {
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p == null || p === '') continue;
      out.push(norm(p));
      /* Also index a punctuation-spaced copy so "code-ide" matches "code ide". */
      out.push(norm(p).replace(/[^a-z0-9]+/g, ' '));
    }
    return out.join(' ');
  }

  function cleanText(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    if (max && s.length > max) s = s.slice(0, max - 1).trim() + '…';
    return s;
  }

  function lsGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* noop */ }
  }

  function loadFilters() {
    var out = {};
    FILTERS.forEach(function (f) { out[f.key] = true; });
    try {
      var raw = lsGet(FILTER_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        FILTERS.forEach(function (f) {
          if (typeof parsed[f.key] === 'boolean') out[f.key] = parsed[f.key];
        });
      }
    } catch (e) { /* noop */ }
    if (!FILTERS.some(function (f) { return out[f.key]; })) {
      FILTERS.forEach(function (f) { out[f.key] = true; });
    }
    return out;
  }

  function saveFilters() { lsSet(FILTER_KEY, JSON.stringify(state.filters)); }

  function activeFilterCount() {
    return FILTERS.filter(function (f) { return state.filters[f.key]; }).length;
  }

  function loadRecent() {
    try {
      var raw = lsGet(RECENT_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(function (x) { return typeof x === 'string' && x; }).slice(0, 8) : [];
    } catch (e) { return []; }
  }

  function saveRecent(q) {
    q = cleanText(q, 80);
    if (!q) return;
    var arr = loadRecent().filter(function (x) { return norm(x) !== norm(q); });
    arr.unshift(q);
    lsSet(RECENT_KEY, JSON.stringify(arr.slice(0, 8)));
  }

  function getBenchState() {
    /* dashboard.js readState(): SuperioX.state only, .get() supported.
       state.js SuperioState is the active view, never benchmark data. */
    var s = window.SuperioX && window.SuperioX.state;
    if (s && typeof s.get === 'function') {
      try { s = s.get() || {}; } catch (e) { s = {}; }
    }
    if (!s || typeof s !== 'object') s = {};
    return {
      experiments: Array.isArray(s.experiments)
        ? s.experiments.filter(function (e) { return e && typeof e === 'object'; }) : [],
      registry: Array.isArray(s.registry) ? s.registry : [],
      taxonomy: s.taxonomy && typeof s.taxonomy === 'object' ? s.taxonomy : {},
      experimentsMeta: s.experimentsMeta || null
    };
  }

  function goView(view) {
    /* navigation.js: SuperioNav.setView(view), views are
       overview|experiments|search|you. */
    if (['overview', 'experiments', 'search', 'you'].indexOf(view) === -1) return;
    try {
      if (window.SuperioNav && typeof window.SuperioNav.setView === 'function') {
        window.SuperioNav.setView(view);
        return;
      }
    } catch (e) { /* fall through to nav click */ }
    var btn = document.querySelector('#bottom-nav [data-view="' + view + '"]');
    if (btn) btn.click();
  }

  function highlight(text, query) {
    var s = String(text == null ? '' : text);
    var q = cleanText(query, 60);
    if (!q) return esc(s);
    var idx = norm(s).indexOf(norm(q));
    var len = q.length;
    if (idx === -1) {
      var first = norm(q).split(/\s+/)[0];
      if (first && first.length >= 2) { idx = norm(s).indexOf(first); len = first.length; }
    }
    if (idx === -1) return esc(s);
    return esc(s.slice(0, idx)) + '<mark>' + esc(s.slice(idx, idx + len)) + '</mark>' + esc(s.slice(idx + len));
  }

  /* ==========================================================
   * CODE index: projects / files / lines / agent tasks
   * Uses the same SuperioX.codeService the workspace uses.
   * listFiles() returns file content, so line search is real.
   * ========================================================== */
  function codeService() {
    return (window.SuperioX && window.SuperioX.codeService) || null;
  }

  function normalizeProject(p) {
    if (!p || typeof p !== 'object' || !p.id) return null;
    return {
      id: String(p.id),
      name: cleanText(p.name || p.id, 80),
      status: p.status || 'draft',
      archived: p.archived === true,
      cover: (p.cover && p.cover.source === 'custom' && p.cover.data) ? p.cover.data : null,
      updatedAt: p.updatedAt || ''
    };
  }

  /* Real API (code-service.js):
       listProjects({ includeArchived }) / listFiles(id) / listTasks(id)
       subscribe(fn(type, detail)) — project-* and workspace-* events. */
  var codeSubscribed = false;
  function subscribeCodeService(service) {
    if (codeSubscribed || !service || typeof service.subscribe !== 'function') return;
    codeSubscribed = true;
    service.subscribe(function () {
      /* Any project/file/task change invalidates the search index. */
      codeIndex.at = 0;
      if (codeIndex.status === 'ready') codeIndex.status = 'idle';
    });
  }

  function discoverProjects(service) {
    return service.listProjects({ includeArchived: true })
      .then(function (arr) {
        return (Array.isArray(arr) ? arr : []).map(normalizeProject).filter(Boolean);
      })
      .catch(function () { return []; });
  }

  function ensureCodeIndex(force) {
    var now = Date.now();
    if (!force && codeIndex.status === 'ready' && now - codeIndex.at < CODE_TTL_MS) {
      return Promise.resolve(codeIndex);
    }
    if (codeIndex.promise) return codeIndex.promise;
    var service = codeService();
    if (!service) {
      codeIndex.status = 'error';
      return Promise.resolve(codeIndex);
    }
    subscribeCodeService(service);
    codeIndex.status = 'loading';
    codeIndex.promise = discoverProjects(service)
      .then(function (projects) {
        projects = (projects || []).slice(0, 40);
        codeIndex.projects = projects;
        return Promise.all(projects.map(function (project) {
          var filesP = (typeof service.listFiles === 'function')
            ? Promise.resolve().then(function () { return service.listFiles(project.id); }).catch(function () { return []; })
            : Promise.resolve([]);
          var tasksP = (typeof service.listTasks === 'function')
            ? Promise.resolve().then(function () { return service.listTasks(project.id); }).catch(function () { return []; })
            : Promise.resolve([]);
          return Promise.all([filesP, tasksP]).then(function (pair) {
            return { project: project, files: pair[0] || [], tasks: pair[1] || [] };
          });
        }));
      })
      .then(function (bundles) {
        var files = [];
        var tasks = [];
        (bundles || []).forEach(function (b) {
          (b.files || []).slice(0, 500).forEach(function (f) {
            if (!f || !f.path) return;
            files.push({
              projectId: b.project.id,
              projectName: b.project.name,
              path: String(f.path),
              kind: f.kind || 'file',
              content: typeof f.content === 'string' ? f.content : ''
            });
          });
          (b.tasks || []).slice(0, 50).forEach(function (t) {
            if (!t) return;
            tasks.push({
              projectId: b.project.id,
              projectName: b.project.name,
              id: String(t.id || ''),
              title: cleanText(t.title || '', 120),
              instruction: cleanText(t.instruction || '', 160),
              status: t.status || ''
            });
          });
        });
        codeIndex.files = files;
        codeIndex.tasks = tasks;
        codeIndex.status = 'ready';
        codeIndex.at = Date.now();
        codeIndex.promise = null;
        if (state.query.trim()) render();
        return codeIndex;
      })
      .catch(function () {
        codeIndex.status = 'error';
        codeIndex.promise = null;
        return codeIndex;
      });
    return codeIndex.promise;
  }

  function fileIcon(path, kind) {
    if (kind === 'folder') return '📁';
    var ext = (String(path).split('.').pop() || '').toLowerCase();
    var map = {
      js: 'JS', mjs: 'JS', ts: 'TS', jsx: '⚛', tsx: '⚛', css: 'CSS',
      html: '</>', htm: '</>', json: '{}', py: 'PY', md: 'M↓',
      svg: 'SVG', png: '🖼', jpg: '🖼', jpeg: '🖼', gif: '🖼', webp: '🖼'
    };
    return map[ext] || '📄';
  }

  function codeItems() {
    var items = [];
    codeIndex.projects.forEach(function (p) {
      items.push({
        id: 'project:' + p.id,
        group: 'projects',
        name: p.name,
        subtitle: 'Project · ' + p.status + (p.archived ? ' · Archived' : ''),
        image: p.cover || '📁', isEmoji: !p.cover,
        boost: 6,
        searchText: buildText([p.name, p.id, p.status, p.archived ? 'archived archivado' : '', 'project proyecto code workspace']),
        action: { kind: 'project', projectId: p.id, projectName: p.name }
      });
    });
    codeIndex.files.forEach(function (f) {
      var base = f.path.split('/').pop();
      items.push({
        id: 'file:' + f.projectId + ':' + f.path,
        group: 'files',
        name: base,
        subtitle: f.projectName + ' · ' + f.path,
        image: fileIcon(f.path, f.kind), isEmoji: true,
        boost: 4,
        searchText: buildText([base, f.path, f.projectName, 'file archivo code']),
        action: { kind: 'file', projectId: f.projectId, projectName: f.projectName, path: f.path, fileKind: f.kind }
      });
    });
    codeIndex.tasks.forEach(function (t) {
      if (!t.title && !t.instruction) return;
      items.push({
        id: 'task:' + t.projectId + ':' + t.id,
        group: 'ai',
        name: t.title || t.instruction,
        subtitle: 'Agent task · ' + t.projectName + (t.status ? ' · ' + t.status : ''),
        image: '🤖', isEmoji: true,
        boost: 2,
        searchText: buildText([t.title, t.instruction, t.projectName, t.status, 'ai agent task agente tarea']),
        action: { kind: 'task', projectId: t.projectId, projectName: t.projectName }
      });
    });
    return items;
  }

  /* Exact lines of code. Generated per query, never pre-indexed whole. */
  function lineItems(query, tokens) {
    if (codeIndex.status !== 'ready' || !state.filters.lines) return [];
    var q = norm(query).trim();
    if (q.length < 2) return [];
    var out = [];
    var scanned = 0;
    for (var i = 0; i < codeIndex.files.length && out.length < 40; i++) {
      var f = codeIndex.files[i];
      if (f.kind !== 'file' || !f.content || f.content.length > 500000) continue;
      scanned += f.content.length;
      if (scanned > 4000000) break;
      var lower = f.content.toLowerCase();
      var hasPhrase = lower.indexOf(q) !== -1;
      if (!hasPhrase && !tokens.every(function (t) { return lower.indexOf(t) !== -1; })) continue;
      var lines = f.content.split('\n');
      var perFile = 0;
      for (var n = 0; n < lines.length && perFile < 3 && out.length < 40; n++) {
        var raw = lines[n];
        if (!raw.trim() || raw.length > 600) continue;
        var lineNorm = norm(raw);
        var phrase = lineNorm.indexOf(q) !== -1;
        if (!phrase && !tokens.every(function (t) { return lineNorm.indexOf(t) !== -1; })) continue;
        var snippet = raw.trim();
        if (snippet.length > 150) {
          var at = Math.max(0, lineNorm.indexOf(tokens[0]) - 40);
          snippet = (at > 0 ? '…' : '') + snippet.slice(at, at + 150) + '…';
        }
        out.push({
          id: 'line:' + f.projectId + ':' + f.path + ':' + (n + 1),
          group: 'lines',
          name: snippet,
          subtitle: f.path + ':' + (n + 1) + ' · ' + f.projectName,
          image: String(n + 1), isEmoji: true, mono: true,
          boost: phrase ? 8 : 3,
          searchText: lineNorm,
          action: { kind: 'line', projectId: f.projectId, projectName: f.projectName, path: f.path, line: n + 1 }
        });
        perFile++;
      }
    }
    return out;
  }

  /* ==========================================================
   * Settings + Account — real registry (Batch B)
   * settings-registry.js: SuperioSettingsRegistry.categories[]
   *   .groups[].items[]  type: theme|choice|toggle|action|
   *   info|locked|custom, key = item.setting || item.id.
   * Labels are i18n keys: item.<key>, desc.<key>, cat.<id>,
   * val.<value>, status.<locked status>.
   * Current values: SuperioSettings.get(setting).
   * Profile (profile.js): localStorage
   *   'superio-x-benchmark:profile-v1' { name, avatar, createdAt }
   * Opening (settings-view.js): AppSettings.open(section,
   *   categoryId) renders .settings-view[data-screen=categoryId]
   *   inside #view-you. Action rows are NEVER auto-run from
   *   search: we land on the exact row and flash it, the user
   *   taps it (export / import / clear cache / reset stay safe).
   * ========================================================== */
  var SETTINGS_ICONS = {
    appearance: '🎨', security: '🔒', notifications: '🔔',
    account: '👤', integrations: '🔗', connectors: '🧩',
    data: '🗄️', billing: '💎', developer: '🛠️', about: 'ℹ️'
  };

  /* Bilingual synonyms, search text only. The visible label always
     comes from i18n, exactly like settings-view renders it. */
  var SETTINGS_SYNONYMS = {
    appearance: 'theme dark light system apariencia tema oscuro claro sistema',
    security: 'security seguridad password contrasena privacy privacidad',
    notifications: 'notifications notificaciones alerts alertas push avisos',
    account: 'account cuenta profile perfil user usuario you nombre',
    integrations: 'integrations integraciones github api ai provider proveedor',
    connectors: 'connectors conectores providers proveedores',
    data: 'data datos storage almacenamiento backup export import cache',
    billing: 'billing pago plan premium subscription suscripcion facturacion',
    developer: 'developer desarrollador debug logs entorno',
    about: 'about acerca version legal terms terminos privacy privacidad',
    'appearance.theme': 'dark light system auto modo oscuro claro sistema tema theme',
    'appearance.density': 'density densidad compact comfortable compacto',
    'appearance.animations': 'animations animaciones motion movimiento',
    'appearance.language': 'language idioma english espanol spanish ingles locale',
    displayName: 'name nombre display perfil profile',
    accountType: 'local profile perfil local tipo cuenta',
    username: 'username usuario handle nombre de usuario',
    email: 'email correo mail',
    password: 'password contrasena clave',
    twoFactor: '2fa two factor autenticacion verificacion',
    sessions: 'sessions sesiones dispositivos',
    deleteAccount: 'delete eliminar borrar cuenta',
    github: 'github repo repositorio git',
    apiKeys: 'api key keys clave claves token',
    aiProviders: 'ai provider providers modelo inteligencia artificial openai anthropic gemini',
    export: 'export exportar backup copia descargar download',
    import: 'import importar restore restaurar backup',
    storageUsage: 'storage almacenamiento espacio usage uso',
    clearCache: 'cache borrar limpiar clear',
    resetPrefs: 'reset restablecer preferencias preferences',
    currentPlan: 'plan premium free gratis subscription suscripcion',
    upgrade: 'upgrade premium pro mejorar pago',
    paymentMethods: 'payment pago tarjeta metodos de pago',
    invoices: 'invoices facturas recibos',
    'developer.mode': 'developer mode modo desarrollador',
    'developer.debugLogs': 'debug logs registros depuracion',
    debugLog: 'debug log logs registros',
    environment: 'environment entorno viewport useragent',
    localStorage: 'localstorage keys claves almacenamiento local',
    version: 'version acerca about app',
    changelog: 'changelog cambios novedades historial',
    terms: 'terms terminos condiciones',
    privacy: 'privacy privacidad politica',
    licenses: 'licenses licencias',
    support: 'support soporte ayuda help'
  };

  function i18n(key, fallback) {
    try {
      var v = window.SuperioI18n && window.SuperioI18n.t(key);
      if (v && v !== key) return v;
    } catch (e) { /* noop */ }
    return fallback;
  }

  function humanizeKey(key) {
    var last = String(key || '').split('.').pop() || '';
    var spaced = last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  }

  function settingsLabel(key) {
    return i18n('item.' + key, key === 'developer.mode' ? 'Developer Mode' : humanizeKey(key));
  }
  function categoryLabel(id) { return i18n('cat.' + id, humanizeKey(id)); }
  function valueLabel(v) { return i18n('val.' + v, humanizeKey(String(v))); }

  function readProfile() {
    var out = { name: 'You', avatar: null, createdAt: null };
    try {
      var parsed = JSON.parse(lsGet('superio-x-benchmark:profile-v1') || 'null');
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.name === 'string' && parsed.name.trim()) out.name = parsed.name.trim();
        if (typeof parsed.avatar === 'string' && parsed.avatar) out.avatar = parsed.avatar;
        if (typeof parsed.createdAt === 'number') out.createdAt = parsed.createdAt;
      }
    } catch (e) { /* noop */ }
    return out;
  }

  function settingsValueText(it) {
    var store = window.SuperioSettings;
    try {
      if (it.type === 'theme' || it.type === 'choice') {
        var cur = store && store.get(it.setting);
        return cur != null ? valueLabel(cur) : '';
      }
      if (it.type === 'toggle') {
        var on = !!(store && store.get(it.setting));
        return on ? i18n('val.on', 'On') : i18n('val.off', 'Off');
      }
      if (it.type === 'info' && typeof it.value === 'function') {
        return cleanText(it.value(function (k) {
          var v = i18n(k, null);
          if (v) return v;
          return k.indexOf('val.') === 0 ? humanizeKey(k.slice(4)) : k;
        }), 40);
      }
      if (it.type === 'locked') {
        return i18n('status.' + it.status, humanizeKey(it.status));
      }
    } catch (e) { /* noop */ }
    return '';
  }

  function settingsItems() {
    var items = [];
    var profile = readProfile();
    var memberSince = '';
    if (profile.createdAt) {
      try {
        memberSince = new Date(profile.createdAt)
          .toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      } catch (e) { /* noop */ }
    }

    items.push({
      id: 'account:profile',
      group: 'account',
      name: cleanText(profile.name, 60),
      subtitle: 'Account' + (memberSince ? ' · Member since ' + memberSince : ' · Profile'),
      image: profile.avatar || '👤', isEmoji: !profile.avatar, boost: 6,
      searchText: buildText([profile.name, 'account cuenta profile perfil you me yo avatar foto nombre name']),
      action: { kind: 'profile' }
    });

    items.push({
      id: 'account:center',
      group: 'account',
      name: 'Superior Account Center',
      subtitle: 'Account · Security and sync',
      image: '♾️', isEmoji: true, boost: 4,
      searchText: buildText(['superior account center cuenta centro seguridad sync sincronizacion']),
      action: { kind: 'profile', flash: 'account-center-btn' }
    });

    items.push({
      id: 'settings:all',
      group: 'settings',
      name: i18n('settings.all', 'All Settings'),
      subtitle: 'Settings',
      image: '⚙️', isEmoji: true, boost: 5,
      searchText: buildText(['all settings ajustes configuracion preferencias preferences']),
      action: { kind: 'settings', category: null }
    });

    var reg = window.SuperioSettingsRegistry;
    if (!reg || !Array.isArray(reg.categories)) return items;
    var store = window.SuperioSettings;

    reg.categories.forEach(function (cat) {
      if (!cat || !cat.id) return;
      var catName = categoryLabel(cat.id);
      var group = (cat.id === 'account' || cat.id === 'billing') ? 'account' : 'settings';
      var lockedHint = '';
      try {
        if (typeof reg.allLocked === 'function' && reg.allLocked(cat)) {
          lockedHint = ' · ' + i18n('status.backend', 'Needs backend');
        }
      } catch (e) { /* noop */ }

      items.push({
        id: 'settings:cat:' + cat.id,
        group: group,
        name: catName,
        subtitle: (group === 'account' ? 'Account' : 'Settings') + lockedHint,
        image: SETTINGS_ICONS[cat.id] || '⚙️', isEmoji: true, boost: 5,
        searchText: buildText([catName, cat.id, SETTINGS_SYNONYMS[cat.id],
          'settings ajustes account cuenta']),
        action: { kind: 'settings', category: cat.id }
      });

      (cat.groups || []).forEach(function (g) {
        var hiddenWhen = !!(g.when && !(store && store.get(g.when)));
        (g.items || []).forEach(function (it) {
          if (!it) return;
          var key = it.setting || it.id;
          if (!key) return;
          var label = settingsLabel(key);
          var desc = i18n('desc.' + key, '');
          var value = settingsValueText(it);
          var options = Array.isArray(it.options)
            ? it.options.map(valueLabel).join(' ') : '';
          items.push({
            id: 'settings:row:' + cat.id + ':' + key,
            group: group,
            name: label,
            subtitle: catName +
              (value ? ' · ' + value : '') +
              (hiddenWhen ? ' · ' + settingsLabel(g.when) + ': ' + i18n('val.off', 'Off') : ''),
            image: SETTINGS_ICONS[cat.id] || '⚙️', isEmoji: true,
            boost: it.type === 'locked' ? 2 : (it.type === 'info' || it.type === 'custom' ? 3 : 4),
            searchText: buildText([label, desc, key, catName, cat.id, value, options,
              SETTINGS_SYNONYMS[key],
              'settings ajustes account cuenta']),
            action: {
              kind: 'settings', category: cat.id, rowKey: key,
              rowLabel: label, rowType: it.type, when: g.when || null
            }
          });
        });
      });
    });

    return items;
  }

  /* ==========================================================
   * Dashboard / AI / data — Batch C contracts
   * dashboard.js reads ONLY window.SuperioX.state (or .get()):
   *   { experiments, experimentsMeta, registry, taxonomy }
   * state.js SuperioState is just the active view, not data.
   * registry = registered experiments, NOT AI models.
   * Rendered DOM in #view-overview:
   *   .superio-overview-header, .superio-card[data-status],
   *   .superio-recent (rows: input[data-experiment-id]),
   *   .superio-categories, .superio-metrics, #overview-charts,
   *   button[data-action="compare-selected"]
   * ========================================================== */
  function benchStatus(e) {
    var raw = e && e.status;
    var s = typeof raw === 'string' ? raw.toLowerCase().trim() : '';
    if (s === 'success' || s === 'done' || s === 'ok') s = 'completed';
    else if (s === 'error') s = 'failed';
    else if (s === 'queued' || s === 'scheduled' || s === 'waiting') s = 'pending';
    else if (s === 'in_progress' || s === 'executing') s = 'running';
    if (['completed', 'failed', 'pending', 'running', 'simulated', 'imported', 'unavailable'].indexOf(s) === -1) {
      s = 'unavailable';
    }
    var src = (e && e.source ? String(e.source) : '').toLowerCase();
    if (s === 'completed' && (src === 'imported' || src === 'simulated')) return src;
    return s;
  }

  function benchScore(e) {
    var keys = ['score', 'overallScore', 'overall_score', 'value'];
    for (var i = 0; i < keys.length; i++) {
      if (typeof e[keys[i]] === 'number' && isFinite(e[keys[i]])) return e[keys[i]];
    }
    return null;
  }

  function benchCategoryLabel(st, key) {
    var tax = st.taxonomy || {};
    var cats = tax.categories && typeof tax.categories === 'object' ? tax.categories : tax;
    var meta = cats && cats[key];
    if (typeof meta === 'string') return meta;
    if (meta && typeof meta === 'object' && meta.label) return meta.label;
    return key;
  }

  function dashboardItems() {
    var items = [];
    var st = getBenchState();
    var experiments = st.experiments;
    var seenRun = {};

    var sections = [
      { title: 'Benchmark Overview', icon: '📊', selector: '.superio-overview-header',
        keys: 'dashboard overview benchmark home inicio resumen panel data datos' },
      { title: 'Recent Runs', icon: '🗂️', selector: '.superio-recent',
        keys: 'recent runs ejecuciones historial history records experimentos' },
      { title: 'Categories', icon: '🧩', selector: '.superio-categories',
        keys: 'categories categorias breakdown reasoning language tool use' },
      { title: 'Metrics', icon: '📐', selector: '.superio-metrics',
        keys: 'metrics metricas accuracy latency tokens cost data datos' },
      { title: 'Charts', icon: '📈', selector: '#overview-charts',
        keys: 'charts chart grafica trends tendencia history historial growth' }
    ];
    sections.forEach(function (s) {
      items.push({
        id: 'dashboard:section:' + norm(s.title),
        group: 'dashboard', name: s.title, subtitle: 'Dashboard · Overview',
        image: s.icon, isEmoji: true, boost: 3,
        searchText: buildText([s.title, s.keys]),
        action: { kind: 'dashboard', selector: s.selector }
      });
    });

    if (experiments.length) {
      items.push({
        id: 'dashboard:compare', group: 'dashboard', name: 'Compare Selected',
        subtitle: 'Dashboard · Recent Runs', image: '⚖️', isEmoji: true, boost: 3,
        searchText: buildText(['compare selected comparar comparison versus vs']),
        action: { kind: 'dashboard', selector: 'button[data-action="compare-selected"]' }
      });

      var counts = { total: experiments.length };
      experiments.forEach(function (e) {
        var s = benchStatus(e);
        counts[s] = (counts[s] || 0) + 1;
      });
      var cardSyn = {
        total: 'total todos', completed: 'completed completados success exitosos',
        failed: 'failed fallidos errores', pending: 'pending pendientes queued',
        running: 'running corriendo en curso', simulated: 'simulated simulados',
        imported: 'imported importados', unavailable: 'unavailable no disponibles'
      };
      Object.keys(cardSyn).forEach(function (status) {
        var label = status.charAt(0).toUpperCase() + status.slice(1);
        items.push({
          id: 'dashboard:card:' + status, group: 'dashboard', name: label,
          subtitle: 'Dashboard · ' + (counts[status] || 0) + ' run' + ((counts[status] || 0) === 1 ? '' : 's'),
          image: '📊', isEmoji: true, boost: 2,
          searchText: buildText([label, cardSyn[status], 'runs dashboard status estado']),
          action: { kind: 'dashboard', selector: '.superio-card[data-status="' + status + '"]' }
        });
      });
    }

    experiments.forEach(function (e) {
      var id = String(e.id || e.name || '');
      if (id) seenRun[id] = true;
      var cat = String(e.category || 'uncategorized');
      var score = benchScore(e);
      items.push({
        id: 'experiment:' + id,
        group: 'dashboard',
        name: cleanText(e.name || e.id || 'Run', 90),
        subtitle: benchCategoryLabel(st, cat) + ' · ' + benchStatus(e) +
          (score != null ? ' · ' + score : ''),
        image: e.image || CATEGORY_IMAGES[cat] || CATEGORY_IMAGES.uncategorized,
        isEmoji: !e.image, boost: 3,
        searchText: buildText([e.name, e.id, e.category, benchCategoryLabel(st, cat),
          benchStatus(e), e.source, 'experiment run dashboard data ai experimento']),
        action: { kind: 'dashboard', experimentId: id, selector: '.superio-recent' }
      });
    });

    /* Local run history, deduped against state experiments. */
    try {
      var raw = lsGet('superio-x-benchmark-history');
      if (raw) {
        var parsed = JSON.parse(raw);
        (parsed.records || []).slice(-30).reverse().forEach(function (r) {
          if (!r || seenRun[String(r.id)]) return;
          seenRun[String(r.id)] = true;
          items.push({
            id: 'run:' + r.id,
            group: 'dashboard',
            name: cleanText(r.variant || r.id || 'Run', 90),
            subtitle: 'Run history · ' + (r.status || 'unknown'),
            image: CATEGORY_IMAGES[r.variant] || '▶️', isEmoji: true, boost: 2,
            searchText: buildText([r.variant, r.id, r.status, 'run code ejecucion dashboard data historial']),
            action: { kind: 'dashboard', selector: '.superio-recent, .superio-overview-empty' }
          });
        });
      }
    } catch (e) { /* noop */ }

    /* Categories actually present in runs, taxonomy labels only. */
    var catAgg = {};
    experiments.forEach(function (e) {
      var cat = String(e.category || 'uncategorized');
      if (!catAgg[cat]) catAgg[cat] = { total: 0, completed: 0 };
      catAgg[cat].total++;
      if (benchStatus(e) === 'completed') catAgg[cat].completed++;
    });
    Object.keys(catAgg).forEach(function (k) {
      var label = benchCategoryLabel(st, k);
      items.push({
        id: 'category:' + k,
        group: 'dashboard', name: cleanText(label, 60),
        subtitle: 'Category · ' + catAgg[k].total + ' run' + (catAgg[k].total === 1 ? '' : 's') +
          ' · ' + catAgg[k].completed + ' completed',
        image: CATEGORY_IMAGES[k] || CATEGORY_IMAGES.uncategorized, isEmoji: true, boost: 2,
        searchText: buildText([label, k, 'category categoria dashboard ai']),
        action: { kind: 'dashboard', rowIn: '.superio-categories', rowText: label, selector: '.superio-categories' }
      });
    });

    /* Metrics actually measured in the data, with real averages. */
    var metricAgg = {};
    experiments.forEach(function (e) {
      var m = e.metrics;
      if (!m) return;
      var entries = Array.isArray(m)
        ? m.map(function (x) { return [x && x.key, x]; })
        : Object.keys(m).map(function (k) { return [k, m[k]]; });
      entries.forEach(function (pair) {
        var key = pair[0], val = pair[1];
        if (!key || !val || typeof val !== 'object') return;
        if (!metricAgg[key]) {
          metricAgg[key] = { label: val.label || String(key).replace(/[_-]+/g, ' '),
            unit: val.unit || '', samples: [] };
        }
        var mstatus = val.status || (typeof val.value === 'number' ? 'measured' : 'unavailable');
        if (mstatus === 'measured' && typeof val.value === 'number' && isFinite(val.value)) {
          metricAgg[key].samples.push(val.value);
        }
        if (!metricAgg[key].unit && val.unit) metricAgg[key].unit = val.unit;
      });
    });
    Object.keys(metricAgg).forEach(function (key) {
      var agg = metricAgg[key];
      var avg = agg.samples.length
        ? agg.samples.reduce(function (a, b) { return a + b; }, 0) / agg.samples.length
        : null;
      items.push({
        id: 'metric:' + key,
        group: 'dashboard', name: cleanText(agg.label, 60),
        subtitle: 'Metric' + (avg != null
          ? ' · avg ' + (Math.round(avg * 100) / 100) + (agg.unit ? ' ' + agg.unit : '') +
            ' · ' + agg.samples.length + ' measured'
          : ' · no measured samples'),
        image: '📐', isEmoji: true, boost: 2,
        searchText: buildText([agg.label, key, agg.unit, 'metric metrica dashboard data']),
        action: { kind: 'dashboard', rowIn: '.superio-metrics', rowText: agg.label, selector: '.superio-metrics' }
      });
    });

    /* Registry: registered experiments (dashboard empty-state wording). */
    st.registry.forEach(function (r) {
      if (!r) return;
      var name = r.name || r.id;
      if (!name) return;
      items.push({
        id: 'registry:' + (r.id || name),
        group: 'dashboard', name: cleanText(name, 80),
        subtitle: 'Registered experiment' + (r.category ? ' · ' + benchCategoryLabel(st, String(r.category)) : ''),
        image: '🧪', isEmoji: true, boost: 3,
        searchText: buildText([name, r.id, r.category, 'registry registered experiment experimento registrado dashboard']),
        action: { kind: 'dashboard', selector: '.superio-recent, .superio-overview-empty', find: [name] }
      });
    });

    /* AI: live provider + agents. */
    try {
      var engine = window.SuperioX && window.SuperioX.codeEngine;
      var provider = engine && typeof engine.getProvider === 'function' && engine.getProvider();
      if (provider && (provider.model || provider.name || provider.id)) {
        var pname = provider.model || provider.name || provider.id;
        items.push({
          id: 'ai:provider',
          group: 'ai', name: cleanText(pname, 80),
          subtitle: 'AI provider · connected',
          image: '🧠', isEmoji: true, boost: 4,
          searchText: buildText([pname, provider.name, provider.id, 'ai provider model connected agente proveedor modelo']),
          action: { kind: 'settings', category: 'integrations', rowKey: 'aiProviders',
            rowLabel: settingsLabel('aiProviders'), rowType: 'locked', when: null }
        });
      }
    } catch (e) { /* noop */ }

    items.push({
      id: 'ai:agents', group: 'ai', name: 'AI Agents', subtitle: 'Code · AGENTS mode',
      image: '🤖', isEmoji: true, boost: 3,
      searchText: buildText(['ai agents agente agentes tasks tareas hybrid assistant']),
      action: { kind: 'view', view: 'experiments' }
    });

    return items;
  }

  function viewItems() {
    /* navigation.js VIEW_LABELS: OVERVIEW, CODE, SEARCH, YOU.
       Search itself is omitted, you are already here. */
    return [
      { id: 'view:overview', group: 'views', name: 'Overview', subtitle: 'Go to · Benchmark dashboard', image: '📊', isEmoji: true, boost: 2,
        searchText: buildText(['overview dashboard benchmark home inicio resumen data']), action: { kind: 'view', view: 'overview' } },
      { id: 'view:experiments', group: 'views', name: 'Code', subtitle: 'Go to · Projects, IDE, Hybrid, Agents', image: '💻', isEmoji: true, boost: 2,
        searchText: buildText(['code codigo projects proyectos experiments experimentos ide hybrid agents']), action: { kind: 'view', view: 'experiments' } },
      { id: 'view:you', group: 'views', name: 'You', subtitle: 'Go to · Profile, Settings & Account', image: '👤', isEmoji: true, boost: 2,
        searchText: buildText(['you tu settings ajustes profile perfil account cuenta']), action: { kind: 'view', view: 'you' } }
    ];
  }

  /* ==========================================================
   * Search engine
   * ========================================================== */
  function isSubsequence(needle, haystack) {
    var i = 0;
    for (var j = 0; j < haystack.length && i < needle.length; j++) {
      if (haystack[j] === needle[i]) i++;
    }
    return i === needle.length;
  }

  function scoreItem(item, queryNorm, tokens) {
    var text = item.searchText || '';
    var s = item.boost || 0;
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      var idx = text.indexOf(t);
      if (idx === -1) {
        if (t.length >= 4 && isSubsequence(t, text)) { s += 0.5; continue; }
        return 0;
      }
      var prev = idx > 0 ? text.charAt(idx - 1) : ' ';
      s += /[\s\W_]/.test(prev) ? 3 : 1;
    }
    var nameNorm = norm(item.name || '');
    if (nameNorm.indexOf(queryNorm) !== -1) s += 10;
    if (nameNorm.indexOf(queryNorm) === 0) s += 5;
    return s;
  }

  var GROUP_META = [
    { key: 'projects',  label: 'Projects',         limit: 4 },
    { key: 'files',     label: 'Files',            limit: 5 },
    { key: 'lines',     label: 'Code Lines',       limit: 6 },
    { key: 'settings',  label: 'Settings',         limit: 6 },
    { key: 'account',   label: 'Account',          limit: 4 },
    { key: 'dashboard', label: 'Dashboard & Data', limit: 5 },
    { key: 'ai',        label: 'AI',               limit: 5 },
    { key: 'views',     label: 'Go To',            limit: 4 }
  ];

  function performSearch(query) {
    var q = norm(query).trim();
    var tokens = q.split(/\s+/).filter(Boolean);
    if (!tokens.length) return { groups: [], total: 0 };

    var pool = [];
    if (state.filters.projects || state.filters.files || state.filters.ai) pool = pool.concat(codeItems());
    if (state.filters.settings || state.filters.account) pool = pool.concat(settingsItems());
    if (state.filters.dashboard || state.filters.ai) pool = pool.concat(dashboardItems());
    if (state.filters.views) pool = pool.concat(viewItems());
    pool = pool.concat(lineItems(query, tokens));

    var byGroup = {};
    GROUP_META.forEach(function (g) { byGroup[g.key] = []; });

    pool.forEach(function (item) {
      if (!state.filters[item.group]) return;
      var s = scoreItem(item, q, tokens);
      if (s > 0) byGroup[item.group].push({ item: item, score: s });
    });

    var onlyOne = activeFilterCount() === 1;
    var groups = [];
    var total = 0;
    GROUP_META.forEach(function (g) {
      var arr = byGroup[g.key].sort(function (a, b) { return b.score - a.score; });
      var limit = onlyOne ? g.limit * 3 : g.limit;
      var items = arr.slice(0, limit).map(function (x) { return x.item; });
      if (items.length) {
        groups.push({ key: g.key, label: g.label, items: items });
        total += items.length;
      }
    });
    return { groups: groups, total: total };
  }

  /* ==========================================================
   * Opening results
   * ========================================================== */
  function blurInput() { if (inputEl) inputEl.blur(); }

  function pollUntil(fn, timeoutMs, intervalMs) {
    return new Promise(function (resolve) {
      var start = Date.now();
      (function tick() {
        var result = null;
        try { result = fn(); } catch (e) { result = null; }
        if (result) { resolve(result); return; }
        if (Date.now() - start >= timeoutMs) { resolve(null); return; }
        setTimeout(tick, intervalMs || 120);
      })();
    });
  }

  /* --- Code: open project -> file -> exact line --- */
  function jumpToLine(line) {
    return pollUntil(function () {
      return document.querySelector('#view-experiments [data-role="editor"], .cdx-workspace [data-role="editor"]');
    }, 2400).then(function (editor) {
      if (!editor || !line) return;
      var lines = editor.value.split('\n');
      var target = Math.max(1, Math.min(line, lines.length));
      var start = 0;
      for (var i = 0; i < target - 1; i++) start += lines[i].length + 1;
      try { editor.focus({ preventScroll: true }); } catch (e) { editor.focus(); }
      try { editor.setSelectionRange(start, start + (lines[target - 1] || '').length); } catch (e) { /* noop */ }
      var lineHeight = parseFloat(window.getComputedStyle(editor).lineHeight) || 21;
      editor.scrollTop = Math.max(0, (target - 3) * lineHeight);
      editor.dispatchEvent(new Event('scroll', { bubbles: true }));
      var cursor = document.querySelector('[data-role="cursor"]');
      if (cursor) cursor.textContent = 'Ln ' + target + ', Col 1';
    });
  }

  /* Real flow (code-shell.js + code-home.js + code-workspace.js):
       goView('experiments') -> shell mounts codeHome synchronously
       -> SuperioX.codeHome.openProject(projectId)
       -> workspace.mount(host, id, onClose) -> restoreSession()
       reads localStorage 'cdx:session:<projectId>'
       { openPaths, activePath, mode, expanded, ... }.
     So for a file/line we merge the target into that session first,
     then open the project. No simulated clicks, exact landing. */
  function prepareCodeSession(action) {
    if (!action.path && action.kind !== 'task') return;
    var key = 'cdx:session:' + action.projectId;
    var saved = {};
    try { saved = JSON.parse(window.localStorage.getItem(key) || '{}') || {}; } catch (e) { saved = {}; }
    if (action.kind === 'task') {
      saved.mode = 'agents';
    } else if (action.path) {
      saved.mode = 'ide';
      if (action.fileKind === 'folder') {
        var expanded = Array.isArray(saved.expanded) ? saved.expanded.slice() : [];
        var parts = action.path.split('/');
        for (var i = 1; i <= parts.length; i++) {
          var folder = parts.slice(0, i).join('/');
          if (expanded.indexOf(folder) === -1) expanded.push(folder);
        }
        saved.expanded = expanded;
      } else {
        var openPaths = Array.isArray(saved.openPaths) ? saved.openPaths.slice() : [];
        if (openPaths.indexOf(action.path) === -1) openPaths.push(action.path);
        saved.openPaths = openPaths;
        saved.activePath = action.path;
        var parents = action.path.split('/');
        var exp = Array.isArray(saved.expanded) ? saved.expanded.slice() : [];
        for (var j = 1; j < parents.length; j++) {
          var parent = parents.slice(0, j).join('/');
          if (exp.indexOf(parent) === -1) exp.push(parent);
        }
        saved.expanded = exp;
      }
    }
    try { window.localStorage.setItem(key, JSON.stringify(saved)); } catch (e) { /* best-effort */ }
  }

  function openCode(action) {
    prepareCodeSession(action);
    goView('experiments');
    /* codeHome.openProject silently returns if home is not mounted yet,
       so wait for the real .code-home root the shell mounts. */
    pollUntil(function () {
      var home = window.SuperioX && window.SuperioX.codeHome;
      var root = document.querySelector('#view-experiments .code-home');
      return (home && typeof home.openProject === 'function' && root) ? home : null;
    }, 3000).then(function (home) {
      if (!home) return null;
      return home.openProject(action.projectId);
    }).then(function () {
      if (action.path && action.fileKind !== 'folder') {
        return jumpToLine(action.line || 1);
      }
      return null;
    }).catch(function () { /* code-home already toasts its own errors */ });
  }

  /* --- Settings / account: real AppSettings.open + exact row flash --- */
  function flashElement(el) {
    if (!el) return;
    try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* noop */ }
    var oldOutline = el.style.outline;
    var oldRadius = el.style.borderRadius;
    var oldOffset = el.style.outlineOffset;
    el.style.outline = '2px solid rgba(127,127,127,.65)';
    el.style.outlineOffset = '2px';
    el.style.borderRadius = '14px';
    setTimeout(function () {
      el.style.outline = oldOutline;
      el.style.borderRadius = oldRadius;
      el.style.outlineOffset = oldOffset;
    }, 1800);
  }

  /* Row identity in settings-view.js:
       theme/toggle/action -> [data-fid="<key>"]
       choice buttons      -> [data-fid="<key>:<value>"]
       custom              -> [data-custom="<id>"]
       info/locked         -> no id, match .settings-row-label text
     Conditional groups (developer tools) are absent while their
     `when` setting is off: flash that toggle instead. */
  function findSettingsRow(sectionEl, action) {
    if (!sectionEl || !action.rowKey) return null;
    var key = String(action.rowKey).replace(/"/g, '');
    var el = sectionEl.querySelector('[data-fid="' + key + '"]') ||
      sectionEl.querySelector('[data-custom="' + key + '"]') ||
      sectionEl.querySelector('[data-fid^="' + key + ':"]');
    if (el) return el.closest('.settings-row') || el;
    if (action.rowLabel) {
      var wanted = norm(action.rowLabel);
      var labels = sectionEl.querySelectorAll('.settings-row-label');
      for (var i = 0; i < labels.length; i++) {
        if (norm(labels[i].textContent) === wanted) {
          return labels[i].closest('.settings-row') || labels[i];
        }
      }
    }
    if (action.when) {
      var gate = sectionEl.querySelector('[data-fid="' + String(action.when).replace(/"/g, '') + '"]');
      if (gate) return gate.closest('.settings-row') || gate;
    }
    return null;
  }

  function openSettings(action) {
    goView('you');
    pollUntil(function () {
      var s = document.getElementById('view-you');
      return (s && !s.hidden && window.AppSettings &&
        typeof window.AppSettings.open === 'function') ? s : null;
    }, 3000).then(function (sectionEl) {
      if (!sectionEl) return null;
      window.AppSettings.open(sectionEl, action.category || null);
      var wanted = action.category || 'home';
      /* go() may animate via SuperioSettingsTransitions, so wait
         for the real screen swap before looking for the row. */
      return pollUntil(function () {
        var view = sectionEl.querySelector('.settings-view');
        return (view && view.getAttribute('data-screen') === wanted)
          ? { sectionEl: sectionEl, view: view } : null;
      }, 3000);
    }).then(function (found) {
      if (!found || !action.rowKey) return;
      setTimeout(function () {
        flashElement(findSettingsRow(found.sectionEl, action));
      }, 350);
    }).catch(function () { /* settings view owns its own errors */ });
  }

  function openProfile(action) {
    goView('you');
    pollUntil(function () {
      var s = document.getElementById('view-you');
      if (!s || s.hidden) return null;
      if (window.AppSettings && window.AppSettings.isOpen()) {
        window.AppSettings.close();
        if (window.AppProfile) window.AppProfile.refresh();
      }
      return document.getElementById('profile-avatar-btn') ? s : null;
    }, 3000).then(function (sectionEl) {
      if (!sectionEl) return;
      var target = (action.flash && document.getElementById(action.flash)) ||
        document.getElementById('profile-avatar-btn');
      setTimeout(function () { flashElement(target); }, 250);
    }).catch(function () { /* noop */ });
  }

  /* --- Dashboard: exact dashboard.js DOM, then flash --- */
  function findDashboardTarget(view, action) {
    if (action.experimentId) {
      var box = view.querySelector('input[data-action="compare-select"][data-experiment-id="' +
        String(action.experimentId).replace(/"/g, '') + '"]');
      if (box) return box.closest('tr') || box;
    }
    if (action.rowIn && action.rowText) {
      var sectionEl = view.querySelector(action.rowIn);
      if (sectionEl) {
        var wanted = norm(action.rowText);
        var rows = sectionEl.querySelectorAll('tbody tr');
        for (var i = 0; i < rows.length; i++) {
          var first = rows[i].querySelector('td');
          var text = norm(first ? first.textContent : rows[i].textContent);
          if (text === wanted || text.indexOf(wanted) === 0) return rows[i];
        }
      }
    }
    if (action.find && action.find.length) {
      var finds = action.find.filter(Boolean).map(norm);
      var nodes = view.querySelectorAll('.superio-recent tbody tr, .superio-empty, h2, h3');
      for (var j = 0; j < nodes.length; j++) {
        var nt = norm(nodes[j].textContent);
        if (finds.some(function (f) { return f.length >= 3 && nt.indexOf(f) !== -1; })) return nodes[j];
      }
    }
    return action.selector ? view.querySelector(action.selector) : null;
  }

  function openDashboard(action) {
    goView('overview');
    pollUntil(function () {
      var view = document.getElementById('view-overview');
      if (!view || view.hidden) return null;
      /* Dashboard renders on rAF; once .superio-overview exists the
         exact row is either there or not in Recent Runs (last 8),
         so the section fallback can flash without waiting. */
      if (!view.querySelector('.superio-overview')) return null;
      return findDashboardTarget(view, action);
    }, 3000).then(function (el) {
      if (el) setTimeout(function () { flashElement(el); }, 250);
    }).catch(function () { /* noop */ });
  }

  function openItem(item) {
    if (!item) return;
    saveRecent(state.query);
    blurInput();
    closeFilter();
    var a = item.action || {};
    if (a.kind === 'project' || a.kind === 'file' || a.kind === 'line' || a.kind === 'task') {
      openCode(a);
    }
    else if (a.kind === 'settings') openSettings(a);
    else if (a.kind === 'profile') openProfile(a);
    else if (a.kind === 'dashboard') openDashboard(a);
    else if (a.kind === 'view') goView(a.view);
    else if (a.kind === 'recent') {
      state.query = a.query;
      if (inputEl) { inputEl.value = a.query; inputEl.focus(); }
      if (shellEl) shellEl.classList.add('is-active');
      render();
    }
  }

  /* ==========================================================
   * EXPLORE BRIDGE
   * The feed itself lives in explore-icons.js + explore-data.js
   * + explore.js + explore.css (Explore / Trending / Software /
   * AI / Accounts, areas, infinite scroll). Search only mounts
   * it under the bar, feeds it your real creations, opens its
   * internal actions, and surfaces paid matches in results.
   * Load order: explore-icons, explore-data, explore, search.
   * ========================================================== */
  function exploreApi() { return window.SuperioExplore || null; }

  function syncSearchHeight() {
    if (!section || !shellEl) return;
    var anchor = section.querySelector('.defs-search-anchor');
    if (anchor && anchor.offsetHeight) {
      shellEl.style.setProperty('--defs-search-height', anchor.offsetHeight + 'px');
    }
  }
  function syncExploreVisibility() {
    var ex = exploreApi();
    if (ex) ex.setSearching(!!state.query.trim());
    else if (exploreEl) exploreEl.hidden = !!state.query.trim();
    syncSearchHeight();
  }

  /* Your real creations, raw. explore-data.js normalizes them.
     Nothing invented: projects = Software, agent tasks = AI
     Agents, experiments/provider = AI, profile = Accounts. */
  function ownExploreItemsRaw() {
    return ensureCodeIndex(false).then(function () {
      var raw = [];
      var profile = readProfile();
      var creatorName = profile && profile.name && profile.name !== 'You' ? profile.name : 'You';
      if (profile && (profile.avatar || (profile.name && profile.name !== 'You'))) {
        raw.push({
          id: 'own:person', kind: 'person', title: profile.name || 'You',
          description: 'Creator', icon: profile.avatar || '', category: 'Accounts',
          accountType: 'developer', area: 'dev',
          own: true, action: { kind: 'profile' }, cta: 'Open'
        });
      }
      var fileCounts = {}, taskCounts = {};
      codeIndex.files.forEach(function (f) { fileCounts[f.projectId] = (fileCounts[f.projectId] || 0) + 1; });
      codeIndex.tasks.forEach(function (t) { taskCounts[t.projectId] = (taskCounts[t.projectId] || 0) + 1; });
      codeIndex.projects.forEach(function (p) {
        var custom = [];
        if (fileCounts[p.id]) custom.push({ label: 'files', value: fileCounts[p.id] });
        if (taskCounts[p.id]) custom.push({ label: 'agent tasks', value: taskCounts[p.id] });
        raw.push({
          id: 'own:software:' + p.id, kind: 'software', title: p.name,
          description: (p.archived ? 'Archived software project' : 'Your software project') +
            (p.status ? ' · ' + p.status : ''),
          creatorName: creatorName, icon: p.cover || '💻', category: 'Software', area: 'dev',
          updatedAt: p.updatedAt, own: true, customMetrics: custom,
          action: { kind: 'project', projectId: p.id, projectName: p.name }, cta: 'Open'
        });
      });
      codeIndex.tasks.forEach(function (t) {
        if (!t.title && !t.instruction) return;
        raw.push({
          id: 'own:agent:task:' + t.projectId + ':' + t.id, kind: 'agent',
          title: t.title || t.instruction, description: t.instruction || ('Agent task in ' + t.projectName),
          creatorName: creatorName, icon: '🤖', category: 'AI Agents', area: 'dev', status: t.status,
          own: true, action: { kind: 'task', projectId: t.projectId, projectName: t.projectName }, cta: 'Open'
        });
      });
      var st = getBenchState();
      st.experiments.forEach(function (e) {
        var id = String(e.id || e.name || '');
        var score = benchScore(e);
        raw.push({
          id: 'own:ai:experiment:' + id, kind: 'ai', title: e.name || e.id || 'AI run',
          description: benchCategoryLabel(st, String(e.category || 'uncategorized')) + ' · ' + benchStatus(e),
          creatorName: creatorName, icon: e.image || CATEGORY_IMAGES[e.category] || '🧠',
          category: 'AI', area: 'research', status: benchStatus(e), own: true,
          customMetrics: score != null ? [{ label: 'score', value: score }] : [],
          action: { kind: 'dashboard', experimentId: id, selector: '.superio-recent' }, cta: 'Open'
        });
      });
      st.registry.forEach(function (r) {
        if (!r || !(r.name || r.id)) return;
        raw.push({
          id: 'own:ai:registry:' + (r.id || r.name), kind: 'ai', title: r.name || r.id,
          description: 'Registered AI experiment' + (r.category ? ' · ' + benchCategoryLabel(st, String(r.category)) : ''),
          creatorName: creatorName, icon: '🧪', category: 'AI', area: 'research', own: true,
          action: { kind: 'dashboard', selector: '.superio-recent, .superio-overview-empty', find: [r.name || r.id] },
          cta: 'Open'
        });
      });
      try {
        var engine = window.SuperioX && window.SuperioX.codeEngine;
        var provider = engine && typeof engine.getProvider === 'function' && engine.getProvider();
        if (provider && (provider.model || provider.name || provider.id)) {
          raw.push({
            id: 'own:ai:provider', kind: 'ai', title: provider.model || provider.name || provider.id,
            description: 'Connected AI provider', creatorName: creatorName, icon: '🧠',
            category: 'AI Models', area: 'dev', own: true,
            action: { kind: 'settings', category: 'integrations', rowKey: 'aiProviders',
              rowLabel: settingsLabel('aiProviders'), rowType: 'locked', when: null },
            cta: 'Open'
          });
        }
      } catch (e) { /* noop */ }
      return raw;
    }).catch(function () { return []; });
  }

  function mountExplore() {
    var ex = exploreApi();
    if (!ex || !exploreEl) return Promise.resolve([]);
    return ex.mount({
      container: exploreEl, section: section, shell: shellEl,
      context: {
        getOwnItems: ownExploreItemsRaw,
        openAction: function (action) { openItem({ action: action }); }
      }
    });
  }
  function ensureExploreDom() {
    if (!section || !shellEl) return;
    var anchor = section.querySelector('.defs-search-anchor');
    var header = section.querySelector('.defs-header');
    if (header && anchor && header.parentNode === anchor) {
      shellEl.insertBefore(header, anchor);
    }
    exploreEl = section.querySelector('#search-explore');
    if (!exploreEl) {
      exploreEl = document.createElement('div');
      exploreEl.className = 'defs-explore';
      exploreEl.id = 'search-explore';
      shellEl.appendChild(exploreEl);
    }
    mountExplore();
    syncExploreVisibility();
    if (!window.__defsExploreResizeBound) {
      window.__defsExploreResizeBound = true;
      window.addEventListener('resize', syncSearchHeight);
    }
  }
  function loadExplore(force) {
    var ex = exploreApi();
    if (!ex) return Promise.resolve([]);
    if (force) return ex.refresh();
    return mountExplore();
  }
  function exploreSearchMatch(query) {
    var ex = exploreApi();
    return ex ? ex.searchMatch(query) : null;
  }
  function exploreIconHtml(item, cls) {
    var ex = exploreApi();
    if (ex) return ex.iconHtml(item, cls);
    return '<span class="' + cls + '">' +
      esc(String(item.title || '?').trim().charAt(0).toUpperCase()) + '</span>';
  }
  function openExploreItemById(id, source) {
    var ex = exploreApi();
    if (ex) ex.openById(id, source || 'search');
  }

  /* ==========================================================
   * Rendering
   * ========================================================== */
  function renderSuggestion(item, index) {
    var thumb;
    if (item.image && !item.isEmoji) {
      thumb =
        '<span class="defs-suggestion__thumb">' +
          '<img src="' + esc(item.image) + '" alt="" loading="lazy" ' +
          'onerror="this.parentNode.classList.add(\'defs-suggestion__thumb--fallback\');this.remove();">' +
        '</span>';
    } else {
      var isTextBadge = item.image && String(item.image).length > 2 && !item.mono;
      thumb =
        '<span class="defs-suggestion__thumb defs-suggestion__thumb--emoji' +
        (item.mono ? ' defs-suggestion__thumb--line' : '') +
        (isTextBadge ? ' defs-suggestion__thumb--badge' : '') + '">' +
          esc(item.image || '•') +
        '</span>';
    }
    return (
      '<button type="button" class="defs-suggestion' + (item.mono ? ' defs-suggestion--line' : '') +
              (index === state.selected ? ' is-selected' : '') + '" data-idx="' + index + '">' +
        thumb +
        '<span class="defs-suggestion__body">' +
          '<span class="defs-suggestion__word">' + highlight(item.name, state.query) + '</span>' +
          '<span class="defs-suggestion__meta">' + esc(item.subtitle || '') + '</span>' +
        '</span>' +
        '<span class="defs-suggestion__chevron" aria-hidden="true">›</span>' +
      '</button>'
    );
  }

  function render() {
    if (!inputEl || !suggestionsEl) return;
    var q = state.query.trim();
    syncExploreVisibility();
    if (clearBtn) clearBtn.hidden = !q;
    state.selected = -1;

    if (state.filterOpen) {
      suggestionsEl.classList.remove('is-open');
      return;
    }

    if (!q) {
      var recent = loadRecent();
      if (!recent.length) {
        suggestionsEl.classList.remove('is-open');
        suggestionsEl.innerHTML = '';
        state.results = [];
        return;
      }
      state.results = recent.map(function (r) {
        return {
          id: 'recent:' + norm(r), group: 'recent', name: r, subtitle: 'Recent search',
          image: '🕘', isEmoji: true, action: { kind: 'recent', query: r }
        };
      });
      suggestionsEl.innerHTML =
        '<div class="defs-suggestions__section-label">RECENT</div>' +
        state.results.map(renderSuggestion).join('');
      suggestionsEl.classList.add('is-open');
      return;
    }

    /* Kick the code index; results re-render when it lands. */
    if (state.filters.projects || state.filters.files || state.filters.lines) ensureCodeIndex(false);

    var res = performSearch(q);
    var html = '';
    var flat = [];

    var paidMatch = exploreSearchMatch(q);
    if (paidMatch) {
      html += '<div class="defs-suggestions__section-label">' +
        (paidMatch.featured ? 'FEATURED' : 'SPONSORED') + '</div>' +
        '<button type="button" class="defs-suggestion" data-explore-search="' + esc(paidMatch.id) + '">' +
          exploreIconHtml(paidMatch, 'defs-suggestion__thumb defs-suggestion__thumb--emoji') +
          '<span class="defs-suggestion__body">' +
            '<span class="defs-suggestion__word">' + esc(paidMatch.title) + '</span>' +
            '<span class="defs-suggestion__meta">' +
              (paidMatch.featured ? 'Featured' : 'Sponsored') + ' · ' + esc(paidMatch.category) +
            '</span>' +
          '</span>' +
          '<span class="defs-suggestion__chevron" aria-hidden="true">›</span>' +
        '</button>';
    }

    res.groups.forEach(function (g) {
      html += '<div class="defs-suggestions__section-label">' + esc(g.label.toUpperCase()) + '</div>';
      g.items.forEach(function (item) {
        html += renderSuggestion(item, flat.length);
        flat.push(item);
      });
    });

    var codeLoading = codeIndex.status === 'loading' &&
      (state.filters.projects || state.filters.files || state.filters.lines);
    if (codeLoading) {
      html += '<div class="defs-suggestions__note">Indexing projects, files and code lines…</div>';
    }

    if (!res.total && !paidMatch && !codeLoading) {
      html += '<div class="defs-suggestions__note defs-suggestions__note--empty">' +
        '<strong>No matches in your app for “' + esc(cleanText(q, 50)) + '”</strong>' +
        '<span>Check the spelling, or turn more filters on.</span></div>';
    }

    state.results = flat;
    suggestionsEl.innerHTML = html;
    suggestionsEl.classList.add('is-open');
  }

  /* ==========================================================
   * Filter panel (inside the right side of the bar)
   * ========================================================== */
  function renderFilterPanel() {
    if (!filterPanel) return;
    var keepScroll = filterPanel.scrollTop;
    var active = activeFilterCount();
    var rows = FILTERS.map(function (f) {
      var on = !!state.filters[f.key];
      return (
        '<div class="defs-filter-row' + (on ? ' is-on' : '') + '">' +
          '<button type="button" class="defs-filter-row__main" data-filter-toggle="' + f.key + '" ' +
                  'aria-pressed="' + on + '">' +
            '<span class="defs-filter-row__icon">' + filterIconHtml(f) + '</span>' +
            '<span class="defs-filter-row__body">' +
              '<span class="defs-filter-row__label">' + esc(f.label) + '</span>' +
              '<span class="defs-filter-row__desc">' + esc(f.desc) + '</span>' +
            '</span>' +
          '</button>' +
          '<button type="button" class="defs-filter-row__only" data-filter-only="' + f.key + '">Only</button>' +
          '<button type="button" class="defs-switch' + (on ? ' is-on' : '') + '" data-filter-toggle="' + f.key + '" ' +
                  'role="switch" aria-checked="' + on + '" aria-label="Show ' + esc(f.label) + '">' +
            '<span class="defs-switch__knob"></span>' +
          '</button>' +
        '</div>'
      );
    }).join('');

    filterPanel.innerHTML =
      '<div class="defs-filter-head">' +
        '<span class="defs-filter-head__title">Show in results</span>' +
        '<button type="button" class="defs-filter-head__all" data-filter-all="1">' +
          (active === FILTERS.length ? 'All on' : 'Turn all on') +
        '</button>' +
      '</div>' +
      rows +
      '<div class="defs-filter-foot" id="search-filter-foot">' +
        active + ' of ' + FILTERS.length + ' on · tap a row to show or hide it' +
      '</div>';

    filterPanel.scrollTop = keepScroll;

    if (filterBadge) {
      filterBadge.hidden = active === FILTERS.length;
      filterBadge.textContent = String(active);
    }
    if (filterBtn) {
      filterBtn.classList.toggle('is-filtered', active !== FILTERS.length);
      filterBtn.setAttribute('aria-expanded', state.filterOpen ? 'true' : 'false');
    }
  }

  function openFilter() {
    state.filterOpen = true;
    renderFilterPanel();
    if (filterPanel) filterPanel.classList.add('is-open');
    if (suggestionsEl) suggestionsEl.classList.remove('is-open');
    if (filterBtn) filterBtn.setAttribute('aria-expanded', 'true');
  }

  function closeFilter() {
    if (!state.filterOpen) return;
    state.filterOpen = false;
    if (filterPanel) filterPanel.classList.remove('is-open');
    if (filterBtn) filterBtn.setAttribute('aria-expanded', 'false');
  }

  function setFilter(key, value) {
    if (value === false && activeFilterCount() === 1 && state.filters[key]) {
      var foot = document.getElementById('search-filter-foot');
      if (foot) foot.textContent = 'Keep at least one on, or nothing can appear.';
      return;
    }
    state.filters[key] = value;
    saveFilters();
    renderFilterPanel();
  }

  /* ==========================================================
   * Init
   * ========================================================== */
  function initView() {
    section = document.getElementById('view-search');
    if (!section) return;
    if (section.querySelector('#search-filter-btn')) {
      shellEl = section.querySelector('#search-shell');
      inputEl = section.querySelector('#search-input');
      suggestionsEl = section.querySelector('#search-suggestions');
      clearBtn = section.querySelector('#search-clear');
      filterBtn = section.querySelector('#search-filter-btn');
      filterBadge = section.querySelector('#search-filter-badge');
      filterPanel = section.querySelector('#search-filter-panel');
      ensureExploreDom();
      loadExplore(false);
      return;
    }

    section.innerHTML = [
      '<div class="defs-blobs" aria-hidden="true">',
        '<div class="defs-blob defs-blob--blue"></div>',
        '<div class="defs-blob defs-blob--green"></div>',
        '<div class="defs-blob defs-blob--violet"></div>',
        '<div class="defs-blob defs-blob--red"></div>',
      '</div>',
      '<div class="defs-shell" id="search-shell">',
        '<div class="defs-header">',
          '<h1 class="defs-header__title">SEARCH</h1>',
          '<p class="defs-header__sub">Projects, Code, Settings, Dashboard, AI and more.</p>',
        '</div>',
        '<div class="defs-search-anchor">',
          '<div class="defs-search">',
            '<span class="defs-search__icon">' + ICONS.search + '</span>',
            '<input type="search" id="search-input" class="defs-search__input" ',
                   'placeholder="Search projects, code lines, settings…" ',
                   'autocomplete="off" autocapitalize="off" spellcheck="false" ',
                   'enterkeyhint="search" aria-label="Search">',
            '<div class="defs-search__actions">',
              '<button type="button" class="defs-search__clear" id="search-clear" ',
                       'aria-label="Clear search" hidden>×</button>',
              '<button type="button" class="defs-search__filter" id="search-filter-btn" ',
                       'aria-label="Filter results" aria-expanded="false" aria-haspopup="true">',
                ICONS.sliders,
                '<span class="defs-search__filter-badge" id="search-filter-badge" hidden></span>',
              '</button>',
            '</div>',
          '</div>',
          '<div class="defs-filter-panel" id="search-filter-panel" role="group" aria-label="Filter results"></div>',
          '<div class="defs-suggestions" id="search-suggestions"></div>',
        '</div>',
        '<div class="defs-explore" id="search-explore"></div>',
      '</div>'
    ].join('');

    shellEl = section.querySelector('#search-shell');
    inputEl = section.querySelector('#search-input');
    suggestionsEl = section.querySelector('#search-suggestions');
    clearBtn = section.querySelector('#search-clear');
    filterBtn = section.querySelector('#search-filter-btn');
    filterBadge = section.querySelector('#search-filter-badge');
    filterPanel = section.querySelector('#search-filter-panel');
    ensureExploreDom();
    renderFilterPanel();
    loadExplore(false);

    inputEl.addEventListener('input', function (e) {
      state.query = e.target.value;
      shellEl.classList.toggle('is-active', !!state.query.trim());
      syncExploreVisibility();
      clearTimeout(state.timer);
      state.timer = setTimeout(render, DEBOUNCE_MS);
    });

    inputEl.addEventListener('focus', function () {
      if (state.query.trim()) shellEl.classList.add('is-active');
      ensureCodeIndex(false);
      loadExplore(false);
      if (!state.filterOpen) render();
    });

    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (state.filterOpen) { closeFilter(); render(); return; }
        state.query = '';
        inputEl.value = '';
        shellEl.classList.remove('is-active');
        render();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        var q = state.query.trim();
        if (!q) return;
        if (state.selected >= 0 && state.results[state.selected]) {
          openItem(state.results[state.selected]);
        } else if (state.results.length) {
          openItem(state.results[0]);
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!state.results.length) return;
        e.preventDefault();
        var delta = e.key === 'ArrowDown' ? 1 : -1;
        state.selected = (state.selected + delta + state.results.length) % state.results.length;
        var buttons = suggestionsEl.querySelectorAll('.defs-suggestion');
        buttons.forEach(function (btn, i) {
          btn.classList.toggle('is-selected', i === state.selected);
          if (i === state.selected) btn.scrollIntoView({ block: 'nearest' });
        });
      }
    });

    if (!initView.documentBound) {
      initView.documentBound = true;
      document.addEventListener('click', function (e) {
        if (!e.target || typeof e.target.closest !== 'function') return;
        if (e.target.closest('.defs-search-anchor')) return;
        if (suggestionsEl) suggestionsEl.classList.remove('is-open');
        closeFilter();
      });
    }

    clearBtn.addEventListener('click', function () {
      state.query = '';
      inputEl.value = '';
      shellEl.classList.remove('is-active');
      inputEl.focus();
      render();
    });

    filterBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (state.filterOpen) {
        closeFilter();
        render();
        inputEl.focus();
      } else {
        openFilter();
      }
    });

    filterPanel.addEventListener('click', function (e) {
      /* Stay in the mini-UI: re-rendering replaces the tapped button,
         so without this the document outside-click handler sees a
         detached target and closes the panel. */
      e.stopPropagation();
      var only = e.target.closest('[data-filter-only]');
      if (only) {
        var onlyKey = only.getAttribute('data-filter-only');
        FILTERS.forEach(function (f) { state.filters[f.key] = f.key === onlyKey; });
        saveFilters();
        renderFilterPanel();
        return;
      }
      if (e.target.closest('[data-filter-all]')) {
        FILTERS.forEach(function (f) { state.filters[f.key] = true; });
        saveFilters();
        renderFilterPanel();
        return;
      }
      var toggle = e.target.closest('[data-filter-toggle]');
      if (toggle) {
        var key = toggle.getAttribute('data-filter-toggle');
        setFilter(key, !state.filters[key]);
      }
    });

    suggestionsEl.addEventListener('click', function (e) {
      var paidBtn = e.target.closest('[data-explore-search]');
      if (paidBtn) {
        openExploreItemById(paidBtn.getAttribute('data-explore-search'), 'search');
        return;
      }
      var btn = e.target.closest('.defs-suggestion');
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-idx'));
      openItem(state.results[idx]);
    });
  }

  document.addEventListener('superio:view-change', function (e) {
    if (e.detail && e.detail.view === VIEW_ID) {
      initView();
      ensureCodeIndex(false);
      if (!(section && section.querySelector('#search-explore [data-explore-panel]'))) {
        loadExplore(false);
      }
      if (state.query.trim()) {
        setTimeout(function () { if (inputEl) inputEl.focus(); }, 100);
      }
    } else {
      if (shellEl) shellEl.classList.remove('is-active');
      if (suggestionsEl) suggestionsEl.classList.remove('is-open');
      closeFilter();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initView);
  } else {
    initView();
  }

  /* Small public surface for other sections / debugging. */
  window.SuperioX = window.SuperioX || {};
  document.addEventListener('superio:explore-updated', function () {
    loadExplore(true);
  });
  document.addEventListener('superio:explore-ready', function () {
    if (section && shellEl) { ensureExploreDom(); loadExplore(false); }
  });

  window.SuperioX.search = {
    refreshCodeIndex: function () { return ensureCodeIndex(true); },
    getFilters: function () { return Object.assign({}, state.filters); },
    refreshExplore: function () { return loadExplore(true); },
    setExploreFeed: function (data) {
      var ex = exploreApi();
      if (ex) return ex.setFeed(data);
      window.SuperioX.__pendingExploreFeed = data;
      return Promise.resolve([]);
    },
    getExplore: function () {
      var ex = exploreApi();
      return ex ? ex.getState() : { section: 'explore', items: [] };
    }
  };
})();

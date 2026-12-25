/**
 * CDX CODE workspace shell. Shared by CODE / HYBRID / AGENTS.
 * Owns: state, topbar, mode pills, composer, bottom panel, action routing.
 * Mode screens: code-ide.js (CODE), code-hybrid.js, code-agents.js.
 * Load order: cdx-logo.js, code-engine.js, code-workspace.js,
 *             code-ide.js, code-hybrid.js, code-agents.js, code-shell.js
 * Project data is persisted by code-service. Intelligence, terminal,
 * diagnostics and provider calls live in code-engine.js.
 */
(function(global) {
  'use strict';

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeModes = global.SuperioX.codeModes || {};
  /* Lazy: resolve code-service on every call so load order can never
     capture an undefined service forever. */
  const service = new Proxy({}, {
    get: function (_target, prop) {
      const real = global.SuperioX.codeService;
      if (!real) throw new Error('Missing code-service.js');
      const value = real[prop];
      return typeof value === 'function' ? value.bind(real) : value;
    }
  });
  /* If code-engine.js is missing or loaded after this file, the UI must
     still work: buttons, tabs and explorer never die silently. The
     fallback keeps editing alive and says exactly what to fix. */
  const engine = global.SuperioX.codeEngine || {
    missing: true,
    languageOf: (path) => ({ id: 'text', label: (path.split('.').pop() || 'Text').toUpperCase(), comment: '//' }),
    extOf: (path) => (path.split('.').pop() || '').toLowerCase(),
    isTextPath: () => true,
    normalizePath: (path) => String(path || '').trim().replace(/^\/+/, ''),
    diagnostics: () => [],
    indexProject: () => ({ symbols: [], findSymbol: () => [], references: () => [] }),
    diffLines: () => ({ added: 0, removed: 0, text: '' }),
    buildPreview: () => null,
    getProvider: () => null,
    setProvider: () => { throw new Error('code-engine.js is not loaded. Add <script src="code-engine.js"></script> before code-workspace.js in index.html.'); },
    highlight: null,
    terminal: () => { throw new Error('code-engine.js is not loaded. Add its script tag before code-workspace.js in index.html.'); },
    runAgent: () => { throw new Error('code-engine.js is not loaded.'); },
    saveSnapshot: () => { throw new Error('code-engine.js is not loaded.'); },
    listSnapshots: () => []
  };
  const state = {
    host: null,
    projectId: null,
    onClose: null,
    mode: 'ide',
    files: [],
    tasks: [],
    activePath: null,
    openPaths: [],
    bottomPanel: '',
    message: '',
    split: 45,
    explorerOpen: false,
    menuOpen: false,
    menuSettled: false,
    queueSettled: false,
    explorerAnim: false,
    commandDraft: '',
    queueMode: 'auto',
    queueMenuOpen: false,
    attachments: [],
    createKind: null,
    fileMenuPath: null,
    segFrom: null,
    enterMode: true,
    expanded: new Set(),
    saveTimer: null,
    boundHost: null,
    projectName: '',
    loaded: false,
    sessionRestored: false,
    dirtyPaths: new Set(),
    proposal: null,
    agentLog: [],
    agentRunning: false,
    agentAbort: null,
    terminalLines: [],
    terminalCwd: '',
    terminalHistory: [],
    historyIndex: -1,
    terminalFocus: false,
    pendingLine: null,
    editorScroll: {},
    composerObserver: null,
    composerResizeBound: false,
    resolvedTheme: 'dark',
    themeWatcherBound: false
  };
  const modeCache = {};

  function modeApi(id) {
    if (!modeCache[id]) {
      const factory = global.SuperioX.codeModes[id];
      if (!factory) return null;
      modeCache[id] = factory(ctx);
    }
    return modeCache[id];
  }

  /* Context handed to every mode file. One shared state, no copies. */
  const ctx = {
    state, service, engine, esc, fileName, icon, logoSvg, svgIcon,
    setMessage, activeFile, renderWorkspace, refresh, renderPreview,
    applyProposal, rejectProposal, saveAgentStore,
    mode: modeApi
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function fileName(path) {
    return path.split('/').pop();
  }

  function icon(label) {
    return '<span class="cdx-ws__icon" aria-hidden="true">' + label + '</span>';
  }

  /* CDX logo: real artwork lives in cdx-logo.js (traced from the supplied
     logo). Load cdx-logo.js before this file. The hexagon below is only a
     fallback so the workspace never breaks if the logo file is missing. */
  function logoSvg(className) {
    if (global.SuperioX && global.SuperioX.cdxLogo) return global.SuperioX.cdxLogo.svg(className);
    return '<svg class="' + className + '" viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true">' +
      '<path d="M50 4 90 27v46L50 96 10 73V27Z" stroke-width="3.4" stroke-linejoin="miter"/></svg>';
  }

  function svgIcon(name) {
    const paths = {
      code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 18 2 12 8 6"/>',
      layers: '<polygon points="12 2 22 8 12 14 2 8"/><polyline points="2 13 12 19 22 13"/>',
      agents: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
      search: '<circle cx="11" cy="11" r="7"/><line x1="16.65" y1="16.65" x2="21" y2="21"/>',
      more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
      folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
      folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>' +
        '<line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/>',
      filePlus: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/>' +
        '<polyline points="14 3 14 8 19 8"/>' +
        '<line x1="12" y1="12" x2="12" y2="18"/><line x1="9" y1="15" x2="15" y2="15"/>',
      upload: '<path d="M12 15V4"/><polyline points="7 9 12 4 17 9"/>' +
        '<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
      branch: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8.5v7M18 10.5c0 4-5 3.5-8 5"/>',
      sparkle: '<path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/>',
      chevron: '<polyline points="6 9 12 15 18 9"/>',
      back: '<polyline points="15 18 9 12 15 6"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
      send: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
      download: '<path d="M12 3v12"/><polyline points="6 11 12 17 18 11"/><path d="M4 21h16"/>',
      server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><line x1="7" y1="7.5" x2="7.01" y2="7.5"/><line x1="7" y1="16.5" x2="7.01" y2="16.5"/>',
      shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6Z"/><polyline points="9 12 11 14 15 10"/>',
      check: '<circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 15.5 9.5"/>',
      nodes: '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5 6 16.5M12 7.5l6 9M7.5 19h9"/>'
    };
    return '<svg class="cdx-ws__svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || '') + '</svg>';
  }

  function setMessage(message) {
    state.message = message;
    const status = state.host && state.host.querySelector('[data-role="status"]');
    if (status) status.textContent = message;
  }

  /* System theme, live. The workspace was hard-coded dark, so flipping
     iOS dark/light changed the browser frame and nothing here.
     Resolution order: manual Light/Dark setting wins; System/Auto
     follows the OS; otherwise the shell's resolved theme; otherwise
     the OS. A matchMedia listener + attribute observer apply the
     change in place, no reload and no re-render, so editor scroll,
     focus and drafts survive the flip. Light styles: .is-light in
     code-workspace.css / code-ide.css. */
  function resolvedTheme() {
    const root = document.documentElement;
    const setting = root.dataset.theme;
    if (setting === 'light' || setting === 'dark') return setting;
    const system = () => (global.matchMedia &&
      global.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    if (setting === 'auto' || setting === 'system') return system();
    const resolved = root.dataset.themeResolved;
    if (resolved === 'light' || resolved === 'dark') return resolved;
    return system();
  }
  function applyTheme() {
    const theme = resolvedTheme();
    state.resolvedTheme = theme;
    if (!state.host) return;
    state.host.classList.toggle('is-light', theme === 'light');
    state.host.dataset.theme = theme;
    const workspace = state.host.querySelector('.cdx-workspace');
    if (workspace) workspace.classList.toggle('is-light', theme === 'light');
  }
  function bindThemeWatcher() {
    if (state.themeWatcherBound) return;
    state.themeWatcherBound = true;
    if (global.matchMedia) {
      const media = global.matchMedia('(prefers-color-scheme: light)');
      if (media.addEventListener) media.addEventListener('change', applyTheme);
      else if (media.addListener) media.addListener(applyTheme);
    }
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(applyTheme).observe(document.documentElement, {
        attributes: true, attributeFilter: ['data-theme', 'data-theme-resolved']
      });
    }
  }

  function activeFile() {
    return state.files.find((file) => file.path === state.activePath && file.kind === 'file') || null;
  }

  function motionOn() {
    return !!(global.SuperioMotion && typeof global.SuperioMotion.enabled === 'function' && global.SuperioMotion.enabled());
  }

  function overlayMs(kind) {
    if (global.SuperioMotion && typeof global.SuperioMotion.durationMs === 'function') {
      return global.SuperioMotion.durationMs(kind === 'pop' ? '--cdx-duration-pop' : '--cdx-duration-sheet', kind === 'pop' ? 380 : 480);
    }
    return kind === 'pop' ? 380 : 480;
  }

  function armWorkspaceOverlays() {
    if (!state.host) return;
    const menu = state.host.querySelector('.cdx-ws__more-menu');
    const queue = state.host.querySelector('.cdx-ws__queue-menu');
    const sheets = state.host.querySelectorAll('.cdx-ws__sheet-backdrop');
    const paint = global.SuperioMotion && global.SuperioMotion.afterPaint
      ? global.SuperioMotion.afterPaint
      : function (fn) { requestAnimationFrame(function () { requestAnimationFrame(fn); }); };
    if (state.menuOpen && menu && !state.menuSettled) {
      menu.classList.remove('is-leaving', 'is-in');
      paint(function () {
        menu.classList.add('is-in');
        state.menuSettled = true;
      });
    }
    if (!state.menuOpen) state.menuSettled = false;
    if (state.queueMenuOpen && queue && !state.queueSettled) {
      queue.classList.remove('is-leaving', 'is-in');
      paint(function () {
        queue.classList.add('is-in');
        state.queueSettled = true;
      });
    }
    if (!state.queueMenuOpen) state.queueSettled = false;
    sheets.forEach(function (sheet) {
      if (global.SuperioMotion && typeof global.SuperioMotion.sheetEnter === 'function') {
        global.SuperioMotion.sheetEnter(sheet);
      } else {
        sheet.classList.add('is-in');
      }
    });
  }

  function closeOverlayThen(selector, apply) {
    const node = state.host && state.host.querySelector(selector);
    if (!node || !motionOn()) {
      apply();
      return;
    }
    node.classList.add('is-leaving');
    node.classList.remove('is-in');
    const wait = overlayMs(selector.indexOf('menu') !== -1 ? 'pop' : 'sheet');
    global.setTimeout(apply, wait + 40);
  }

  function renderWorkspace() {
    if (!state.host) return;
    const mode = modeApi(state.mode);
    const modes = [
      { id: 'ide', label: 'CODE', icon: 'code' },
      { id: 'hybrid', label: 'HYBRID', icon: 'layers' },
      { id: 'agents', label: 'AGENTS', icon: 'agents' }
    ];
    const segIndex = modes.findIndex((item) => item.id === state.mode);
    const segStart = state.segFrom == null ? segIndex : state.segFrom;
    const entering = state.enterMode;
    state.enterMode = false;
    state.resolvedTheme = resolvedTheme();
    state.host.classList.toggle('is-light', state.resolvedTheme === 'light');
    state.host.dataset.theme = state.resolvedTheme;
    state.host.innerHTML = '<section class="cdx-workspace is-mode-' + state.mode + (state.resolvedTheme === 'light' ? ' is-light' : '') + (state.menuOpen ? ' is-menu-open' : '') + (state.queueMenuOpen ? ' is-queue-open' : '') + '" aria-label="CDX CODE project workspace">' +
      '<header class="cdx-ws__topbar">' +
      '<button type="button" class="cdx-ws__lockup" data-action="back" aria-label="Back to projects">' + svgIcon('back') + logoSvg('cdx-ws__logo') +
      '<span class="cdx-ws__wordmark"><strong>CDX</strong><small>CODE</small></span></button>' +
      '<span class="cdx-ws__top-divider" aria-hidden="true"></span>' +
      '<button type="button" class="cdx-ws__project" data-action="project-settings" aria-label="Project settings">' +
      '<span class="cdx-ws__project-name">' + esc(state.projectName || 'Project') + svgIcon('chevron') + '</span>' +
      '<span class="cdx-ws__branch">' + svgIcon('branch') + 'local<i aria-hidden="true"></i><em>Saved locally</em></span></button>' +
      '<div class="cdx-ws__top-actions">' +
      '<button type="button" class="cdx-ws__round-button" data-action="toggle-search" aria-label="Search project files">' + svgIcon('search') + '</button>' +
      '<span class="cdx-ws__more-wrap">' +
      '<button type="button" class="cdx-ws__round-button" data-action="toggle-menu" aria-label="Workspace menu" aria-haspopup="menu" aria-expanded="' + state.menuOpen + '">' + svgIcon('more') + '</button>' +
        '<span class="cdx-ws__more-menu' + (state.menuOpen && state.menuSettled ? ' is-in' : '') + '" role="menu">' +
        '<button type="button" data-action="toggle-panel" data-panel="terminal">' + svgIcon('code') + 'Terminal</button>' +
        '<button type="button" data-action="toggle-panel" data-panel="problems">' + svgIcon('shield') + 'Problems</button>' +
        '<button type="button" data-action="toggle-panel" data-panel="preview">' + svgIcon('layers') + 'Preview</button>' +
        '<span class="cdx-ws__more-divider"></span>' +
        '<button type="button" data-action="project-settings">' + svgIcon('folder') + 'Project settings</button>' +
        '<button type="button" data-action="back-to-project">' + svgIcon('back') + 'Back to project</button>' +
        '</span>' +
      '</span></div></header>' +
      '<button type="button" class="cdx-ws__menu-backdrop" data-action="close-menu" aria-label="Close menu"' + (state.menuOpen ? '' : ' hidden') + '></button>' +
      '<nav class="cdx-ws__modebar" aria-label="Workspace mode"><div class="cdx-ws__segmented" style="--seg-index:' + segStart + '">' +
      '<span class="cdx-ws__segmented-thumb" aria-hidden="true"></span>' +
      modes.map((mode) => '<button type="button" data-action="mode" data-mode="' + mode.id + '" aria-pressed="' + (state.mode === mode.id) + '" class="' + (state.mode === mode.id ? 'is-active' : '') + '">' +
      svgIcon(mode.icon) + '<span>' + mode.label + '</span></button>').join('') +
      '</div></nav>' +
      '<main class="cdx-ws__main' + (entering ? ' is-entering' : '') + '" data-mode="' + state.mode + '">' +
      '<div class="cdx-ws__watermark" aria-hidden="true">' + logoSvg('cdx-ws__watermark-logo') + '</div>' +
      (mode ? mode.render() : '<p class="cdx-ws__empty">Missing mode file: code-' + state.mode + '.js</p>') +
      '</main>' +
      ((modeApi('ide') && modeApi('ide').renderOverlays) ? modeApi('ide').renderOverlays() : '') +
      (state.bottomPanel ? renderBottomPanel() : '') +
      '<footer class="cdx-ws__command"><div class="cdx-ws__command-card">' +
      (state.attachments.length ?
        '<div class="cdx-ws__attachments">' + state.attachments.map((file, index) =>
          '<span class="cdx-ws__attachment">' +
          (file.url && file.type.startsWith('image/') ? '<img src="' + file.url + '" alt="">' :
           file.url && file.type.startsWith('video/') ? '<video src="' + file.url + '" muted playsinline preload="metadata"></video>' : '') +
          '<span class="cdx-ws__attachment-name">' + esc(file.name) +
          '<small>' + esc(file.type || 'file') + ' \u00B7 ' + Math.max(1, Math.round(file.size / 1024)) + ' KB</small></span>' +
          '<button type="button" data-action="remove-attachment" data-index="' + index + '" aria-label="Remove ' + esc(file.name) + '">\u00D7</button></span>'
        ).join('') + '</div>' : '') +
      '<textarea data-role="command" rows="1" placeholder="Make something great..." aria-label="AI command">' + esc(state.commandDraft || '') + '</textarea>' +
      '<div class="cdx-ws__command-controls">' +
      '<button type="button" class="cdx-ws__round-button" data-action="attach-context" aria-label="Attach context">' + svgIcon('plus') + '</button>' +
      '<span class="cdx-ws__queue-wrap">' +
        '<span class="cdx-ws__queue-menu' + (state.queueMenuOpen && state.queueSettled ? ' is-in' : '') + '" role="menu">' +
        '<button type="button" data-action="set-queue" data-queue="auto"><span class="cdx-ws__queue-check">' + (state.queueMode === 'auto' ? '\u2713' : '') + '</span>AUTO</button>' +
        '<button type="button" data-action="set-queue" data-queue="local"><span class="cdx-ws__queue-check">' + (state.queueMode === 'local' ? '\u2713' : '') + '</span>LOCAL QUEUE</button>' +
        '</span>' +
      '<button type="button" class="cdx-ws__auto" data-action="toggle-queue-menu" aria-haspopup="menu" aria-expanded="' + state.queueMenuOpen + '">' +
      (state.queueMode === 'auto' ? 'AUTO' : 'LOCAL') + svgIcon('chevron') + '</button></span>' +
      '<button type="button" class="cdx-ws__agent-pill" data-action="agent-selector" aria-label="CDX Agent provider">' + svgIcon('sparkle') + '<span>' + esc(providerLabel()) + '</span>' + svgIcon('chevron') + '</button>' +
      '<span class="cdx-ws__command-spacer"></span>' +
      '<button type="button" class="cdx-ws__mic" data-action="voice-input" aria-label="Voice input">' + svgIcon('mic') + '</button>' +
      '<button type="button" class="cdx-ws__send' + ((state.commandDraft || '').trim() ? ' is-ready' : '') + '" data-action="send-command" aria-label="Send">' + svgIcon('send') + '</button>' +
      '</div></div>' +
      '<div class="cdx-ws__command-help" data-role="status">' + esc(state.message || statusLine()) + '</div></footer>' +
      '<input type="file" data-role="import-file" hidden>' +
      '<input type="file" data-role="attach-file" multiple hidden ' +
      'accept="image/*,video/*,.txt,.md,.js,.ts,.tsx,.jsx,.json,.css,.html,.py,.pdf,.zip">' +
      '</section>';
    syncComposerHeight();
    armWorkspaceOverlays();
    if (mode && mode.afterRender) mode.afterRender();
    requestAnimationFrame(measureComposer);
    if (state.bottomPanel === 'preview') renderPreview();
    /* Thumb was rendered at the old index; move it now so CSS slides it. */
    if (state.segFrom != null && state.segFrom !== segIndex) {
      const bar = state.host.querySelector('.cdx-ws__segmented');
      state.segFrom = null;
      const thumb = bar && bar.querySelector('.cdx-ws__segmented-thumb');
      if (thumb) requestAnimationFrame(() => requestAnimationFrame(() => {
        thumb.style.transform = 'translateX(calc(' + segIndex + ' * (100% + 4px)))';
      }));
    } else state.segFrom = null;
    saveSession();
    if (state.bottomPanel === 'terminal') {
      const output = state.host.querySelector('[data-role="terminal-output"]');
      if (output) output.scrollTop = output.scrollHeight;
      if (state.terminalFocus) {
        state.terminalFocus = false;
        const input = state.host.querySelector('[data-role="terminal-input"]');
        if (input) input.focus({ preventScroll: true });
      }
    }
  }

  /* The text bar floats over the content, so modes need to know
     where "above the bar" is: HYBRID agent content pads there,
     AGENTS pads there, windows stop there. Measured as the
     distance from the workspace bottom edge to the bar's top,
     NOT the bar's own height: in CODE the status strip docks
     above the bar inside the footer, and measuring height
     alone left things floating mid-code and capped the
     HYBRID splitter at the same wrong line. Kept in --cdx-composer-h, live, so it
     stays right when the bar grows (multiline, attachments,
     status line), the keyboard moves it, or the mode changes.
     CODE code itself ignores it and runs behind everything. */
  function measureComposer() {
    if (!state.host) return;
    const workspace = state.host.querySelector('.cdx-workspace');
    const command = state.host.querySelector('.cdx-ws__command');
    if (!workspace || !command) return;
    const height = Math.round(
      workspace.getBoundingClientRect().bottom -
      command.getBoundingClientRect().top);
    if (!height) return;
    const current = parseFloat(workspace.style.getPropertyValue('--cdx-composer-h')) || 0;
    if (Math.abs(current - height) <= 1) return;
    workspace.style.setProperty('--cdx-composer-h', height + 'px');
    const hybrid = modeApi('hybrid');
    if (hybrid && hybrid.applySplit) hybrid.applySplit();
  }
  function syncComposerHeight() {
    measureComposer();
    if (state.composerObserver) state.composerObserver.disconnect();
    state.composerObserver = null;
    const command = state.host && state.host.querySelector('.cdx-ws__command');
    if (command && typeof ResizeObserver !== 'undefined') {
      state.composerObserver = new ResizeObserver(measureComposer);
      state.composerObserver.observe(command);
    }
    if (!state.composerResizeBound) {
      state.composerResizeBound = true;
      global.addEventListener('resize', measureComposer);
      if (global.visualViewport) global.visualViewport.addEventListener('resize', measureComposer);
    }
  }

  function providerLabel() {
    const provider = engine && engine.getProvider();
    return provider ? provider.model.slice(0, 14) : 'CDX \u2026';
  }

  function statusLine() {
    if (engine.missing) return 'code-engine.js not loaded \u00B7 add its script tag before code-workspace.js';
    if (state.agentRunning) return 'CDX Agent is working\u2026';
    if (state.proposal) return 'Proposal ready \u00B7 review it in HYBRID';
    const provider = engine && engine.getProvider();
    if (provider) return 'Connected \u00B7 ' + provider.model;
    if (state.tasks.length) return state.tasks.length + ' queued task' + (state.tasks.length === 1 ? '' : 's') + ' \u00B7 tap CDX to connect a provider';
    return '';
  }

  /* Session: reopening a project restores tabs/mode/split. The create
     card only appears when the project truly has no files. */
  function saveSession() {
    if (!state.projectId || !state.loaded) return;
    try {
      global.localStorage.setItem('cdx:session:' + state.projectId, JSON.stringify({
        openPaths: state.openPaths, activePath: state.activePath, mode: state.mode,
        split: state.split, queueMode: state.queueMode, expanded: [...state.expanded]
      }));
    } catch (error) { /* storage full: session is best-effort */ }
  }

  function restoreSession() {
    let saved = null;
    try { saved = JSON.parse(global.localStorage.getItem('cdx:session:' + state.projectId) || 'null'); }
    catch (error) { saved = null; }
    const filePaths = new Set(state.files.filter((f) => f.kind === 'file').map((f) => f.path));
    if (saved) {
      state.openPaths = (saved.openPaths || []).filter((path) => filePaths.has(path));
      state.activePath = filePaths.has(saved.activePath) ? saved.activePath : (state.openPaths[state.openPaths.length - 1] || null);
      if (['ide', 'hybrid', 'agents'].includes(saved.mode)) state.mode = saved.mode;
      if (saved.split >= 25 && saved.split <= 100) state.split = saved.split;
      if (saved.queueMode) state.queueMode = saved.queueMode;
      state.expanded = new Set((saved.expanded || []).filter((path) =>
        state.files.some((f) => f.path === path && f.kind === 'folder')));
    }
    if (!state.activePath && filePaths.size) {
      const preferred = ['index.html', 'README.md', 'readme.md', 'src/index.js', 'src/app.js', 'main.js', 'app.js']
        .find((path) => filePaths.has(path)) ||
        state.files.filter((f) => f.kind === 'file').map((f) => f.path).sort()[0];
      state.openPaths = [preferred];
      state.activePath = preferred;
    }
    /* Expand parents of the active file so it is visible in explorer. */
    if (state.activePath) {
      const parts = state.activePath.split('/');
      for (let i = 1; i < parts.length; i++) state.expanded.add(parts.slice(0, i).join('/'));
    }
  }

  function saveAgentStore() {
    if (!state.projectId) return;
    try {
      const raw = JSON.stringify({ log: state.agentLog.slice(-50), proposal: state.proposal });
      if (raw.length < 2000000) global.localStorage.setItem('cdx:agent:' + state.projectId, raw);
    } catch (error) { /* best-effort */ }
  }

  function loadAgentStore() {
    state.agentLog = [];
    state.proposal = null;
    try {
      const saved = JSON.parse(global.localStorage.getItem('cdx:agent:' + state.projectId) || 'null');
      if (!saved) return;
      state.agentLog = Array.isArray(saved.log) ? saved.log : [];
      if (saved.proposal && Array.isArray(saved.proposal.edits) && saved.proposal.edits.length) {
        saved.proposal.edits.forEach((edit) => {
          const diff = engine.diffLines(edit.before, edit.content);
          edit.added = diff.added; edit.removed = diff.removed; edit.diff = diff.text;
        });
        state.proposal = saved.proposal;
      }
    } catch (error) { /* corrupted store: start clean */ }
  }

  async function applyProposal() {
    const proposal = state.proposal;
    if (!proposal) { setMessage('Nothing to approve.'); return; }
    try { engine.saveSnapshot(state.projectId, state.files, 'Before agent changes'); }
    catch (error) { /* snapshot is a safety net, not a blocker */ }
    for (const edit of proposal.edits) {
      const exists = state.files.some((f) => f.path === edit.path && f.kind === 'file');
      if (edit.action === 'delete') { if (exists) await service.deleteFile(state.projectId, edit.path); }
      else {
        if (!exists) await service.createFile(state.projectId, edit.path, 'file');
        await service.saveFile(state.projectId, edit.path, edit.content);
      }
    }
    state.proposal = null;
    state.agentLog.push({ role: 'agent', text: 'Applied ' + proposal.edits.length + ' file change(s). Snapshot saved first; restore it from Terminal with: snapshots', at: Date.now() });
    const first = proposal.edits.find((edit) => edit.action !== 'delete');
    if (first) {
      if (!state.openPaths.includes(first.path)) state.openPaths.push(first.path);
      state.activePath = first.path;
    }
    state.openPaths = state.openPaths.filter((path) =>
      !proposal.edits.some((edit) => edit.action === 'delete' && edit.path === path));
    saveAgentStore();
    await refresh();
    setMessage('Changes applied.');
  }

  function rejectProposal() {
    if (!state.proposal) { setMessage('Nothing to reject.'); return; }
    state.proposal = null;
    state.agentLog.push({ role: 'agent', text: 'Proposal rejected. No files were changed.', at: Date.now() });
    saveAgentStore();
    renderWorkspace();
    setMessage('Proposal rejected.');
  }

  function configureProvider() {
    const current = engine.getProvider();
    const endpoint = global.prompt('AI provider endpoint (OpenAI-compatible)', current ? current.endpoint : 'https://api.openai.com/v1');
    if (endpoint == null) return;
    const model = global.prompt('Model name', current ? current.model : '');
    if (model == null) return;
    const key = global.prompt('API key. Kept only for this browser session, never saved to the project. Leave empty to disconnect.', '');
    if (key == null) return;
    try {
      if (!key.trim()) {
        engine.setProvider(null);
        setMessage('Provider disconnected. Tasks will queue locally.');
      } else {
        engine.setProvider({ endpoint, model, key });
        setMessage('Connected to ' + model.trim() + '. Send a task in HYBRID or AGENTS.');
      }
    } catch (error) { setMessage(error.message); }
    renderWorkspace();
  }

  /* Sandboxed JS execution: Worker, no DOM, network disabled. */
  function runInWorker(code, withTests) {
    return new Promise((resolve) => {
      const prelude = 'const __logs=[];const __results=[];' +
        'self.fetch=undefined;self.XMLHttpRequest=undefined;self.importScripts=undefined;self.WebSocket=undefined;' +
        'const console={log:(...a)=>__logs.push(a.map(String).join(" ")),error:(...a)=>__logs.push("ERROR "+a.map(String).join(" ")),warn:(...a)=>__logs.push(a.map(String).join(" "))};' +
        (withTests
          ? 'const test=(name,fn)=>{try{const r=fn();if(r&&r.then)__results.push("FAIL "+name+" (async tests not supported)");else __results.push("PASS "+name);}catch(e){__results.push("FAIL "+name+": "+e.message);}};' +
            'const assert=(cond,msg)=>{if(!cond)throw new Error(msg||"assertion failed");};' +
            'assert.equal=(a,b)=>{if(a!==b)throw new Error(a+" !== "+b);};'
          : '');
      const source = prelude + '\ntry{\n' + code + '\n}catch(e){__logs.push("ERROR "+e.message);}' +
        '\npostMessage({logs:__logs,results:__results});';
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      const worker = new Worker(url);
      const timer = setTimeout(() => { worker.terminate(); URL.revokeObjectURL(url); resolve('Timed out after 3s (possible infinite loop).'); }, 3000);
      worker.onmessage = (event) => {
        clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url);
        const lines = (event.data.results || []).concat(event.data.logs || []);
        resolve(lines.join('\n') || '(no output)');
      };
      worker.onerror = (event) => {
        clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url);
        resolve('ERROR ' + (event.message || 'worker failed'));
      };
    });
  }

  function terminalHost() {
    return {
      projectId: state.projectId,
      files: () => state.files,
      create: (path, kind) => service.createFile(state.projectId, path, kind),
      save: (path, content) => service.saveFile(state.projectId, path, content),
      remove: (path) => service.deleteFile(state.projectId, path),
      rename: (from, to) => service.renameFile(state.projectId, from, to),
      duplicate: (from, to) => service.duplicateFile(state.projectId, from, to),
      open: (path) => {
        if (!state.openPaths.includes(path)) state.openPaths.push(path);
        state.activePath = path;
        state.bottomPanel = '';
        if (state.mode === 'agents') state.mode = 'ide';
      },
      runJS: (path) => {
        const file = state.files.find((f) => f.path === path);
        return runInWorker(String(file.content || ''), false);
      },
      runTests: async () => {
        const tests = state.files.filter((f) => f.kind === 'file' && /\.(test|spec)\.(js|mjs|cjs)$/.test(f.path));
        if (!tests.length) return 'No test files found. Create e.g. app.test.js with test("name", () => assert(true)).';
        const out = [];
        for (const file of tests) out.push(file.path + '\n' + await runInWorker(String(file.content || ''), true));
        return out.join('\n\n');
      }
    };
  }

  function panelShell(title, body) {
    return '<section class="cdx-ws__bottom-panel"><div class="cdx-ws__panel-heading"><b>' + title +
      '</b><button type="button" data-action="close-panel" aria-label="Close panel">\u00D7</button></div>' + body + '</section>';
  }

  function renderBottomPanel() {
    if (state.bottomPanel === 'preview') {
      const preview = engine.buildPreview(state.files);
      return panelShell('PREVIEW', preview
        ? '<iframe class="cdx-ws__preview" data-role="preview" title="Project preview" sandbox="allow-scripts"></iframe>'
        : '<p class="cdx-ws__panel-empty">Add an HTML file (for example, index.html) to preview this project.</p>');
    }
    if (state.bottomPanel === 'terminal') {
      const lines = state.terminalLines.length ? state.terminalLines.join('\n')
        : 'CDX Terminal \u00B7 project commands run on this device. Type help.';
      return panelShell('TERMINAL',
        '<div class="cdx-ws__terminal" data-role="terminal-output" style="flex:1;min-height:0;overflow-y:auto;white-space:pre-wrap;overflow-wrap:anywhere">' +
        esc(lines) + '</div>' +
        '<form data-role="terminal-form" style="display:flex;gap:8px;align-items:center;padding:8px 16px;border-top:1px solid var(--ws-border-soft)">' +
        '<span style="color:var(--ws-muted);font:12px ui-monospace,Menlo,monospace">/' + esc(state.terminalCwd) + ' \u203A</span>' +
        '<input data-role="terminal-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ' +
        'placeholder="help" aria-label="Terminal command" style="flex:1;min-width:0;border:0;outline:0;color:var(--ws-text);background:transparent;font:12px ui-monospace,Menlo,monospace"></form>');
    }
    if (state.bottomPanel === 'diff') {
      const body = state.proposal
        ? state.proposal.edits.map((edit) =>
            '<p style="margin:12px 16px 4px;color:var(--ws-text);font-size:13px"><b>' + esc(edit.action.toUpperCase()) +
            ' ' + esc(edit.path) + '</b> <span style="color:var(--ws-muted)">+' + edit.added + ' -' + edit.removed + '</span></p>' +
            '<pre style="margin:0 16px 12px;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--ws-text-2);font:12px/1.6 ui-monospace,Menlo,monospace">' +
            esc(edit.diff) + '</pre>').join('')
        : '<p class="cdx-ws__panel-empty">No pending proposal.</p>';
      return panelShell('REVIEW CHANGES',
        '<div style="flex:1;min-height:0;overflow-y:auto">' + body + '</div>');
    }
    const problems = engine.diagnostics(state.files);
    return panelShell('PROBLEMS', problems.length
      ? '<div style="flex:1;min-height:0;overflow-y:auto;padding:4px 8px">' + problems.map((problem) =>
          '<button type="button" data-action="open-problem" data-path="' + esc(problem.path) + '" data-line="' + problem.line + '" ' +
          'style="display:flex;gap:10px;width:100%;padding:9px 10px;border:0;border-radius:12px;color:var(--ws-text-2);background:transparent;text-align:left;font:inherit;font-size:13px;cursor:pointer">' +
          '<span style="color:' + (problem.severity === 'warning' ? '#f59e0b' : '#ef4444') + '">\u25CF</span>' +
          '<span style="flex:1;min-width:0">' + esc(problem.message) + '</span>' +
          '<span style="color:var(--ws-faint);white-space:nowrap">' + esc(problem.path) + ':' + problem.line + '</span></button>').join('') + '</div>'
      : '<p class="cdx-ws__panel-empty">No problems found by local diagnostics (JSON, JavaScript, CSS, HTML, Python).</p>');
  }

  function renderPreview() {
    const frame = state.host.querySelector('[data-role="preview"]');
    const preview = engine.buildPreview(state.files);
    if (frame && preview) frame.srcdoc = preview.html;
  }

  async function refresh() {
    const project = await service.getProject(state.projectId);
    if (!project) throw new Error('Project not found.');
    state.projectName = project.name;
    state.files = await service.listFiles(state.projectId);
    state.tasks = await service.listTasks(state.projectId);
    /* Drop tabs whose files no longer exist. */
    const filePaths = new Set(state.files.filter((f) => f.kind === 'file').map((f) => f.path));
    state.openPaths = state.openPaths.filter((path) => filePaths.has(path));
    if (state.activePath && !filePaths.has(state.activePath)) {
      state.activePath = state.openPaths[state.openPaths.length - 1] || null;
    }
    if (!state.sessionRestored) {
      state.sessionRestored = true;
      restoreSession();
      loadAgentStore();
    }
    state.loaded = true;
    renderWorkspace();
  }

  async function persistIfNeeded() {
    if (!state.saveTimer && !state.dirtyPaths.size) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const ide = modeApi('ide');
    if (ide) await ide.persistEditor();
  }

  async function handleAction(action, target) {
    const path = target.dataset.path || target.closest('[data-path]')?.dataset.path;
    if (action === 'back') {
      state.menuOpen = false;
      await persistIfNeeded();
      if (state.onClose) state.onClose();
    } else if (action === 'back-to-project') {
      /* Stay in the project, in whichever mode the user already was
         (CODE, HYBRID or AGENTS): just close menu/panel/sheets. */
      state.menuOpen = false;
      state.queueMenuOpen = false;
      state.bottomPanel = '';
      state.createKind = null;
      state.fileMenuPath = null;
      renderWorkspace();
    } else if (action === 'mode') {
      if (target.dataset.mode === state.mode) return;
      await persistIfNeeded();
      state.segFrom = ['ide', 'hybrid', 'agents'].indexOf(state.mode);
      state.mode = target.dataset.mode;
      state.enterMode = true;
      state.queueMenuOpen = false;
      state.menuOpen = false;
      if (global.innerWidth <= 760) state.explorerOpen = false;
      renderWorkspace();
    } else if (action === 'toggle-queue-menu') {
      if (state.queueMenuOpen) {
        closeOverlayThen('.cdx-ws__queue-menu', function () {
          state.queueMenuOpen = false;
          renderWorkspace();
        });
        return;
      }
      state.queueMenuOpen = true;
      state.menuOpen = false;
      renderWorkspace();
    } else if (action === 'set-queue') {
      state.queueMode = target.dataset.queue;
      state.queueMenuOpen = false;
      renderWorkspace();
      setMessage(state.queueMode === 'local'
        ? 'Local queue: tasks are saved on this device, not executed.'
        : (engine.getProvider()
          ? 'Auto: tasks run immediately with ' + engine.getProvider().model + '.'
          : 'Auto: connect a provider with the CDX button, or tasks queue locally.'));
    } else if (action === 'toggle-panel') {
      state.bottomPanel = state.bottomPanel === target.dataset.panel ? '' : target.dataset.panel;
      state.menuOpen = false;
      renderWorkspace();
    } else if (action === 'close-panel') {
      state.bottomPanel = '';
      renderWorkspace();
    } else if (action === 'send-command') {
      const input = state.host.querySelector('[data-role="command"]');
      const value = input ? input.value.trim() : '';
      if (!value && !state.attachments.length) { setMessage('Write a task or question first.'); return; }
      const attachedText = state.attachments.filter((f) => f.text)
        .map((f) => '\n\n--- ATTACHED: ' + f.name + ' ---\n' + f.text).join('');
      const attachedNames = state.attachments.filter((f) => !f.text)
        .map((f) => f.name);
      const instruction = (value || 'Review the attached files.') + attachedText +
        (attachedNames.length ? '\n\nAttachments (names only, content not sent): ' + attachedNames.join(', ') : '');
      state.commandDraft = '';
      if (input) input.value = '';
      state.attachments.forEach((file) => { if (file.url) URL.revokeObjectURL(file.url); });
      state.attachments = [];
      const agents = modeApi('agents');
      if (!agents) { setMessage('Missing mode file: code-agents.js'); return; }
      await agents.createTask(instruction);
      if (state.mode === 'ide' && state.proposal) setMessage('Proposal ready. Open HYBRID to review it.');
    } else if (action === 'cancel-agent') {
      if (state.agentAbort) state.agentAbort.abort();
    } else if (action === 'apply-proposal') {
      await applyProposal();
    } else if (action === 'reject-proposal') {
      rejectProposal();
    } else if (action === 'open-problem') {
      const path = target.dataset.path;
      if (!state.openPaths.includes(path)) state.openPaths.push(path);
      state.activePath = path;
      state.pendingLine = Number(target.dataset.line) || 1;
      state.bottomPanel = '';
      if (state.mode === 'agents') state.mode = 'ide';
      renderWorkspace();
    } else if (action === 'toggle-menu') {
      if (state.menuOpen) {
        closeOverlayThen('.cdx-ws__more-menu', function () {
          state.menuOpen = false;
          renderWorkspace();
        });
        return;
      }
      state.menuOpen = true;
      state.queueMenuOpen = false;
      renderWorkspace();
    } else if (action === 'close-menu') {
      if (!state.menuOpen) return;
      closeOverlayThen('.cdx-ws__more-menu', function () {
        state.menuOpen = false;
        renderWorkspace();
      });
    } else if (action === 'toggle-search') {
      if (state.mode === 'agents') state.mode = 'ide';
      state.explorerOpen = true;
      state.explorerAnim = global.innerWidth <= 760;
      renderWorkspace();
      const search = state.host.querySelector('[data-role="file-search"]');
      if (search) search.focus();
    } else if (action === 'agent-selector') {
      configureProvider();
    } else if (action === 'voice-input') {
      const Recognition = global.SpeechRecognition || global.webkitSpeechRecognition;
      if (!Recognition) { setMessage('Voice input is not available in this browser.'); return; }
      const recognition = new Recognition();
      recognition.lang = 'en-US';
      recognition.onresult = (event) => {
        const text = event.results[0][0].transcript;
        state.commandDraft = text;
        const input = state.host.querySelector('[data-role="command"]');
        if (input) input.value = text;
      };
      recognition.onerror = () => setMessage('Voice input failed. Try again.');
      recognition.start();
    }
    else if (action === 'attach-context') {
      const picker = state.host.querySelector('[data-role="attach-file"]');
      if (picker) picker.click();
    } else if (action === 'remove-attachment') {
      const removed = state.attachments.splice(Number(target.dataset.index), 1)[0];
      if (removed && removed.url) URL.revokeObjectURL(removed.url);
      renderWorkspace();
    } else if (action === 'project-settings') {
      state.menuOpen = false;
      renderWorkspace();
      const provider = engine.getProvider();
      global.alert('Project: ' + state.projectName +
        '\nStorage: browser IndexedDB' +
        '\nFiles: ' + state.files.filter((f) => f.kind === 'file').length +
        '\nAI provider: ' + (provider ? provider.model + ' (' + provider.endpoint + ')' : 'not connected \u2014 tap the CDX button') +
        '\nTerminal: project commands + sandboxed JS (menu \u2192 Terminal, type help)' +
        '\nGitHub: clone public repos from Terminal. Push needs a backend/token flow.');
    } else {
      /* Mode actions: explorer/editor (ide), review/split (hybrid),
         tasks (agents). First module that claims the action wins. */
      for (const id of ['ide', 'hybrid', 'agents']) {
        const api = modeApi(id);
        if (api && api.handleAction && await api.handleAction(action, target, path)) return;
      }
    }
  }

  function bindEvents() {
    if (!state.host || state.boundHost === state.host) return;
    state.boundHost = state.host;
    state.host.addEventListener('click', (event) => {
      if (!state.host) return;
      if (!event.target.closest) return;
      const target = event.target.closest('[data-action]');
      if (!target || !state.host.contains(target)) return;
      /* A real control inside a backdrop (sheet Create button, input)
         owns its tap. The backdrop action only fires for taps on the
         backdrop itself. Without this, Create was treated as a
         backdrop tap, preventDefault killed the form submit, and the
         file was never created. */
      const control = event.target.closest('button, input, textarea, select, a, label');
      if (control && control !== target) return;
      const action = target.dataset.action;
      /* Taps inside a sheet (input, padding) are not backdrop taps. */
      if ((action === 'close-create' || action === 'close-file-menu') &&
          event.target.closest('.cdx-ws__sheet') &&
          !event.target.closest('button')) return;
      event.preventDefault();
      Promise.resolve(handleAction(action, target)).catch((error) => {
        setMessage(error.message || 'The requested action failed.');
      });
    });
    state.host.addEventListener('change', async (event) => {
      if (!event.target.matches('[data-role="attach-file"]')) return;
      const picked = Array.from(event.target.files || []);
      event.target.value = '';
      let rejected = 0;
      for (const file of picked) {
        if (file.size > 25 * 1024 * 1024) { rejected++; continue; }
        const attachment = {
          name: file.name, type: file.type, size: file.size, text: '',
          url: (file.type.startsWith('image/') || file.type.startsWith('video/'))
            ? URL.createObjectURL(file) : ''
        };
        if (engine.isTextPath(file.name) && file.size <= 200 * 1024) {
          try { attachment.text = await file.text(); } catch (error) { attachment.text = ''; }
        }
        state.attachments.push(attachment);
      }
      renderWorkspace();
      if (rejected) setMessage(rejected + ' file(s) over 25 MB were not attached.');
      else if (picked.length) setMessage(picked.length + ' attached \u00B7 text files are sent with your task.');
    });
    state.host.addEventListener('submit', async (event) => {
      if (!event.target.matches('[data-role="terminal-form"]')) return;
      event.preventDefault();
      const input = event.target.querySelector('[data-role="terminal-input"]');
      const line = input ? input.value.trim() : '';
      if (!line) return;
      state.terminalHistory.push(line);
      state.historyIndex = -1;
      state.terminalLines.push('/' + state.terminalCwd + ' \u203A ' + line);
      const session = { cwd: state.terminalCwd };
      try {
        const output = await engine.terminal(line, terminalHost(), session);
        state.terminalCwd = session.cwd;
        if (output === '\u0001CLEAR') state.terminalLines = [];
        else if (output) state.terminalLines.push(output);
      } catch (error) {
        state.terminalLines.push('Error: ' + error.message);
      }
      state.terminalLines = state.terminalLines.slice(-200);
      /* Commands may have changed files: reload, keep terminal open. */
      try {
        state.files = await service.listFiles(state.projectId);
        const filePaths = new Set(state.files.filter((f) => f.kind === 'file').map((f) => f.path));
        state.openPaths = state.openPaths.filter((path) => filePaths.has(path));
        if (state.activePath && !filePaths.has(state.activePath)) {
          state.activePath = state.openPaths[state.openPaths.length - 1] || null;
        }
      } catch (error) { /* keep current state */ }
      state.terminalFocus = true;
      renderWorkspace();
    });
    state.host.addEventListener('keydown', (event) => {
      if (!event.target.matches('[data-role="terminal-input"]')) return;
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      if (!state.terminalHistory.length) return;
      if (state.historyIndex < 0) state.historyIndex = state.terminalHistory.length;
      state.historyIndex = Math.max(0, Math.min(state.terminalHistory.length,
        state.historyIndex + (event.key === 'ArrowUp' ? -1 : 1)));
      event.target.value = state.terminalHistory[state.historyIndex] || '';
    });
    state.host.addEventListener('input', (event) => {
      if (!event.target.matches('[data-role="command"]')) return;
      state.commandDraft = event.target.value;
      const send = state.host.querySelector('.cdx-ws__send');
      if (send) send.classList.toggle('is-ready', !!event.target.value.trim());
      event.target.style.height = 'auto';
      event.target.style.height = Math.min(event.target.scrollHeight, 120) + 'px';
    });
    ['ide', 'hybrid', 'agents'].forEach((id) => {
      const api = modeApi(id);
      if (api && api.bindEvents) api.bindEvents(state.host);
    });
  }

  async function mount(host, projectId, onClose) {
    await flush();
    unmount();
    state.host = host;
    bindThemeWatcher();
    applyTheme();
    state.projectId = projectId;
    state.onClose = onClose;
    state.mode = 'ide';
    state.files = [];
    state.tasks = [];
    state.openPaths = [];
    state.activePath = null;
    state.bottomPanel = '';
    state.message = '';
    state.split = 45;
    state.loaded = false;
    state.sessionRestored = false;
    state.dirtyPaths = new Set();
    state.proposal = null;
    state.agentLog = [];
    state.agentRunning = false;
    state.terminalLines = [];
    state.terminalCwd = '';
    state.pendingLine = null;
    state.expanded = new Set();
    state.explorerOpen = !!(global.innerWidth && global.innerWidth > 760);
    state.menuOpen = false;
    state.menuSettled = false;
    state.queueSettled = false;
    state.explorerAnim = false;
    state.commandDraft = '';
    state.queueMenuOpen = false;
    state.attachments.forEach((file) => { if (file.url) URL.revokeObjectURL(file.url); });
    state.attachments = [];
    state.createKind = null;
    state.fileMenuPath = null;
    state.segFrom = null;
    state.enterMode = true;
    try {
      bindEvents();
      await refresh();
    } catch (error) {
      host.textContent = 'Unable to open project workspace: ' + error.message;
      throw error;
    }
  }

  function unmount() {
    if (state.composerObserver) state.composerObserver.disconnect();
    state.composerObserver = null;
    saveSession();
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = null;
    if (state.agentAbort) state.agentAbort.abort();
    state.host = null;
    state.projectId = null;
    state.onClose = null;
  }

  async function flush() {
    if (!state.saveTimer && !state.dirtyPaths.size) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const ide = modeApi('ide');
    if (ide) await ide.persistEditor();
  }

  global.SuperioX.codeWorkspace = { mount, unmount, flush };
})(typeof window !== 'undefined' ? window : globalThis);

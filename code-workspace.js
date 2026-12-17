/**
 * CDX CODE workspace shell. Shared by CODE / HYBRID / AGENTS.
 * Owns: state, topbar, mode pills, composer, bottom panel, action routing.
 * Mode screens: code-ide.js (CODE), code-hybrid.js, code-agents.js.
 * Load order: cdx-logo.js, code-workspace.js, code-ide.js,
 *             code-hybrid.js, code-agents.js, code-shell.js
 * Project data is persisted by code-service; providers and execution stay
 * explicitly unavailable until a trusted backend is configured.
 */
(function(global) {
  'use strict';

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeModes = global.SuperioX.codeModes || {};
  const service = global.SuperioX.codeService;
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
    commandDraft: '',
    expanded: new Set(),
    saveTimer: null,
    boundHost: null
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
    state, service, esc, fileName, icon, logoSvg, svgIcon,
    setMessage, activeFile, renderWorkspace, refresh, renderPreview,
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

  function activeFile() {
    return state.files.find((file) => file.path === state.activePath && file.kind === 'file') || null;
  }

  function renderWorkspace() {
    if (!state.host) return;
    const mode = modeApi(state.mode);
    const modes = [
      { id: 'ide', label: 'CODE', icon: 'code' },
      { id: 'hybrid', label: 'HYBRID', icon: 'layers' },
      { id: 'agents', label: 'AGENTS', icon: 'agents' }
    ];
    state.host.innerHTML = '<section class="cdx-workspace" aria-label="CDX CODE project workspace">' +
      '<header class="cdx-ws__topbar">' +
      '<button type="button" class="cdx-ws__back-button" data-action="back" aria-label="Back to projects">' + svgIcon('back') + '</button>' +
      '<div class="cdx-ws__lockup" aria-label="CDX CODE">' + logoSvg('cdx-ws__logo') +
      '<span class="cdx-ws__wordmark"><strong>CDX</strong><small>CODE</small></span></div>' +
      '<span class="cdx-ws__top-divider" aria-hidden="true"></span>' +
      '<button type="button" class="cdx-ws__project" data-action="project-settings" aria-label="Project settings">' +
      '<span class="cdx-ws__project-name">' + esc(state.projectName || 'Project') + svgIcon('chevron') + '</span>' +
      '<span class="cdx-ws__branch">' + svgIcon('branch') + 'local<i aria-hidden="true"></i><em>Saved locally</em></span></button>' +
      '<div class="cdx-ws__top-actions">' +
      '<button type="button" class="cdx-ws__round-button" data-action="toggle-search" aria-label="Search project files">' + svgIcon('search') + '</button>' +
      '<button type="button" class="cdx-ws__round-button" data-action="toggle-menu" aria-label="Workspace menu" aria-expanded="' + state.menuOpen + '">' + svgIcon('more') + '</button>' +
      '</div></header>' +
      '<nav class="cdx-ws__modebar" aria-label="Workspace mode"><div class="cdx-ws__segmented">' +
      modes.map((mode) => '<button type="button" data-action="mode" data-mode="' + mode.id + '" aria-pressed="' + (state.mode === mode.id) + '" class="' + (state.mode === mode.id ? 'is-active' : '') + '">' +
      svgIcon(mode.icon) + '<span>' + mode.label + '</span></button>').join('') +
      '</div></nav>' +
      (state.menuOpen ? '<div class="cdx-ws__menu-row" role="menu">' +
        '<button type="button" data-action="toggle-panel" data-panel="terminal">Terminal</button>' +
        '<button type="button" data-action="toggle-panel" data-panel="problems">Problems</button>' +
        '<button type="button" data-action="toggle-panel" data-panel="preview">Preview</button>' +
        '<button type="button" data-action="project-settings">Project</button>' +
        '<button type="button" data-action="back">Projects</button></div>' : '') +
      '<main class="cdx-ws__main" data-mode="' + state.mode + '">' +
      '<div class="cdx-ws__watermark" aria-hidden="true">' + logoSvg('cdx-ws__watermark-logo') + '</div>' +
      (mode ? mode.render() : '<p class="cdx-ws__empty">Missing mode file: code-' + state.mode + '.js</p>') +
      '</main>' +
      (state.bottomPanel ? renderBottomPanel() : '') +
      '<footer class="cdx-ws__command"><div class="cdx-ws__command-card">' +
      '<textarea data-role="command" rows="2" placeholder="Make something great\u2026" aria-label="AI command">' + esc(state.commandDraft || '') + '</textarea>' +
      '<div class="cdx-ws__command-controls">' +
      '<button type="button" class="cdx-ws__round-button" data-action="attach-context" aria-label="Attach context">' + svgIcon('plus') + '</button>' +
      '<select class="cdx-ws__auto" aria-label="AI model" disabled title="Configure an AI provider in the application backend"><option>AUTO</option></select>' +
      '<button type="button" class="cdx-ws__agent-pill" data-action="agent-selector">' + svgIcon('sparkle') + '<span>CDX Agent</span></button>' +
      '<span class="cdx-ws__command-spacer"></span>' +
      '<button type="button" class="cdx-ws__round-button" data-action="voice-input" aria-label="Voice input">' + svgIcon('mic') + '</button>' +
      '<button type="button" class="cdx-ws__send" data-action="send-command" aria-label="Send">' + svgIcon('send') + '</button>' +
      '</div></div>' +
      '<div class="cdx-ws__command-help" data-role="status">' + esc(state.message || 'AI provider unavailable \u00B7 Backend not configured.') + '</div></footer>' +
      '<input type="file" data-role="import-file" hidden>' +
      '</section>';
    if (mode && mode.afterRender) mode.afterRender();
    if (state.bottomPanel === 'preview') renderPreview();
  }

  function renderBottomPanel() {
    if (state.bottomPanel === 'preview') {
      const file = state.files.find((item) => item.path === 'index.html') || state.files.find((item) => /\.html?$/i.test(item.path));
      return '<section class="cdx-ws__bottom-panel"><div class="cdx-ws__panel-heading"><b>PREVIEW</b><button type="button" data-action="close-panel">×</button></div>' +
        (file ? '<iframe class="cdx-ws__preview" data-role="preview" title="Project preview" sandbox="allow-scripts"></iframe>' :
          '<p class="cdx-ws__panel-empty">Add an HTML file (for example, index.html) to preview this project.</p>') + '</section>';
    }
    if (state.bottomPanel === 'terminal') {
      return '<section class="cdx-ws__bottom-panel"><div class="cdx-ws__panel-heading"><b>TERMINAL</b><button type="button" data-action="close-panel">×</button></div>' +
        '<div class="cdx-ws__terminal"><p>Terminal execution is unavailable in this browser-only app.</p><p>Connect an isolated execution backend to run project commands safely.</p>' +
        '<code>› Commands are not executed or transmitted.</code></div></section>';
    }
    return '<section class="cdx-ws__bottom-panel"><div class="cdx-ws__panel-heading"><b>PROBLEMS</b><button type="button" data-action="close-panel">×</button></div>' +
      '<p class="cdx-ws__panel-empty">No diagnostics provider is connected. Editor content is saved locally; no test or lint command has run.</p></section>';
  }

  function renderPreview() {
    const frame = state.host.querySelector('[data-role="preview"]');
    const file = state.files.find((item) => item.path === 'index.html') || state.files.find((item) => /\.html?$/i.test(item.path));
    if (frame && file) frame.srcdoc = file.content;
  }

  async function refresh() {
    const project = await service.getProject(state.projectId);
    if (!project) throw new Error('Project not found.');
    state.projectName = project.name;
    state.files = await service.listFiles(state.projectId);
    state.tasks = await service.listTasks(state.projectId);
    renderWorkspace();
  }

  async function persistIfNeeded() {
    if (!state.saveTimer) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const ide = modeApi('ide');
    if (ide) await ide.persistEditor();
  }

  async function handleAction(action, target) {
    const path = target.dataset.path || target.closest('[data-path]')?.dataset.path;
    if (action === 'back') {
      await persistIfNeeded();
      if (state.onClose) state.onClose();
    } else if (action === 'mode') {
      await persistIfNeeded();
      state.mode = target.dataset.mode;
      renderWorkspace();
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
      if (!value) setMessage('Write a task or question first.');
      else if (state.mode === 'hybrid' || state.mode === 'agents') {
        state.commandDraft = '';
        if (input) input.value = '';
        const agents = modeApi('agents');
        if (agents) await agents.createTask(value);
        else setMessage('Missing mode file: code-agents.js');
      } else setMessage('AI is not connected. Switch to HYBRID to queue this as a task, or configure a trusted provider-backed server.');
    } else if (action === 'toggle-menu') {
      state.menuOpen = !state.menuOpen;
      renderWorkspace();
    } else if (action === 'toggle-search') {
      if (state.mode === 'agents') state.mode = 'ide';
      state.explorerOpen = true;
      renderWorkspace();
      const search = state.host.querySelector('[data-role="file-search"]');
      if (search) search.focus();
    } else if (action === 'agent-selector') {
      setMessage('CDX Agent runtime is not configured. Tasks can be queued locally in HYBRID or AGENTS.');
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
    else if (action === 'attach-context') setMessage('Context attachment requires an AI provider integration. No files have been sent.');
    else if (action === 'project-settings') {
      global.alert('Project: ' + state.projectName + '\nStorage: browser IndexedDB\nAI, agent runtime, terminal, and Git: not connected.');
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
      const target = event.target.closest('[data-action]');
      if (!target || !state.host.contains(target)) return;
      const action = target.dataset.action;
      if (action === 'close-tab' && event.target !== target) return;
      event.preventDefault();
      Promise.resolve(handleAction(action, target)).catch((error) => {
        setMessage(error.message || 'The requested action failed.');
      });
    });
    state.host.addEventListener('input', (event) => {
      if (event.target.matches('[data-role="command"]')) state.commandDraft = event.target.value;
    });
    ['ide', 'hybrid', 'agents'].forEach((id) => {
      const api = modeApi(id);
      if (api && api.bindEvents) api.bindEvents(state.host);
    });
  }

  async function mount(host, projectId, onClose) {
    unmount();
    state.host = host;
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
    state.explorerOpen = !!(global.innerWidth && global.innerWidth > 760);
    state.menuOpen = false;
    state.commandDraft = '';
    try {
      await refresh();
      bindEvents();
    } catch (error) {
      host.textContent = 'Unable to open project workspace: ' + error.message;
      throw error;
    }
  }

  function unmount() {
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = null;
    state.host = null;
    state.projectId = null;
    state.onClose = null;
  }

  async function flush() {
    if (!state.saveTimer) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const ide = modeApi('ide');
    if (ide) await ide.persistEditor();
  }

  global.SuperioX.codeWorkspace = { mount, unmount, flush };
})(typeof window !== 'undefined' ? window : globalThis);

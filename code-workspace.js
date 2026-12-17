/**
 * CDX CODE project workspace.
 * Project data is persisted by code-service; providers and execution stay
 * explicitly unavailable until a trusted backend is configured.
 */
(function(global) {
  'use strict';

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
    saveTimer: null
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

  /* CDX hexagon X mark. Vector artwork built from the supplied logo
     reference and delivered standalone as cdx-logo.svg. currentColor
     lets the same artwork render white on black or black on white. */
  function logoSvg(className) {
    return '<svg class="' + className + '" viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true">' +
      '<path d="M50 4 90 27v46L50 96 10 73V27Z" stroke-width="3.4" stroke-linejoin="miter"/>' +
      '<path d="M27 33c15 10 31 22 46 34-15-10-31-22-46-34Z" stroke-width="2.3" stroke-linejoin="miter"/>' +
      '<path d="M73 33C58 43 42 55 27 67c15-10 31-22 46-34Z" stroke-width="2.3" stroke-linejoin="miter"/></svg>';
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

  function fileBadge(path) {
    const ext = (path.split('.').pop() || '').toLowerCase();
    const label = (ext === 'tsx' || ext === 'jsx') ? '\u269B' : (ext.slice(0, 2).toUpperCase() || '\u00B7');
    return '<span class="cdx-ws__file-badge" aria-hidden="true">' + esc(label) + '</span>';
  }

  function languageLabel(path) {
    const ext = (path.split('.').pop() || '').toLowerCase();
    const names = { tsx: 'TypeScript React', jsx: 'JavaScript React', ts: 'TypeScript', js: 'JavaScript', css: 'CSS', html: 'HTML', json: 'JSON', md: 'Markdown', py: 'Python', svg: 'SVG' };
    return names[ext] || (ext ? ext.toUpperCase() : 'Plain Text');
  }

  function updateCursor(editor) {
    const target = state.host && state.host.querySelector('[data-role="cursor"]');
    if (!target || !editor) return;
    const before = editor.value.slice(0, editor.selectionStart || 0);
    const lines = before.split('\n');
    target.textContent = 'Ln ' + lines.length + ', Col ' + (lines[lines.length - 1].length + 1);
  }

  function setMessage(message) {
    state.message = message;
    const status = state.host && state.host.querySelector('[data-role="status"]');
    if (status) status.textContent = message;
  }

  function activeFile() {
    return state.files.find((file) => file.path === state.activePath && file.kind === 'file') || null;
  }

  function visibleFiles() {
    const queryEl = state.host && state.host.querySelector('[data-role="file-search"]');
    const query = queryEl ? queryEl.value.trim().toLowerCase() : '';
    return state.files.filter((file) => {
      if (query && !file.path.toLowerCase().includes(query) &&
          !(file.kind === 'file' && file.content.toLowerCase().includes(query))) return false;
      const parts = file.path.split('/');
      for (let i = 1; i < parts.length; i++) {
        const parent = parts.slice(0, i).join('/');
        if (state.expanded.has(parent) === false && !query) return false;
      }
      return true;
    }).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));
  }

  function renderExplorer() {
    const target = state.host.querySelector('[data-role="explorer-list"]');
    if (!target) return;
    const files = visibleFiles();
    target.innerHTML = files.map((file) => {
      const depth = file.path.split('/').length - 1;
      const isFolder = file.kind === 'folder';
      const glyph = isFolder ? (state.expanded.has(file.path) ? '▾' : '▸') : '·';
      return '<div class="cdx-ws__file-row' + (file.path === state.activePath ? ' is-active' : '') + '" ' +
        'style="--depth:' + depth + '" data-path="' + esc(file.path) + '" data-kind="' + esc(file.kind) + '">' +
        '<button type="button" class="cdx-ws__file-open" data-action="' + (isFolder ? 'toggle-folder' : 'open-file') + '" ' +
        'aria-label="' + (isFolder ? 'Toggle folder ' : 'Open ') + esc(file.path) + '">' +
        icon(glyph) + '<span>' + esc(fileName(file.path)) + '</span></button>' +
        '<button type="button" class="cdx-ws__file-menu" data-action="file-menu" aria-label="Actions for ' + esc(file.path) + '">···</button></div>';
    }).join('') || '<p class="cdx-ws__empty">No files yet. Create a file to begin.</p>';
  }

  function renderTabs() {
    const target = state.host.querySelector('[data-role="tabs"]');
    if (!target) return;
    target.innerHTML = state.openPaths.map((path) =>
      '<div class="cdx-ws__tab' + (path === state.activePath ? ' is-active' : '') + '">' +
      '<button type="button" data-action="open-tab" data-path="' + esc(path) + '">' + fileBadge(path) + '<span>' + esc(fileName(path)) + '</span></button>' +
      '<button type="button" class="cdx-ws__tab-close" data-action="close-tab" data-path="' + esc(path) + '" aria-label="Close ' + esc(path) + '">\u00D7</button></div>'
    ).join('');
  }

  function renderEditor() {
    const file = activeFile();
    const target = state.host.querySelector('[data-role="editor-area"]');
    if (!target) return;
    if (!file) {
      target.innerHTML = '<div class="cdx-ws__welcome">' + logoSvg('cdx-ws__welcome-logo') +
        '<h2>Build with intent.</h2>' +
        '<p>Choose a project file, create one, or connect an AI provider when your workspace backend is ready.</p>' +
        '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="new-file">Create a file</button></div>';
      return;
    }
    const lines = Math.max(1, file.content.split('\n').length);
    target.innerHTML = '<div class="cdx-ws__editor-head"><span class="cdx-ws__editor-path">' + esc(file.path) + '</span>' +
      '<span class="cdx-ws__save-state" data-role="save-state">Saved</span>' +
      '<button type="button" class="cdx-ws__icon-button" data-action="download-file" aria-label="Download ' + esc(file.path) + '">' + svgIcon('download') + '</button></div>' +
      '<div class="cdx-ws__editor-wrap"><pre class="cdx-ws__gutter" data-role="gutter" aria-hidden="true">' +
      Array.from({ length: lines }, (_, index) => index + 1).join('\n') + '</pre>' +
      '<textarea class="cdx-ws__editor" data-role="editor" aria-label="Editor for ' + esc(file.path) + '" spellcheck="false" autocapitalize="off" autocomplete="off">' +
      esc(file.content) + '</textarea></div>' +
      '<div class="cdx-ws__statusbar"><span class="cdx-ws__status-local"><i></i>Local</span>' +
      '<span data-role="cursor">Ln 1, Col 1</span><span>' + esc(languageLabel(file.path)) + '</span><span>UTF-8</span></div>';
    const editor = target.querySelector('[data-role="editor"]');
    editor.addEventListener('input', onEditorInput);
    editor.addEventListener('input', () => updateCursor(editor));
    editor.addEventListener('click', () => updateCursor(editor));
    editor.addEventListener('keyup', () => updateCursor(editor));
    editor.addEventListener('scroll', () => {
      target.querySelector('[data-role="gutter"]').scrollTop = editor.scrollTop;
    });
  }

  function renderTasks() {
    const targets = state.host.querySelectorAll('[data-role="task-list"]');
    const html = state.tasks.length ? state.tasks.map((task) =>
      '<article class="cdx-ws__task"><div class="cdx-ws__task-heading"><strong>' + esc(task.title) + '</strong>' +
      '<span class="cdx-ws__pill">' + esc(task.status) + '</span></div><p>' + esc(task.instruction) + '</p>' +
      '<div class="cdx-ws__task-note">Not executed \u00B7 Agent runtime is not configured.</div>' +
      '<button type="button" class="cdx-ws__text-button" data-action="delete-task" data-task-id="' + esc(task.id) + '">Remove queued task</button></article>'
    ).join('') : '<p class="cdx-ws__empty">No tasks yet. Describe a task in the composer below to queue it.</p>';
    targets.forEach((target) => { target.innerHTML = html; });
  }

  function renderWorkspace() {
    if (!state.host) return;
    const file = activeFile();
    const modes = [
      { id: 'ide', label: 'CODE', icon: 'code' },
      { id: 'hybrid', label: 'HYBRID', icon: 'layers' },
      { id: 'agents', label: 'AGENTS', icon: 'agents' }
    ];
    state.host.innerHTML = '<section class="cdx-workspace" aria-label="CDX CODE project workspace">' +
      '<header class="cdx-ws__topbar">' +
      '<button type="button" class="cdx-ws__lockup" data-action="back" aria-label="Back to projects">' + logoSvg('cdx-ws__logo') +
      '<span class="cdx-ws__wordmark"><strong>CDX</strong><small>CODE</small></span></button>' +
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
      (state.mode === 'agents' ? renderAgentWorkspace() : renderIdeWorkspace()) +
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
    renderExplorer();
    renderTabs();
    renderEditor();
    renderTasks();
    const editor = state.host.querySelector('[data-role="editor"]');
    if (editor) editor.addEventListener('keydown', onEditorKeydown);
    if (state.bottomPanel === 'preview') renderPreview();
    if (file && editor && state.mode === 'ide') editor.focus({ preventScroll: true });
  }

  function renderIdeWorkspace() {
    const changes = state.openPaths.length ? state.openPaths.map((path) =>
      '<button type="button" class="cdx-ws__change-row' + (path === state.activePath ? ' is-active' : '') + '" data-action="open-tab" data-path="' + esc(path) + '">' +
      '<span class="cdx-ws__change-badge">M</span><span class="cdx-ws__change-name">' + esc(fileName(path)) + '</span>' +
      '<span class="cdx-ws__change-path">' + esc(path) + '</span></button>').join('')
      : '<p class="cdx-ws__empty">No open files. Open a file to see it here.</p>';
    return '<div class="cdx-ws__ide-layout' + (state.explorerOpen ? ' is-explorer-open' : '') + '">' +
      (state.explorerOpen ? '<button type="button" class="cdx-ws__explorer-backdrop" data-action="toggle-explorer" aria-label="Close explorer"></button>' : '') +
      '<aside class="cdx-ws__explorer">' +
      '<div class="cdx-ws__explorer-head"><span>EXPLORER</span><button type="button" data-action="new-file" title="New file">\uFF0B</button>' +
      '<button type="button" data-action="new-folder" title="New folder">\u25B1</button><button type="button" data-action="import-file" title="Import a file">\u21E7</button></div>' +
      '<input class="cdx-ws__search" data-role="file-search" type="search" placeholder="Search files and content" aria-label="Search project files">' +
      '<div class="cdx-ws__file-list" data-role="explorer-list"></div>' +
      '<div class="cdx-ws__source-note">Source control \u00B7 Not connected</div></aside>' +
      '<section class="cdx-ws__work-area">' +
      '<div class="cdx-ws__filebar">' +
      '<button type="button" class="cdx-ws__explorer-toggle" data-action="toggle-explorer" aria-expanded="' + state.explorerOpen + '">' +
      svgIcon('folder') + '<span>Explorer</span>' + svgIcon('chevron') + '</button>' +
      '<div class="cdx-ws__tabs" data-role="tabs"></div>' +
      '<button type="button" class="cdx-ws__round-button cdx-ws__filebar-add" data-action="new-file" aria-label="New file">' + svgIcon('plus') + '</button></div>' +
      '<div class="cdx-ws__split-wrap">' +
      (state.mode === 'hybrid' ? '<div class="cdx-ws__split-top" style="flex-basis:' + state.split + '%">' : '') +
      '<div class="cdx-ws__editor-area" data-role="editor-area"></div>' +
      (state.mode === 'hybrid' ? '</div><div class="cdx-ws__splitter" role="separator" aria-label="Resize editor and agent workspace" aria-orientation="horizontal" tabindex="0"><i></i></div>' +
      '<section class="cdx-ws__agent-pane" style="flex-basis:' + (100 - state.split) + '%">' +
      '<div class="cdx-ws__pane-title"><span class="cdx-ws__pane-title-main">' + svgIcon('sparkle') + 'Agent Workspace</span>' +
      '<span class="cdx-ws__pane-status"><i></i>' + state.tasks.length + ' queued \u00B7 Runtime offline</span></div>' +
      '<div class="cdx-ws__task-list" data-role="task-list"></div>' +
      '<div class="cdx-ws__changes"><div class="cdx-ws__changes-head"><span>Changes</span><span>' + state.openPaths.length + ' open</span></div>' + changes + '</div>' +
      '<div class="cdx-ws__review-row">' +
      '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="review-changes">\u2713 Review</button>' +
      '<button type="button" class="cdx-ws__button" data-action="review-changes">\u2713 Approve</button></div>' +
      '</section>' : '') +
      '</div></section></div>';
  }

  function renderAgentWorkspace() {
    const roles = [
      { icon: 'nodes', name: 'Orchestrator Agent', desc: 'Coordinates the development team', context: 'Waiting for agent runtime' },
      { icon: 'code', name: 'Frontend Agent', desc: 'Interface and user experience', context: 'No task assigned' },
      { icon: 'server', name: 'Backend Agent', desc: 'APIs, data and infrastructure', context: 'No task assigned' },
      { icon: 'shield', name: 'Security Agent', desc: 'Authentication and security review', context: 'No task assigned' },
      { icon: 'check', name: 'QA Agent', desc: 'Testing and quality assurance', context: 'No task assigned' }
    ];
    return '<section class="cdx-ws__agents"><header><div><p class="cdx-ws__eyebrow">PROJECT DEVELOPMENT TEAM</p><h1>Autonomous development</h1>' +
      '<p class="cdx-ws__agents-sub"><i></i>Runtime not configured \u00B7 ' + state.tasks.length + ' tasks queued</p></div>' +
      '<span class="cdx-ws__runtime-status">' + svgIcon('sparkle') + 'Offline</span></header>' +
      '<div class="cdx-ws__agent-cards">' + roles.map((role) =>
        '<article class="cdx-ws__agent-card"><div class="cdx-ws__agent-card-top">' +
        '<span class="cdx-ws__agent-icon">' + svgIcon(role.icon) + '</span>' +
        '<span class="cdx-ws__agent-copy"><strong>' + role.name + '</strong><small>' + role.desc + '</small></span>' +
        '<span class="cdx-ws__pill">Queued</span></div>' +
        '<div class="cdx-ws__progress" aria-hidden="true"><i></i></div>' +
        '<div class="cdx-ws__agent-context">' + esc(role.context) + '</div></article>').join('') + '</div>' +
      '<form class="cdx-ws__task-form" data-role="task-form"><h2>Queue a task</h2>' +
      '<label>Task title<input name="title" maxlength="120" required placeholder="e.g. Add account settings"></label>' +
      '<label>Instructions<textarea name="instruction" rows="4" maxlength="4000" required placeholder="Describe the outcome, constraints, and acceptance criteria."></textarea></label>' +
      '<button class="cdx-ws__button cdx-ws__button--primary" type="submit">Add to task queue</button>' +
      '<p>Queued tasks are saved in this project. They are not sent to an AI or agent. Execution, change proposals, approval, and parallel agents require a backend runtime.</p></form>' +
      '<div class="cdx-ws__tasks-heading"><h2>Recent activity</h2><span>' + state.tasks.length + ' tasks</span></div>' +
      '<div class="cdx-ws__task-list" data-role="task-list"></div></section>';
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

  async function persistEditor() {
    const editor = state.host && state.host.querySelector('[data-role="editor"]');
    const file = activeFile();
    if (!editor || !file) return;
    const content = editor.value;
    const stateLabel = state.host.querySelector('[data-role="save-state"]');
    if (stateLabel) stateLabel.textContent = 'Saving…';
    try {
      const saved = await service.saveFile(state.projectId, file.path, content);
      file.content = saved.content;
      file.updatedAt = saved.updatedAt;
      if (stateLabel) stateLabel.textContent = 'Saved';
      if (state.bottomPanel === 'preview') renderPreview();
    } catch (error) {
      if (stateLabel) stateLabel.textContent = 'Save failed';
      setMessage(error.message || 'Unable to save file.');
    }
  }

  function onEditorInput(event) {
    const file = activeFile();
    if (!file) return;
    file.content = event.target.value;
    const gutter = state.host.querySelector('[data-role="gutter"]');
    if (gutter) gutter.textContent = Array.from({ length: Math.max(1, file.content.split('\n').length) }, (_, index) => index + 1).join('\n');
    const saveState = state.host.querySelector('[data-role="save-state"]');
    if (saveState) saveState.textContent = 'Unsaved';
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => { void persistEditor(); }, 350);
  }

  function onEditorKeydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (state.saveTimer) clearTimeout(state.saveTimer);
      void persistEditor();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      const search = state.host.querySelector('[data-role="file-search"]');
      if (search) search.focus();
    }
  }

  function promptPath(title, initial) {
    const value = global.prompt(title, initial || '');
    return value == null ? '' : value.trim();
  }

  async function openFile(path) {
    const file = state.files.find((item) => item.path === path && item.kind === 'file');
    if (!file) return;
    if (state.saveTimer) {
      clearTimeout(state.saveTimer);
      await persistEditor();
    }
    if (!state.openPaths.includes(path)) state.openPaths.push(path);
    state.activePath = path;
    renderWorkspace();
  }

  async function createFile(kind) {
    const path = promptPath(kind === 'folder' ? 'Folder path' : 'File path', kind === 'folder' ? 'src' : 'README.md');
    if (!path) return;
    await service.createFile(state.projectId, path, kind);
    const parents = path.split('/');
    parents.pop();
    for (let i = 1; i <= parents.length; i++) state.expanded.add(parents.slice(0, i).join('/'));
    if (kind === 'file') {
      state.openPaths.push(path);
      state.activePath = path;
    }
    await refresh();
    if (kind === 'file') {
      const editor = state.host.querySelector('[data-role="editor"]');
      if (editor) editor.focus();
    }
  }

  async function importFile() {
    const input = state.host.querySelector('[data-role="import-file"]');
    input.value = '';
    input.accept = '.txt,.md,.js,.ts,.json,.css,.html,.py,.yml,.yaml,.toml,.svg';
    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      if (file.size > 1024 * 1024) throw new Error('Files are limited to 1 MB.');
      const content = await file.text();
      const existing = state.files.find((item) => item.path === file.name);
      if (existing) await service.saveFile(state.projectId, file.name, content);
      else await service.createFile(state.projectId, file.name, 'file').then(() => service.saveFile(state.projectId, file.name, content));
      state.openPaths.push(file.name);
      state.activePath = file.name;
      await refresh();
    };
    input.click();
  }

  function downloadActiveFile() {
    const file = activeFile();
    if (!file) return;
    const url = URL.createObjectURL(new Blob([file.content], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName(file.path);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function createTask(instruction, title) {
    const task = await service.createTask(state.projectId, title || instruction.trim().slice(0, 80), instruction);
    state.tasks.unshift(task);
    renderTasks();
    if (state.mode === 'agents') renderWorkspace();
    setMessage('Task saved to the local project queue. It has not been run.');
  }

  async function handleAction(action, target) {
    const path = target.dataset.path || target.closest('[data-path]')?.dataset.path;
    if (action === 'back') {
      if (state.saveTimer) {
        clearTimeout(state.saveTimer);
        await persistEditor();
      }
      if (state.onClose) state.onClose();
    } else if (action === 'mode') {
      if (state.saveTimer) { clearTimeout(state.saveTimer); await persistEditor(); }
      state.mode = target.dataset.mode;
      renderWorkspace();
    } else if (action === 'new-file') await createFile('file');
    else if (action === 'new-folder') await createFile('folder');
    else if (action === 'import-file') await importFile();
    else if (action === 'open-file') await openFile(path);
    else if (action === 'toggle-folder') {
      if (state.expanded.has(path)) state.expanded.delete(path);
      else state.expanded.add(path);
      renderExplorer();
    } else if (action === 'open-tab') await openFile(path);
    else if (action === 'close-tab') {
      if (path === state.activePath && state.saveTimer) {
        clearTimeout(state.saveTimer);
        await persistEditor();
      }
      state.openPaths = state.openPaths.filter((item) => item !== path);
      if (state.activePath === path) state.activePath = state.openPaths[state.openPaths.length - 1] || null;
      renderWorkspace();
    } else if (action === 'file-menu') {
      const file = state.files.find((item) => item.path === path);
      const choice = global.prompt('Choose an action: rename, duplicate, or delete.', 'rename');
      if (!choice) return;
      if (choice.trim().toLowerCase() === 'rename') {
        const nextName = promptPath('Rename or move to a new project path', path);
        if (!nextName || nextName === path) return;
        await service.renameFile(state.projectId, path, nextName);
        state.openPaths = state.openPaths.map((item) => item === path || item.startsWith(path + '/') ? nextName + item.slice(path.length) : item);
        if (state.activePath === path) state.activePath = nextName;
        await refresh();
      } else if (choice.trim().toLowerCase() === 'duplicate') {
        const defaultName = file.kind === 'folder' ? path + '-copy' : path.replace(/(\.[^./]+)?$/, '-copy$1');
        const nextName = promptPath('Copy to project path', defaultName);
        if (!nextName) return;
        await service.duplicateFile(state.projectId, path, nextName);
        await refresh();
      } else if (choice.trim().toLowerCase() === 'delete' &&
          global.confirm('Delete ' + path + (file && file.kind === 'folder' ? ' and its contents' : '') + '?')) {
        await service.deleteFile(state.projectId, path);
        state.openPaths = state.openPaths.filter((item) => item !== path && !item.startsWith(path + '/'));
        if (state.activePath === path || state.activePath.startsWith(path + '/')) state.activePath = null;
        await refresh();
      }
    } else if (action === 'toggle-panel') {
      state.bottomPanel = state.bottomPanel === target.dataset.panel ? '' : target.dataset.panel;
      state.menuOpen = false;
      renderWorkspace();
    } else if (action === 'close-panel') {
      state.bottomPanel = '';
      renderWorkspace();
    } else if (action === 'download-file') downloadActiveFile();
    else if (action === 'send-command') {
      const input = state.host.querySelector('[data-role="command"]');
      const value = input ? input.value.trim() : '';
      if (!value) setMessage('Write a task or question first.');
      else if (state.mode === 'hybrid' || state.mode === 'agents') {
        state.commandDraft = '';
        if (input) input.value = '';
        await createTask(value);
      } else setMessage('AI is not connected. Switch to HYBRID to queue this as a task, or configure a trusted provider-backed server.');
    } else if (action === 'toggle-explorer') {
      state.explorerOpen = !state.explorerOpen;
      renderWorkspace();
    } else if (action === 'toggle-menu') {
      state.menuOpen = !state.menuOpen;
      renderWorkspace();
    } else if (action === 'toggle-search') {
      if (state.mode === 'agents') state.mode = 'ide';
      state.explorerOpen = true;
      renderWorkspace();
      const search = state.host.querySelector('[data-role="file-search"]');
      if (search) search.focus();
    } else if (action === 'review-changes') {
      setMessage('Change proposals and approval require an agent runtime. Nothing has been reviewed or approved.');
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
    } else if (action === 'create-task') {
      const input = state.host.querySelector('[data-role="task-instruction"]');
      if (!input || !input.value.trim()) { setMessage('Enter task instructions first.'); return; }
      const instruction = input.value.trim();
      await createTask(instruction);
      input.value = '';
    } else if (action === 'delete-task') {
      await service.deleteTask(state.projectId, target.dataset.taskId);
      state.tasks = state.tasks.filter((task) => task.id !== target.dataset.taskId);
      renderTasks();
    } else if (action === 'resize-split') {
      state.split = Math.max(25, Math.min(82, state.split));
      renderWorkspace();
    }
  }

  function bindEvents() {
    state.host.addEventListener('click', (event) => {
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
      if (event.target.matches('[data-role="file-search"]')) renderExplorer();
      if (event.target.matches('[data-role="command"]')) state.commandDraft = event.target.value;
    });
    state.host.addEventListener('submit', (event) => {
      if (!event.target.matches('[data-role="task-form"]')) return;
      event.preventDefault();
      const form = event.target;
      const data = new FormData(form);
      createTask(String(data.get('instruction') || ''), String(data.get('title') || ''))
        .then(() => form.reset())
        .catch((error) => setMessage(error.message));
    });
    state.host.addEventListener('keydown', (event) => {
      const splitter = event.target.closest('.cdx-ws__splitter');
      if (!splitter || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      state.split = Math.max(25, Math.min(82, state.split + (event.key === 'ArrowUp' ? -5 : 5)));
      const top = state.host.querySelector('.cdx-ws__split-top');
      const bottom = state.host.querySelector('.cdx-ws__agent-pane');
      if (top) top.style.flexBasis = state.split + '%';
      if (bottom) bottom.style.flexBasis = (100 - state.split) + '%';
    });
    state.host.addEventListener('pointerdown', (event) => {
      const splitter = event.target.closest('.cdx-ws__splitter');
      if (!splitter) return;
      const area = state.host.querySelector('.cdx-ws__split-wrap');
      const bounds = area.getBoundingClientRect();
      const move = (moveEvent) => {
        const ratio = ((moveEvent.clientY - bounds.top) / bounds.height) * 100;
        state.split = Math.max(25, Math.min(82, ratio));
        const top = state.host.querySelector('.cdx-ws__split-top');
        const bottom = state.host.querySelector('.cdx-ws__agent-pane');
        if (top) top.style.flexBasis = state.split + '%';
        if (bottom) bottom.style.flexBasis = (100 - state.split) + '%';
      };
      const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop, { once: true });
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
    await persistEditor();
  }

  global.SuperioX.codeWorkspace = { mount, unmount, flush };
})(typeof window !== 'undefined' ? window : globalThis);

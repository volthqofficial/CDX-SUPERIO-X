/**
 * CDX CODE project workspace.
 * Project data is persisted by code-service; providers and execution stay
 * explicitly unavailable until a trusted backend is configured.
 */
(function(global) {
  'use strict';

  const service = global.SuperioX.codeService;
  const agentRoles = [
    { id: 'orchestrator', name: 'Project Orchestrator', detail: 'Task planning and coordination', mark: '◇' },
    { id: 'frontend', name: 'Frontend Agent', detail: 'Interface and client-side code', mark: '⌘' },
    { id: 'backend', name: 'Backend Agent', detail: 'APIs, data, and services', mark: '▤' },
    { id: 'security', name: 'Security Agent', detail: 'Security review and hardening', mark: '⬡' },
    { id: 'qa', name: 'QA Agent', detail: 'Tests and quality checks', mark: '✓' }
  ];
  const state = {
    host: null,
    projectId: null,
    onClose: null,
    mode: 'ide',
    files: [],
    tasks: [],
    activity: [],
    activePath: null,
    openPaths: [],
    bottomPanel: '',
    message: '',
    split: 68,
    explorerCollapsed: false,
    agentCollapsed: false,
    assignedAgent: '',
    commandDraft: '',
    changeFileSelection: '',
    changePathDraft: '',
    changeContentDraft: '',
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

  function modeIcon(mode) {
    if (mode === 'ide') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 6-6 6 6 6M16 6l6 6-6 6M14 4l-4 16"/></svg>';
    if (mode === 'hybrid') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.2a3 3 0 0 1 0 5.6M18 14a5 5 0 0 1 3 5v1"/></svg>';
  }

  function icon(label) {
    return '<span class="cdx-ws__icon" aria-hidden="true">' + label + '</span>';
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
      '<button type="button" data-action="open-tab" data-path="' + esc(path) + '">' + esc(fileName(path)) + '</button>' +
      '<button type="button" data-action="close-tab" data-path="' + esc(path) + '" aria-label="Close ' + esc(path) + '">×</button></div>'
    ).join('');
  }

  function renderEditor() {
    const file = activeFile();
    const target = state.host.querySelector('[data-role="editor-area"]');
    if (!target) return;
    if (!file) {
      target.innerHTML = '<div class="cdx-ws__welcome"><div class="cdx-ws__mark">CDX</div><h2>Build with intent.</h2>' +
        '<p>Choose a project file, create one, or connect an AI provider when your workspace backend is ready.</p>' +
        '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="new-file">Create a file</button></div>';
      return;
    }
    const lines = Math.max(1, file.content.split('\n').length);
    target.innerHTML = '<div class="cdx-ws__editor-head"><span>' + esc(file.path) + '</span><span class="cdx-ws__save-state" data-role="save-state">Saved</span>' +
      '<button type="button" class="cdx-ws__icon-button" data-action="download-file">Download</button></div>' +
      '<div class="cdx-ws__editor-wrap"><pre class="cdx-ws__gutter" data-role="gutter" aria-hidden="true">' +
      Array.from({ length: lines }, (_, index) => index + 1).join('\n') + '</pre>' +
      '<textarea class="cdx-ws__editor" data-role="editor" aria-label="Editor for ' + esc(file.path) + '" spellcheck="false" autocapitalize="off" autocomplete="off">' +
      esc(file.content) + '</textarea></div>';
    const editor = target.querySelector('[data-role="editor"]');
    editor.addEventListener('input', onEditorInput);
    editor.addEventListener('keydown', onEditorKeydown);
    editor.addEventListener('scroll', () => {
      target.querySelector('[data-role="gutter"]').scrollTop = editor.scrollTop;
    });
    const updatePosition = () => {
      const before = editor.value.slice(0, editor.selectionStart);
      const row = before.split('\n').length;
      const column = before.length - before.lastIndexOf('\n');
      const position = state.host.querySelector('[data-role="cursor-position"]');
      if (position) position.textContent = 'Ln ' + row + ', Col ' + column;
    };
    editor.addEventListener('keyup', updatePosition);
    editor.addEventListener('click', updatePosition);
    const extension = file.path.split('.').pop().toLowerCase();
    const languages = { tsx: 'TypeScript React', ts: 'TypeScript', jsx: 'JavaScript React', js: 'JavaScript', html: 'HTML', css: 'CSS', json: 'JSON', py: 'Python', md: 'Markdown' };
    const language = state.host.querySelector('[data-role="language-label"]');
    if (language) language.textContent = languages[extension] || 'Plain Text';
    editor.focus({ preventScroll: true });
  }

  function renderTasks() {
    const targets = state.host.querySelectorAll('[data-role="task-list"]');
    const html = state.tasks.length ? state.tasks.map((task) =>
      '<article class="cdx-ws__task"><div class="cdx-ws__task-heading"><strong>' + esc(task.title) + '</strong>' +
      '<span class="cdx-ws__pill">' + esc(task.status) + '</span></div><p>' + esc(task.instruction) + '</p>' +
      (task.assignedAgent ? '<div class="cdx-ws__task-note">Assigned role · ' + esc(agentRoles.find((role) => role.id === task.assignedAgent)?.name || task.assignedAgent) + '</div>' : '') +
      '<div class="cdx-ws__task-note">Not executed · Agent runtime is not configured.</div>' +
      '<button type="button" class="cdx-ws__text-button" data-action="delete-task" data-task-id="' + esc(task.id) + '">Remove queued task</button></article>'
    ).join('') : '<p class="cdx-ws__empty">No tasks yet. Add a task to keep work organized.</p>';
    targets.forEach((target) => { target.innerHTML = html; });
  }

  function renderActivity() {
    const targets = state.host.querySelectorAll('[data-role="activity-list"]');
    const html = state.activity.length ? state.activity.slice(0, 6).map((item) =>
      '<div class="cdx-ws__activity-row"><span class="cdx-ws__activity-dot"></span><span class="cdx-ws__activity-copy"><strong>' +
      esc(item.action) + '</strong><small>' + esc(item.target) + '</small></span><time>' +
      esc(new Date(item.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) + '</time>' +
      (state.files.some((file) => file.path === item.target && file.kind === 'file')
        ? '<button type="button" class="cdx-ws__activity-open" data-action="open-activity-file" data-path="' + esc(item.target) + '" aria-label="Review ' + esc(item.target) + '">›</button>'
        : '') + '</div>'
    ).join('') : '<p class="cdx-ws__empty">No project activity yet.</p>';
    targets.forEach((target) => { target.innerHTML = html; });
  }

  function renderChangeOptions() {
    const select = state.host.querySelector('[data-role="change-file"]');
    if (!select) return;
    const selected = state.changeFileSelection || select.value;
    select.innerHTML = '<option value="">Create a new file…</option>' + state.files
      .filter((file) => file.kind === 'file')
      .map((file) => '<option value="' + esc(file.path) + '">' + esc(file.path) + '</option>').join('');
    if (state.files.some((file) => file.path === selected && file.kind === 'file')) select.value = selected;
  }

  function renderAgentChangeEditor() {
    const editor = state.host.querySelector('[data-role="agent-change-content"]');
    const select = state.host.querySelector('[data-role="change-file"]');
    const path = state.host.querySelector('[data-role="change-path"]');
    if (!editor || !select || !path) return;
    renderChangeOptions();
    const selected = state.files.find((file) => file.path === select.value && file.kind === 'file');
    path.value = selected ? selected.path : state.changePathDraft;
    editor.value = selected ? selected.content : state.changeContentDraft;
  }

  function renderAgentActivity() {
    const targets = state.host.querySelectorAll('[data-role="agent-activity"]');
    const tasks = state.tasks.slice(0, 4);
    const html = tasks.length ? tasks.map((task, index) =>
      '<div class="cdx-ws__timeline-row"><span class="cdx-ws__timeline-icon' + (index === 0 ? ' is-current' : '') + '">' +
      (index === 0 ? '◌' : '○') + '</span><span><strong>' + esc(task.title) + '</strong><small>' +
      esc((task.assignedAgent ? (agentRoles.find((role) => role.id === task.assignedAgent)?.name || task.assignedAgent) + ' · ' : '') +
        (task.status === 'queued' ? 'Saved · Agent not started' : task.status)) + '</small></span><time>Queued</time></div>'
    ).join('') : '<p class="cdx-ws__empty">Add a task to keep work visible here. No agent is running.</p>';
    targets.forEach((target) => { target.innerHTML = html; });
  }

  function renderAgentDirectory() {
    const target = state.host.querySelector('[data-role="agent-directory"]');
    if (!target) return;
    target.innerHTML = agentRoles.map((role) =>
      '<button type="button" class="cdx-ws__agent-card" data-action="select-agent" data-agent="' + role.id + '">' +
      '<span class="cdx-ws__agent-avatar">' + role.mark + '</span><span class="cdx-ws__agent-card-copy"><strong>' + role.name + '</strong>' +
      '<small>' + role.detail + '</small><small class="cdx-ws__agent-unavailable">Role template · runtime not connected</small></span>' +
      '<span class="cdx-ws__agent-status-badge">Not connected</span><span class="cdx-ws__agent-chevron">›</span></button>'
    ).join('');
  }

  function agentFileChangeForm() {
    return '<section class="cdx-ws__change-editor"><div class="cdx-ws__section-heading"><span>File changes</span><span class="cdx-ws__manual-tag">MANUAL DRAFT</span></div>' +
      '<p class="cdx-ws__change-note">Create or edit a project file here. This change is written by you, not generated by an agent.</p>' +
      '<div class="cdx-ws__change-fields"><select data-role="change-file" aria-label="Choose a file to edit"><option value="">Create a new file…</option></select>' +
      '<input data-role="change-path" aria-label="Project file path" placeholder="src/new-file.ts"></div>' +
      '<textarea data-role="agent-change-content" rows="4" spellcheck="false" placeholder="Write the file content to apply…"></textarea>' +
      '<div class="cdx-ws__change-actions"><span data-role="change-status">No agent-generated changes</span>' +
      '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="apply-file-change">Apply file change</button></div></section>';
  }

  function taskQueueForm(compact) {
    return '<form class="cdx-ws__queue-form' + (compact ? ' is-compact' : '') + '" data-role="task-form">' +
      (compact ? '' : '<label>Task title<input name="title" maxlength="120" required placeholder="e.g. Improve project navigation"></label>') +
      (compact ? '<input type="hidden" name="agent" value="' + esc(state.assignedAgent || '') + '">' :
        '<label>Assign role<select name="agent"><option value="">Unassigned</option>' +
        agentRoles.map((role) => '<option value="' + role.id + '"' + (state.assignedAgent === role.id ? ' selected' : '') + '>' + role.name + '</option>').join('') +
        '</select></label>') +
      '<textarea name="instruction" data-role="task-instruction" rows="' + (compact ? '2' : '4') + '" maxlength="4000" required placeholder="Describe the outcome and acceptance criteria…"></textarea>' +
      (compact ? '<input name="title" data-role="task-title" maxlength="120" aria-label="Task title" placeholder="Task title (optional)">' : '') +
      '<button class="cdx-ws__button cdx-ws__button--primary" type="submit">' + (compact ? 'Queue task' : 'Add to task queue') + '</button></form>';
  }

  function renderWorkspace() {
    if (!state.host) return;
    state.host.innerHTML = '<section class="cdx-workspace" aria-label="CDX CODE project workspace">' +
      '<header class="cdx-ws__topbar"><button type="button" class="cdx-ws__brand-lockup" data-action="back" aria-label="CDX CODE projects">' +
      '<img src="assets/cdx-mark-white.svg" alt=""><span><b>CDX</b><small>CODE</small></span></button><span class="cdx-ws__brand-divider"></span>' +
      '<div class="cdx-ws__project"><span class="cdx-ws__project-name">' + esc(state.projectName) + '</span><button type="button" class="cdx-ws__project-menu" data-action="project-settings" aria-label="Project settings">⌄</button>' +
      '<span class="cdx-ws__branch">⌘ local</span></div>' +
      '<div class="cdx-ws__top-actions"><span class="cdx-ws__connection">Local</span><button type="button" class="cdx-ws__round-action" data-action="toggle-search" aria-label="Search project">⌕</button>' +
      '<button type="button" class="cdx-ws__round-action" data-action="project-settings" aria-label="More project actions">···</button></div></header>' +
      '<nav class="cdx-ws__modebar" aria-label="Workspace mode">' +
      ['ide', 'hybrid', 'agents'].map((mode) => '<button type="button" data-action="mode" data-mode="' + mode + '" aria-pressed="' + (state.mode === mode) + '" class="' + (state.mode === mode ? 'is-active' : '') + '">' +
      modeIcon(mode) + '<span>' + (mode === 'ide' ? 'CODE' : mode.toUpperCase()) + '</span></button>').join('') +
      '</nav>' +
      '<main class="cdx-ws__main" data-mode="' + state.mode + '">' +
      (state.mode === 'agents' ? renderAgentWorkspace() : renderIdeWorkspace()) +
      '</main>' +
      (state.bottomPanel ? renderBottomPanel() : '') +
      '<footer class="cdx-ws__command"><label class="cdx-ws__command-context">UNIVERSAL <span>· ' + state.mode.toUpperCase() + '</span></label>' +
      '<div class="cdx-ws__command-row"><button type="button" class="cdx-ws__icon-button" data-action="attach-context" title="Attach context">+</button>' +
      '<textarea data-role="command" rows="1" placeholder="Make something great…" aria-label="AI command">' + esc(state.commandDraft) + '</textarea>' +
      '<select aria-label="AI model" disabled title="Configure an AI provider in the application backend"><option>AUTO</option></select>' +
      '<button type="button" class="cdx-ws__send" data-action="send-command" aria-label="Send to AI" title="AI provider unavailable">↑</button></div>' +
      '<div class="cdx-ws__command-help" data-role="status">' + esc(state.message || 'AI provider unavailable · Configure a trusted backend to enable project-aware AI.') + '</div></footer>' +
      '<input type="file" data-role="import-file" hidden>' +
      '</section>';
    renderExplorer();
    renderTabs();
    renderEditor();
    renderTasks();
    renderActivity();
    renderAgentActivity();
    renderAgentDirectory();
    renderAgentChangeEditor();
    if (state.bottomPanel === 'preview') renderPreview();
  }

  function renderIdeWorkspace() {
    return '<div class="cdx-ws__ide-layout' + (state.explorerCollapsed ? ' is-explorer-collapsed' : '') + '"><aside class="cdx-ws__explorer">' +
      '<div class="cdx-ws__explorer-head"><span>EXPLORER</span><button type="button" data-action="new-file" title="New file">＋</button>' +
      '<button type="button" data-action="new-folder" title="New folder">▱</button><button type="button" data-action="import-file" title="Import a file">⇧</button></div>' +
      '<input class="cdx-ws__search" data-role="file-search" type="search" placeholder="Search files and content" aria-label="Search project files">' +
      '<div class="cdx-ws__file-list" data-role="explorer-list"></div>' +
      '<div class="cdx-ws__source-note">Source control · Not connected</div></aside>' +
      '<section class="cdx-ws__work-area">' +
      (state.mode === 'hybrid' ? '<div class="cdx-ws__split-top" style="flex-basis:' + state.split + '%">' : '') +
      '<div class="cdx-ws__filebar"><button type="button" class="cdx-ws__explorer-toggle" data-action="toggle-explorer">▱ <span>Explorer</span>⌄</button>' +
      '<div class="cdx-ws__tabs" data-role="tabs"></div><button type="button" class="cdx-ws__tab-add" data-action="new-file" aria-label="New file">＋</button></div>' +
      '<div class="cdx-ws__editor-tools"><span data-role="editor-title">' + esc(state.activePath || 'No file selected') + '</span>' +
      '<div><button type="button" data-action="toggle-search" aria-label="Search in project">⌕</button><button type="button" data-action="toggle-panel" data-panel="preview" aria-label="Open preview">◫</button>' +
      '<button type="button" data-action="toggle-panel" data-panel="problems" aria-label="Open problems">⌁</button></div></div>' +
      '<div class="cdx-ws__editor-area" data-role="editor-area"></div>' +
      '<div class="cdx-ws__editor-status"><span>△ 0&nbsp;&nbsp; × 0</span><span><b data-role="cursor-position">Ln 1, Col 1</b><span data-role="language-label">Plain Text</span> UTF-8&nbsp;&nbsp; LF</span></div>' +
      (state.mode === 'hybrid' ? '</div><div class="cdx-ws__splitter" role="separator" aria-label="Resize editor and agent workspace" aria-orientation="horizontal" tabindex="0"></div>' +
      '<section class="cdx-ws__agent-pane" style="flex-basis:' + (100 - state.split) + '%">' +
      '<div class="cdx-ws__agent-header"><div class="cdx-ws__agent-title"><span class="cdx-ws__sparkle">✦</span><strong>Agent Workspace</strong></div>' +
      '<div class="cdx-ws__agent-head-actions"><span class="cdx-ws__runtime-pill"><i></i> Runtime unavailable</span><button type="button" data-action="toggle-agent-pane" aria-label="Collapse agent workspace">⌃</button></div></div>' +
      '<div class="cdx-ws__agent-body"><div class="cdx-ws__runtime-banner"><span>Agent execution is not configured.</span><small>Queued tasks are saved locally and have not been run.</small></div>' +
      taskQueueForm(true) +
      '<div class="cdx-ws__agent-columns"><section class="cdx-ws__agent-section"><div class="cdx-ws__section-heading"><span>Task activity</span><span>' + state.tasks.length + ' queued</span></div><div class="cdx-ws__agent-activity" data-role="agent-activity"></div>' +
      '<div class="cdx-ws__section-heading cdx-ws__changes-heading"><span>Changes</span><span>Local file activity</span></div><div class="cdx-ws__activity-list" data-role="activity-list"></div></section>' +
      agentFileChangeForm() + '</div><div class="cdx-ws__task-list" data-role="task-list"></div>' +
      '<div class="cdx-ws__review-actions"><button type="button" class="cdx-ws__button" data-action="review-changes">Review</button>' +
      '<button type="button" class="cdx-ws__button" disabled title="There are no agent-generated proposals to approve">Approve</button>' +
      '<span>Manual changes are saved directly · Agent proposals unavailable</span></div></div></section>' : '') +
      '</section></div>';
  }

  function renderAgentWorkspace() {
    return '<section class="cdx-ws__agents"><header><div><p class="cdx-ws__eyebrow">PROJECT DEVELOPMENT TEAM</p><h1>Autonomous development</h1>' +
      '<p><span class="cdx-ws__offline-dot"></span>Runtime not connected <span class="cdx-ws__agent-count">· ' + state.tasks.length + ' queued tasks</span></p></div>' +
      '<span class="cdx-ws__runtime-status">✦ Offline</span></header>' +
      '<div class="cdx-ws__agents-overview"><div class="cdx-ws__section-heading"><span>Project development team</span><span>Role templates · not active</span></div>' +
      '<div class="cdx-ws__agent-directory" data-role="agent-directory"></div></div>' +
      '<div class="cdx-ws__agent-grid"><section class="cdx-ws__agent-status-card"><div class="cdx-ws__section-heading"><span>Task queue</span><span>' + state.tasks.length + ' items</span></div>' +
      taskQueueForm(false) + '<p>Tasks are saved to this project but are not dispatched to an AI or agent.</p></section>' +
      '<section class="cdx-ws__agent-status-card"><div class="cdx-ws__section-heading"><span>Recent activity</span><span>Project</span></div><div class="cdx-ws__agent-activity" data-role="agent-activity"></div>' +
      '<p>Agent execution, file access, and parallel coordination require a connected backend.</p></section></div>' +
      '<div class="cdx-ws__agent-wide-change">' + agentFileChangeForm() + '</div>' +
      '<div class="cdx-ws__tasks-heading"><h2>Project activity</h2><span>Local changes</span></div><div class="cdx-ws__activity-list" data-role="activity-list"></div>' +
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
    state.activity = await service.listWorkspaceActivity(state.projectId);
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
      if (state.host && state.bottomPanel === 'preview') renderPreview();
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
      state.saveTimer = null;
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

  async function createTask(instruction, title, assignedAgent) {
    state.assignedAgent = assignedAgent || state.assignedAgent || '';
    const task = await service.createTask(state.projectId, title || instruction.trim().slice(0, 80), instruction, state.assignedAgent);
    state.tasks.unshift(task);
    renderTasks();
    renderAgentActivity();
    state.activity = await service.listWorkspaceActivity(state.projectId);
    renderActivity();
    const count = state.host.querySelector('.cdx-ws__agent-count');
    if (count) count.textContent = '· ' + state.tasks.length + ' queued tasks';
    const headings = state.host.querySelectorAll('.cdx-ws__section-heading span:last-child');
    headings.forEach((heading) => {
      if (heading.textContent.includes('queued') || /^\d+ items$/.test(heading.textContent)) {
        heading.textContent = state.tasks.length + (heading.textContent.includes('items') ? ' items' : ' queued');
      }
    });
    setMessage('Task saved to the local project queue. It has not been run.');
  }

  async function applyManualFileChange() {
    await flush();
    const select = state.host.querySelector('[data-role="change-file"]');
    const pathInput = state.host.querySelector('[data-role="change-path"]');
    const contentInput = state.host.querySelector('[data-role="agent-change-content"]');
    const status = state.host.querySelector('[data-role="change-status"]');
    const path = pathInput.value.trim();
    if (!path) {
      status.textContent = 'Enter a project-relative file path.';
      pathInput.focus();
      return;
    }
    const existing = state.files.find((file) => file.path === path && file.kind === 'file');
    const sourcePath = select.value;
    try {
      if (sourcePath && sourcePath !== path) {
        await service.renameFile(state.projectId, sourcePath, path);
        state.openPaths = state.openPaths.map((item) =>
          item === sourcePath || item.startsWith(sourcePath + '/') ? path + item.slice(sourcePath.length) : item
        );
      }
      if (existing || sourcePath) {
        await service.saveFile(state.projectId, path, contentInput.value);
      } else {
        await service.createFile(state.projectId, path, 'file');
        await service.saveFile(state.projectId, path, contentInput.value);
      }
      if (!state.openPaths.includes(path)) state.openPaths.push(path);
      state.activePath = path;
      const parents = path.split('/');
      parents.pop();
      for (let i = 1; i <= parents.length; i++) state.expanded.add(parents.slice(0, i).join('/'));
      await refresh();
      const freshStatus = state.host.querySelector('[data-role="change-status"]');
      state.changeFileSelection = path;
      state.changePathDraft = path;
      state.changeContentDraft = contentInput.value;
      if (freshStatus) freshStatus.textContent = 'Saved locally · authored manually';
      setMessage('File change saved to the project. It was not generated by an agent.');
    } catch (error) {
      status.textContent = error.message || 'Unable to save this file.';
    }
  }

  async function handleAction(action, target) {
    const path = target.dataset.path || target.closest('[data-path]')?.dataset.path;
    if (action === 'back') {
      if (state.saveTimer) {
        clearTimeout(state.saveTimer);
        state.saveTimer = null;
        await persistEditor();
      }
      if (state.onClose) state.onClose();
    } else if (action === 'mode') {
      if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; await persistEditor(); }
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
        state.saveTimer = null;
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
      renderWorkspace();
    } else if (action === 'toggle-search') {
      if (state.explorerCollapsed) {
        state.explorerCollapsed = false;
        state.host.querySelector('.cdx-ws__ide-layout')?.classList.remove('is-explorer-collapsed');
      }
      const search = state.host.querySelector('[data-role="file-search"]');
      if (search) search.focus();
    } else if (action === 'toggle-explorer') {
      state.explorerCollapsed = !state.explorerCollapsed;
      state.host.querySelector('.cdx-ws__ide-layout')?.classList.toggle('is-explorer-collapsed', state.explorerCollapsed);
    } else if (action === 'toggle-agent-pane') {
      state.agentCollapsed = !state.agentCollapsed;
      const pane = state.host.querySelector('.cdx-ws__agent-pane');
      pane?.classList.toggle('is-collapsed', state.agentCollapsed);
      target.textContent = state.agentCollapsed ? '⌄' : '⌃';
      target.setAttribute('aria-label', state.agentCollapsed ? 'Expand agent workspace' : 'Collapse agent workspace');
    } else if (action === 'apply-file-change') {
      await applyManualFileChange();
    } else if (action === 'select-agent') {
      state.assignedAgent = target.dataset.agent || '';
      renderWorkspace();
      const assignee = state.host.querySelector('[data-role="task-form"] select[name="agent"]');
      if (assignee) assignee.value = state.assignedAgent;
      const instructions = state.host.querySelector('[data-role="task-form"] [name="instruction"]');
      if (instructions) instructions.focus();
    } else if (action === 'review-changes') {
      state.host.querySelector('[data-role="activity-list"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (action === 'open-activity-file') {
      await openFile(path);
    } else if (action === 'close-panel') {
      state.bottomPanel = '';
      renderWorkspace();
    } else if (action === 'download-file') downloadActiveFile();
    else if (action === 'send-command') setMessage('AI is not connected. Configure a trusted provider-backed server before sending project content.');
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
      if (event.target.matches('[data-role="change-path"]')) state.changePathDraft = event.target.value;
      if (event.target.matches('[data-role="agent-change-content"]')) state.changeContentDraft = event.target.value;
    });
    state.host.addEventListener('submit', (event) => {
      if (!event.target.matches('[data-role="task-form"]')) return;
      event.preventDefault();
      const form = event.target;
      const data = new FormData(form);
      const assignee = String(data.get('agent') || '');
      state.assignedAgent = assignee;
      createTask(String(data.get('instruction') || ''), String(data.get('title') || ''), assignee)
        .then(() => form.reset())
        .catch((error) => setMessage(error.message));
    });
    state.host.addEventListener('change', (event) => {
      if (event.target.matches('[data-role="change-file"]')) {
        state.changeFileSelection = event.target.value;
        const selected = state.files.find((file) => file.path === event.target.value && file.kind === 'file');
        state.changePathDraft = selected ? selected.path : '';
        state.changeContentDraft = selected ? selected.content : '';
        renderAgentChangeEditor();
      }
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
      const area = state.host.querySelector('.cdx-ws__work-area');
      const bounds = area.getBoundingClientRect();
      area.classList.add('is-resizing');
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
        area.classList.remove('is-resizing');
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
    state.activity = [];
    state.openPaths = [];
    state.activePath = null;
    state.bottomPanel = '';
    state.explorerCollapsed = false;
    state.agentCollapsed = false;
    state.assignedAgent = '';
    state.commandDraft = '';
    state.changeFileSelection = '';
    state.changePathDraft = '';
    state.changeContentDraft = '';
    state.message = '';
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

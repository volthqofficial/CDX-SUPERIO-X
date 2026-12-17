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
    split: 68,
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
    editor.addEventListener('scroll', () => {
      target.querySelector('[data-role="gutter"]').scrollTop = editor.scrollTop;
    });
    editor.focus({ preventScroll: true });
  }

  function renderTasks() {
    const targets = state.host.querySelectorAll('[data-role="task-list"]');
    const html = state.tasks.length ? state.tasks.map((task) =>
      '<article class="cdx-ws__task"><div class="cdx-ws__task-heading"><strong>' + esc(task.title) + '</strong>' +
      '<span class="cdx-ws__pill">' + esc(task.status) + '</span></div><p>' + esc(task.instruction) + '</p>' +
      '<div class="cdx-ws__task-note">Not executed · Agent runtime is not configured.</div>' +
      '<button type="button" class="cdx-ws__text-button" data-action="delete-task" data-task-id="' + esc(task.id) + '">Remove queued task</button></article>'
    ).join('') : '<p class="cdx-ws__empty">No tasks yet. Add a task to keep work organized.</p>';
    targets.forEach((target) => { target.innerHTML = html; });
  }

  function renderWorkspace() {
    if (!state.host) return;
    const file = activeFile();
    state.host.innerHTML = '<section class="cdx-workspace" aria-label="CDX CODE project workspace">' +
      '<header class="cdx-ws__topbar"><button type="button" class="cdx-ws__back" data-action="back">← Projects</button>' +
      '<div class="cdx-ws__project"><span class="cdx-ws__brand">CDX <b>CODE</b></span><span class="cdx-ws__project-name">' + esc(state.projectName) + '</span></div>' +
      '<div class="cdx-ws__top-actions"><button type="button" class="cdx-ws__icon-button" data-action="project-settings">Project</button>' +
      '<span class="cdx-ws__connection">Local workspace</span></div></header>' +
      '<nav class="cdx-ws__modebar" aria-label="Workspace mode">' +
      ['ide', 'hybrid', 'agents'].map((mode) => '<button type="button" data-action="mode" data-mode="' + mode + '" class="' + (state.mode === mode ? 'is-active' : '') + '">' +
      mode.toUpperCase() + '<small>' + (mode === 'ide' ? 'Manual + AI' : mode === 'hybrid' ? 'Human + AI' : 'Autonomous') + '</small></button>').join('') +
      '<div class="cdx-ws__mode-spacer"></div><button type="button" class="cdx-ws__icon-button" data-action="toggle-panel" data-panel="terminal">Terminal</button>' +
      '<button type="button" class="cdx-ws__icon-button" data-action="toggle-panel" data-panel="problems">Problems</button>' +
      '<button type="button" class="cdx-ws__icon-button" data-action="toggle-panel" data-panel="preview">Preview</button></nav>' +
      '<main class="cdx-ws__main" data-mode="' + state.mode + '">' +
      (state.mode === 'agents' ? renderAgentWorkspace() : renderIdeWorkspace()) +
      '</main>' +
      (state.bottomPanel ? renderBottomPanel() : '') +
      '<footer class="cdx-ws__command"><label class="cdx-ws__command-context">UNIVERSAL <span>· ' + state.mode.toUpperCase() + '</span></label>' +
      '<div class="cdx-ws__command-row"><button type="button" class="cdx-ws__icon-button" data-action="attach-context" title="Attach context">+</button>' +
      '<textarea data-role="command" rows="1" placeholder="Ask about this project or describe a task…" aria-label="AI command"></textarea>' +
      '<select aria-label="AI model" disabled title="Configure an AI provider in the application backend"><option>AUTO</option></select>' +
      '<button type="button" class="cdx-ws__send" data-action="send-command" aria-label="Send to AI" title="AI provider unavailable">↑</button></div>' +
      '<div class="cdx-ws__command-help" data-role="status">' + esc(state.message || 'AI provider unavailable · Configure a trusted backend to enable project-aware AI.') + '</div></footer>' +
      '<input type="file" data-role="import-file" hidden>' +
      '</section>';
    const editor = state.host.querySelector('[data-role="editor"]');
    if (editor) editor.addEventListener('keydown', onEditorKeydown);
    renderExplorer();
    renderTabs();
    renderEditor();
    renderTasks();
    if (state.bottomPanel === 'preview') renderPreview();
    if (file && editor) editor.focus({ preventScroll: true });
  }

  function renderIdeWorkspace() {
    const file = activeFile();
    return '<div class="cdx-ws__ide-layout"><aside class="cdx-ws__explorer">' +
      '<div class="cdx-ws__explorer-head"><span>EXPLORER</span><button type="button" data-action="new-file" title="New file">＋</button>' +
      '<button type="button" data-action="new-folder" title="New folder">▱</button><button type="button" data-action="import-file" title="Import a file">⇧</button></div>' +
      '<input class="cdx-ws__search" data-role="file-search" type="search" placeholder="Search files and content" aria-label="Search project files">' +
      '<div class="cdx-ws__file-list" data-role="explorer-list"></div>' +
      '<div class="cdx-ws__source-note">Source control · Not connected</div></aside>' +
      '<section class="cdx-ws__work-area">' +
      (state.mode === 'hybrid' ? '<div class="cdx-ws__split-top" style="flex-basis:' + state.split + '%">' : '') +
      '<div class="cdx-ws__tabs" data-role="tabs"></div><div class="cdx-ws__editor-area" data-role="editor-area"></div>' +
      (state.mode === 'hybrid' ? '</div><div class="cdx-ws__splitter" role="separator" aria-label="Resize editor and agent workspace" aria-orientation="horizontal" tabindex="0"></div>' +
      '<section class="cdx-ws__agent-pane" style="flex-basis:' + (100 - state.split) + '%"><div class="cdx-ws__pane-title">AGENT FIRST <span>RUNTIME OFFLINE</span></div>' +
      '<div class="cdx-ws__agent-compose"><textarea data-role="task-instruction" rows="2" placeholder="Describe a task to queue for an agent…"></textarea>' +
      '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="create-task">Queue task</button></div>' +
      '<div class="cdx-ws__task-list" data-role="task-list"></div></section>' : '') +
      '</section></div>';
  }

  function renderAgentWorkspace() {
    return '<section class="cdx-ws__agents"><header><div><p class="cdx-ws__eyebrow">AUTONOMOUS WORKSPACE</p><h1>Agent tasks</h1>' +
      '<p>Plan and queue development work. Execution is disabled until an agent runtime is connected.</p></div>' +
      '<span class="cdx-ws__runtime-status">● Runtime not configured</span></header>' +
      '<div class="cdx-ws__agent-grid"><form class="cdx-ws__task-form" data-role="task-form"><label>Task title<input name="title" maxlength="120" required placeholder="e.g. Add account settings"></label>' +
      '<label>Instructions<textarea name="instruction" rows="5" maxlength="4000" required placeholder="Describe the outcome, constraints, and acceptance criteria."></textarea></label>' +
      '<button class="cdx-ws__button cdx-ws__button--primary" type="submit">Add to task queue</button>' +
      '<p>Queued tasks are saved in this project. They are not sent to an AI or agent.</p></form>' +
      '<div class="cdx-ws__agent-status-card"><h2>Agent runtime</h2><p>No provider is configured. No agent is running and no files have been modified by agents.</p>' +
      '<ul><li>Multiple providers and models: backend integration required</li><li>Change proposals and approval: change-set API required</li><li>Parallel agents: orchestration service required</li></ul></div></div>' +
      '<div class="cdx-ws__tasks-heading"><h2>Project queue</h2><span>' + state.tasks.length + ' tasks</span></div>' +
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
      renderWorkspace();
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
      const area = state.host.querySelector('.cdx-ws__work-area');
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

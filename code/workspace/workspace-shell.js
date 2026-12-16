/**
 * code/workspace/workspace-shell.js
 * Opens the project interior over CODE Home and tears it down on the way back.
 */
(function (global) {
  'use strict';

  const store = global.SuperioX.wsStore;
  const layout = global.SuperioX.wsLayout;
  let root = null;
  let stage = null;
  let explorerHost = null;
  let booted = false;
  let desktopQuery = null;

  function project() {
    return store.get().project;
  }

  function setMode(mode) {
    store.patch({ mode: mode });
    if (root) root.dataset.mode = mode;
    global.SuperioX.wsModes.update(store.get());
    global.SuperioX.wsHybrid.sync(stage, store.get());
    const id = project() && project().id;
    if (id) layout.saveLayout(id, store.get());
    requestAnimationFrame(function () { global.SuperioX.wsEditor.layout(); });
  }

  function toggleExplorer() {
    const open = !store.get().explorerOpen;
    store.patch({ explorerOpen: open });
    if (root) root.classList.toggle('is-explorer-open', open);
    const id = project() && project().id;
    if (id) layout.saveLayout(id, store.get());
    global.SuperioX.wsEditor.layout();
  }

  function togglePanel() {
    const open = !store.get().bottomOpen;
    store.patch({ bottomOpen: open });
    global.SuperioX.wsBottom.paint();
    const id = project() && project().id;
    if (id) layout.saveLayout(id, store.get());
    global.SuperioX.wsEditor.layout();
  }

  function openSettings() {
    const prefs = global.SuperioX.wsPrefs.get();
    const size = window.prompt('Editor font size (12–20)', String(prefs.fontSize));
    if (size == null) return;
    const fontSize = Math.max(12, Math.min(20, parseInt(size, 10) || prefs.fontSize));
    const tabs = window.prompt('Spaces per indent (2 or 4)', String(prefs.tabSize));
    const tabSize = String(tabs) === '4' ? 4 : 2;
    const wrap = window.confirm('Wrap long lines? OK wraps, Cancel does not.');
    global.SuperioX.wsPrefs.set({ fontSize: fontSize, tabSize: tabSize, wordWrap: wrap ? 'on' : 'off' });
    global.SuperioX.monacoAdapter.applyPrefs();
    global.SuperioX.wsStatus.update(store.get());
  }

  function openGit() {
    const dirty = Object.keys(store.get().dirty || {});
    const lines = dirty.length ? dirty.join('\n') : 'No unsaved files.';
    window.alert('Git is not connected.\n\nFiles stay on this device. Unsaved edits:\n' + lines);
  }

  async function showHistory(path) {
    const id = project() && project().id;
    if (!id) return;
    const versions = await global.SuperioX.fileService.history(id, path);
    const current = await global.SuperioX.fileService.read(id, path);
    if (!versions.length) {
      global.SuperioX.wsNotify.push('No earlier save for this file.', 'info');
      return;
    }
    const previous = versions[0];
    global.SuperioX.diffViewer.open({
      title: path,
      before: previous.content,
      after: current ? current.content : '',
      note: 'Compared with the previous save. Not an agent change.',
      onRestore: async function () {
        const ok = window.confirm('Replace the current file with the previous save?');
        if (!ok) return;
        await global.SuperioX.fileService.writeFile(id, path, previous.content);
        global.SuperioX.wsLayout.clearDraft(id, path);
        const dirty = Object.assign({}, store.get().dirty);
        delete dirty[path];
        store.patch({ dirty: dirty });
        await global.SuperioX.wsEditor.openPath(path);
        global.SuperioX.wsNotify.push('Restored previous save', 'success');
      }
    });
  }

  function commands() {
    return [
      { label: 'Open file', keys: '⌘P', run: function () { global.SuperioX.wsSearch.open(); } },
      { label: 'Search in project', keys: '⇧⌘F', run: function () { global.SuperioX.wsSearch.open(); } },
      { label: 'New file', run: function () {
        const name = window.prompt('File path', 'notes.md');
        if (!name || !project()) return;
        global.SuperioX.fileService.writeFile(project().id, name, '').then(function () {
          return global.SuperioX.wsEditor.openPath(global.SuperioX.wsUtil.normalizePath(name));
        }).then(function () { return global.SuperioX.wsExplorer.refresh(); });
      } },
      { label: 'New folder', run: function () {
        const name = window.prompt('Folder path', 'src/components');
        if (!name || !project()) return;
        global.SuperioX.fileService.mkdir(project().id, name).then(function () {
          global.SuperioX.wsExplorer.refresh();
        });
      } },
      { label: 'Save', keys: '⌘S', run: function () { global.SuperioX.wsEditor.save(); } },
      { label: 'Save all', run: function () { global.SuperioX.wsEditor.saveAll(); } },
      { label: 'Open terminal', keys: '⌃`', run: function () { global.SuperioX.wsBottom.setTab('terminal'); } },
      { label: 'Open preview', run: function () { global.SuperioX.wsBottom.setTab('preview'); } },
      { label: 'Switch to IDE', run: function () { setMode('ide'); } },
      { label: 'Switch to Hybrid', run: function () { setMode('hybrid'); } },
      { label: 'Switch to Agents', run: function () { setMode('agents'); } },
      { label: 'Toggle files', keys: '⌘B', run: toggleExplorer },
      { label: 'Toggle bottom panel', keys: '⌘J', run: togglePanel },
      { label: 'Reset layout', run: function () {
        const defaults = layout.LAYOUT_DEFAULT;
        store.patch(defaults);
        if (root) {
          root.dataset.mode = defaults.mode;
          root.classList.toggle('is-explorer-open', defaults.explorerOpen);
        }
        global.SuperioX.wsHybrid.sync(stage, store.get());
        global.SuperioX.wsBottom.paint();
        global.SuperioX.wsModes.update(store.get());
        if (project()) layout.saveLayout(project().id, store.get());
        global.SuperioX.wsEditor.layout();
      } },
      { label: 'Editor settings', run: openSettings },
      { label: 'Review changes', run: function () { global.SuperioX.approvalDialog.open(); } },
      { label: 'Back to Code', run: function () { close(); } }
    ];
  }

  function onKey(event) {
    if (!store.get().open) return;
    const key = event.key.toLowerCase();
    const meta = event.metaKey || event.ctrlKey;
    if (event.key === 'Escape') {
      global.SuperioX.wsPalette.close();
      global.SuperioX.wsSearch.close();
      if (root && root.classList.contains('is-explorer-open') && !global.SuperioX.wsUtil.isDesktop()) {
        store.patch({ explorerOpen: false });
        root.classList.remove('is-explorer-open');
      }
      return;
    }
    if (meta && key === 's') { event.preventDefault(); global.SuperioX.wsEditor.save(); }
    else if (meta && event.shiftKey && key === 'p') { event.preventDefault(); global.SuperioX.wsPalette.open(); }
    else if (meta && key === 'k') { event.preventDefault(); global.SuperioX.wsPalette.open(); }
    else if (meta && key === 'p' && !event.shiftKey) { event.preventDefault(); global.SuperioX.wsSearch.open(); }
    else if (meta && event.shiftKey && key === 'f') { event.preventDefault(); global.SuperioX.wsSearch.open(); }
    else if (meta && key === 'b') { event.preventDefault(); toggleExplorer(); }
    else if (meta && key === 'j') { event.preventDefault(); togglePanel(); }
    else if ((event.ctrlKey || event.metaKey) && event.key === '`') {
      event.preventDefault();
      global.SuperioX.wsBottom.setTab('terminal');
    }
  }

  function build() {
    root = global.SuperioX.wsUtil.el('div', 'ws-root');
    root.dataset.mode = 'ide';
    root.hidden = true;
    const logo = document.createElement('div');
    global.SuperioX.wsLogo.mount(logo);
    const top = document.createElement('div');
    global.SuperioX.wsTopbar.mount(top, {
      back: function () { close(); },
      search: function () { global.SuperioX.wsSearch.open(); },
      palette: function () { global.SuperioX.wsPalette.open(); },
      git: openGit,
      explorer: toggleExplorer,
      panel: togglePanel,
      settings: openSettings
    });
    const modes = document.createElement('div');
    global.SuperioX.wsModes.mount(modes, { onChange: setMode });
    const body = global.SuperioX.wsUtil.el('div', 'ws-body');
    explorerHost = document.createElement('div');
    explorerHost.className = 'ws-explorer-host';
    global.SuperioX.wsExplorer.mount(explorerHost, {
      openFile: function (path) {
        global.SuperioX.wsEditor.openPath(path);
        if (!global.SuperioX.wsUtil.isDesktop()) {
          store.patch({ explorerOpen: false });
          root.classList.remove('is-explorer-open');
        }
      },
      openSide: function (path) { global.SuperioX.wsEditor.openPath(path, { side: true }); },
      renamed: function (from, to) { global.SuperioX.wsEditor.onRename(from, to); },
      removed: function (path) { global.SuperioX.wsEditor.onRemoved(path); },
      history: showHistory
    });
    const grip = document.createElement('div');
    grip.className = 'ws-explorer-grip';
    grip.addEventListener('pointerdown', function (event) {
      if (!global.SuperioX.wsUtil.isDesktop()) return;
      const startX = event.clientX;
      const startW = explorerHost.getBoundingClientRect().width;
      function move(e) {
        const width = Math.max(180, Math.min(420, startW + (e.clientX - startX)));
        root.style.setProperty('--ws-explorer', width + 'px');
        store.patch({ explorerWidth: width });
        global.SuperioX.wsEditor.layout();
      }
      function stop() {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        if (project()) layout.saveLayout(project().id, store.get());
      }
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      event.preventDefault();
    });
    explorerHost.appendChild(grip);
    const main = global.SuperioX.wsUtil.el('div', 'ws-main');
    stage = global.SuperioX.wsUtil.el('div', 'ws-stage');
    const ide = global.SuperioX.wsUtil.el('div', 'ws-pane ws-pane--ide');
    const editorMount = document.createElement('div');
    editorMount.className = 'ws-mount';
    global.SuperioX.wsEditor.mount(editorMount);
    ide.appendChild(editorMount);
    const handle = global.SuperioX.wsUtil.el('div', 'ws-hybrid-handle');
    handle.dataset.handle = 'hybrid';
    handle.appendChild(buttonTiny('Editor', 'editor'));
    handle.appendChild(global.SuperioX.wsUtil.el('span', 'ws-hybrid-handle__bar'));
    handle.appendChild(buttonTiny('Agents', 'agents'));
    handle.appendChild(buttonTiny('Reset', 'reset'));
    const agents = global.SuperioX.wsUtil.el('div', 'ws-pane ws-pane--agents');
    const agentMount = document.createElement('div');
    agentMount.className = 'ws-mount';
    global.SuperioX.wsAgents.mount(agentMount);
    agents.appendChild(agentMount);
    stage.appendChild(ide);
    stage.appendChild(handle);
    stage.appendChild(agents);
    const bottom = document.createElement('div');
    global.SuperioX.wsBottom.mount(bottom);
    const ai = document.createElement('div');
    global.SuperioX.wsCommand.mount(ai);
    main.appendChild(stage);
    main.appendChild(bottom);
    main.appendChild(ai);
    body.appendChild(explorerHost);
    body.appendChild(main);
    const status = document.createElement('div');
    global.SuperioX.wsStatus.mount(status);
    const toasts = document.createElement('div');
    global.SuperioX.wsNotify.mount(toasts);
    root.appendChild(logo);
    root.appendChild(top);
    root.appendChild(modes);
    root.appendChild(body);
    root.appendChild(status);
    root.appendChild(toasts);
    document.body.appendChild(root);
    global.SuperioX.wsHybrid.mount(stage);
    global.SuperioX.wsPalette.mount(root, commands());
    global.SuperioX.wsSearch.mount(root);
    const scrim = global.SuperioX.wsUtil.el('button', 'ws-scrim');
    scrim.type = 'button';
    scrim.setAttribute('aria-label', 'Close files');
    scrim.addEventListener('click', function () {
      store.patch({ explorerOpen: false });
      root.classList.remove('is-explorer-open');
    });
    body.appendChild(scrim);
    document.addEventListener('keydown', onKey);
    desktopQuery = window.matchMedia('(min-width: 860px)');
    desktopQuery.addEventListener('change', applyChrome);
    window.addEventListener('resize', applyChrome);
    global.SuperioX.wsBus.on('file:written', function () { global.SuperioX.wsExplorer.refresh(); });
    global.SuperioX.wsBus.on('file:removed', function () { global.SuperioX.wsExplorer.refresh(); });
  }

  function buttonTiny(label, action) {
    const btn = global.SuperioX.wsUtil.el('button', 'ws-hybrid-handle__btn', label);
    btn.type = 'button';
    btn.dataset.hybrid = action;
    return btn;
  }

  let wasDesktop = false;

  function applyChrome() {
    if (!root) return;
    const desktop = global.SuperioX.wsUtil.isDesktop();
    root.classList.toggle('is-desktop', desktop);
    if (desktop !== wasDesktop) {
      if (desktop) root.classList.toggle('is-explorer-open', store.get().explorerOpen !== false);
      else {
        root.classList.remove('is-explorer-open');
        if (store.get().explorerOpen) store.patch({ explorerOpen: false });
      }
      wasDesktop = desktop;
    }
  }

  async function open(projectRecord) {
    if (!projectRecord || !projectRecord.id) return;
    if (!booted) { build(); booted = true; }
    const saved = layout.loadLayout(projectRecord.id);
    store.patch(Object.assign({ open: true, project: projectRecord, dirty: {} }, saved));
    root.hidden = false;
    root.dataset.mode = saved.mode || 'ide';
    root.style.setProperty('--ws-explorer', (saved.explorerWidth || 248) + 'px');
    root.classList.toggle('is-explorer-open', saved.explorerOpen !== false && global.SuperioX.wsUtil.isDesktop());
    if (!global.SuperioX.wsUtil.isDesktop()) {
      root.classList.remove('is-explorer-open');
      store.patch({ explorerOpen: false });
    }
    wasDesktop = global.SuperioX.wsUtil.isDesktop();
    document.body.classList.add('is-workspace-open');
    applyChrome();
    global.SuperioX.wsTopbar.update(store.get());
    global.SuperioX.wsModes.update(store.get());
    global.SuperioX.wsStatus.update(store.get());
    global.SuperioX.wsHybrid.sync(stage, store.get());
    global.SuperioX.wsBottom.paint();
    global.SuperioX.terminalPanel.setProject(projectRecord.id);
    global.SuperioX.previewPanel.setProject(projectRecord.id);
    try {
      await global.SuperioX.fileService.ensureSeed(projectRecord);
      await global.SuperioX.agentStore.ensureAgents(projectRecord.id);
      await global.SuperioX.wsCommand.fillAgents();
      await global.SuperioX.wsExplorer.refresh();
      await global.SuperioX.wsEditor.restore();
      await global.SuperioX.wsAgents.refresh();
      global.SuperioX.outputPanel.push('Opened ' + projectRecord.name);
    } catch (err) {
      global.SuperioX.wsNotify.push(err.message || 'The workspace could not open this project.', 'danger');
      if (global.console) console.error(err);
    }
  }

  function close(opts) {
    opts = opts || {};
    if (!store.get().open) return;
    const dirty = store.dirtyCount();
    if (dirty && !opts.force) {
      const ok = window.confirm('You have unsaved edits. They stay on this device as a draft. Leave the workspace?');
      if (!ok) return false;
    }
    if (project()) layout.saveLayout(project().id, store.get());
    store.patch({ open: false });
    if (root) root.hidden = true;
    document.body.classList.remove('is-workspace-open');
    return true;
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.workspace = { open: open, close: close, setMode: setMode };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * code/workspace/editor-area.js — tabs, Monaco, and the optional side editor.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let root = null;
  let tabsEl = null;
  let monacoEl = null;
  let splitEl = null;
  let emptyEl = null;
  let failEl = null;
  let changeSub = null;
  let cursorSub = null;
  let booted = false;

  function store() { return global.SuperioX.wsStore; }
  function layout() { return global.SuperioX.wsLayout; }
  function files() { return global.SuperioX.fileService; }
  function adapter() { return global.SuperioX.monacoAdapter; }

  function projectId() {
    const project = store().get().project;
    return project && project.id;
  }

  function persistSession() {
    const id = projectId();
    const state = store().get();
    if (!id) return;
    layout().saveSession(id, {
      openPaths: state.openPaths,
      activePath: state.activePath,
      splitPath: state.splitPath
    });
  }

  const saveDraft = util.debounce(function (path, value) {
    const id = projectId();
    if (!id || !path) return;
    layout().saveDraft(id, path, value);
  }, 250);

  async function openPath(path, opts) {
    opts = opts || {};
    const id = projectId();
    if (!id || !path) return;
    const node = await files().read(id, path);
    if (!node || node.type !== 'file') {
      global.SuperioX.wsNotify.push('That file is not in the project.', 'warn');
      return;
    }
    const state = store().get();
    const openPaths = state.openPaths.indexOf(path) === -1 ? state.openPaths.concat(path) : state.openPaths.slice();
    const draft = layout().loadDraft(id, path);
    const value = draft != null ? draft : node.content;
    const dirty = Object.assign({}, state.dirty);
    if (draft != null && draft !== node.content) dirty[path] = true;
    store().patch({
      openPaths: openPaths,
      activePath: path,
      language: util.languageFromPath(path),
      dirty: dirty,
      split: opts.side ? true : state.split,
      splitPath: opts.side ? path : state.splitPath
    });
    persistSession();
    await showActive();
    if (opts.side) await showSplit(path);
    global.SuperioX.wsExplorer.noteOpen(path);
  }

  async function showActive() {
    const state = store().get();
    const id = projectId();
    global.SuperioX.editorTabs.render(tabsEl, state, {
      select: function (path) { openPath(path); },
      close: function (path) { closePath(path); }
    });
    if (!state.activePath) {
      emptyEl.hidden = false;
      monacoEl.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    monacoEl.hidden = false;
    const node = await files().read(id, state.activePath);
    const draft = layout().loadDraft(id, state.activePath);
    const value = draft != null ? draft : (node ? node.content : '');
    const language = util.languageFromPath(state.activePath);
    try {
      if (!booted) {
        await adapter().mount(monacoEl);
        const ed = adapter().primary();
        changeSub = ed.onDidChangeModelContent(function () {
          const current = store().get().activePath;
          const model = ed.getModel();
          if (!current || !model) return;
          const next = model.getValue();
          const dirty = Object.assign({}, store().get().dirty);
          dirty[current] = true;
          store().patch({ dirty: dirty });
          saveDraft(current, next);
          global.SuperioX.wsTopbar.update(store().get());
          refreshProblems();
        });
        cursorSub = ed.onDidChangeCursorPosition(function (e) {
          const sel = ed.getSelection();
          const text = sel ? ed.getModel().getValueInRange(sel) : '';
          store().patch({
            cursor: { line: e.position.lineNumber, column: e.position.column },
            selectionText: text || ''
          });
          global.SuperioX.wsStatus.update(store().get());
        });
        booted = true;
        if (global.monaco && global.monaco.editor.onDidChangeMarkers) {
          global.monaco.editor.onDidChangeMarkers(function () { refreshProblems(); });
        }
      }
      const model = adapter().modelFor(id, state.activePath, value, language);
      if (model.getValue() !== value) model.setValue(value);
      adapter().primary().setModel(model);
      adapter().layout();
      failEl.hidden = true;
    } catch (err) {
      monacoEl.hidden = true;
      failEl.hidden = false;
      failEl.textContent = (err && err.message) || 'The code editor could not be loaded.';
    }
    refreshProblems();
    if (state.split && state.splitPath) showSplit(state.splitPath);
    else global.SuperioX.splitEditor.hide(splitEl);
  }

  async function showSplit(path) {
    const id = projectId();
    const node = await files().read(id, path);
    if (!node) return;
    const draft = layout().loadDraft(id, path);
    const value = draft != null ? draft : node.content;
    splitEl.hidden = false;
    root.classList.add('is-split');
    await global.SuperioX.splitEditor.show(splitEl, id, path, value, util.languageFromPath(path));
    store().patch({ split: true, splitPath: path });
    persistSession();
  }

  function closePath(path) {
    const state = store().get();
    const openPaths = state.openPaths.filter(function (p) { return p !== path; });
    let active = state.activePath;
    if (active === path) active = openPaths[openPaths.length - 1] || null;
    const dirty = Object.assign({}, state.dirty);
    const id = projectId();
    if (id) layout().clearDraft(id, path);
    delete dirty[path];
    store().patch({
      openPaths: openPaths,
      activePath: active,
      dirty: dirty,
      splitPath: state.splitPath === path ? null : state.splitPath,
      split: state.splitPath === path ? false : state.split
    });
    persistSession();
    showActive();
  }

  async function save(path) {
    const id = projectId();
    const state = store().get();
    const target = path || state.activePath;
    if (!id || !target) return;
    const ed = adapter().primary();
    let value = null;
    if (ed && ed.getModel() && state.activePath === target) value = ed.getValue();
    else value = layout().loadDraft(id, target);
    if (value == null) return;
    await files().writeFile(id, target, value);
    layout().clearDraft(id, target);
    const dirty = Object.assign({}, store().get().dirty);
    delete dirty[target];
    store().patch({ dirty: dirty });
    global.SuperioX.wsNotify.push('Saved ' + util.baseName(target), 'success');
    global.SuperioX.outputPanel.push('Saved ' + target);
    global.SuperioX.agentStore.log(id, 'Saved ' + target);
    global.SuperioX.wsTopbar.update(store().get());
    if (global.SuperioX.previewPanel) global.SuperioX.previewPanel.refresh();
    global.SuperioX.wsExplorer.refresh();
  }

  async function saveAll() {
    const state = store().get();
    const paths = Object.keys(state.dirty);
    for (let i = 0; i < paths.length; i++) await save(paths[i]);
  }

  function refreshProblems() {
    const state = store().get();
    const list = adapter().markers ? adapter().markers() : [];
    global.SuperioX.problemsPanel.render(list, state.activePath);
  }

  function reveal(line, column) {
    const ed = adapter().primary();
    if (!ed) return;
    ed.revealLineInCenter(line);
    ed.setPosition({ lineNumber: line, column: column || 1 });
    ed.focus();
  }

  function mount(container) {
    root = util.el('div', 'ws-editor');
    tabsEl = util.el('div', 'ws-tabs');
    const panes = util.el('div', 'ws-editor__panes');
    const main = util.el('div', 'ws-editor__pane');
    monacoEl = util.el('div', 'ws-editor__monaco');
    emptyEl = util.el('div', 'ws-editor__empty');
    emptyEl.appendChild(util.el('p', 'ws-editor__empty-title', 'No file open'));
    const openReadme = util.el('button', 'ws-btn ws-btn--ghost', 'Open README');
    openReadme.type = 'button';
    openReadme.addEventListener('click', function () { openPath('README.md'); });
    emptyEl.appendChild(openReadme);
    failEl = util.el('div', 'ws-editor__fail');
    failEl.hidden = true;
    main.appendChild(monacoEl);
    main.appendChild(emptyEl);
    main.appendChild(failEl);
    splitEl = util.el('div', 'ws-editor__pane ws-editor__pane--split');
    splitEl.hidden = true;
    panes.appendChild(main);
    panes.appendChild(splitEl);
    root.appendChild(tabsEl);
    root.appendChild(panes);
    container.appendChild(root);
    global.SuperioX.wsBus.on('editor:change', function (detail) {
      if (!detail || !detail.path) return;
      const dirty = Object.assign({}, store().get().dirty);
      dirty[detail.path] = true;
      store().patch({ dirty: dirty });
      saveDraft(detail.path, detail.value);
      global.SuperioX.wsTopbar.update(store().get());
    });
  }

  async function restore() {
    const id = projectId();
    if (!id) return;
    const session = layout().loadSession(id);
    const nodes = await files().list(id);
    const have = new Set(nodes.filter(function (n) { return n.type === 'file'; }).map(function (n) { return n.path; }));
    const openPaths = (session.openPaths || []).filter(function (p) { return have.has(p); });
    const active = have.has(session.activePath) ? session.activePath : (openPaths[0] || (have.has('README.md') ? 'README.md' : null));
    if (active && openPaths.indexOf(active) === -1) openPaths.push(active);
    store().patch({ openPaths: openPaths, activePath: active, splitPath: session.splitPath, split: !!session.splitPath });
    if (active) await showActive();
    else {
      global.SuperioX.editorTabs.render(tabsEl, store().get(), { select: openPath, close: closePath });
      emptyEl.hidden = false;
    }
  }

  function onRename(from, to) {
    const state = store().get();
    function map(p) {
      if (p === from) return to;
      if (p && p.indexOf(from + '/') === 0) return to + p.slice(from.length);
      return p;
    }
    store().patch({
      openPaths: state.openPaths.map(map),
      activePath: map(state.activePath),
      splitPath: map(state.splitPath)
    });
    showActive();
  }

  function onRemoved(path) {
    const state = store().get();
    const openPaths = state.openPaths.filter(function (p) {
      return p !== path && p.indexOf(path + '/') !== 0;
    });
    const active = openPaths.indexOf(state.activePath) === -1 ? (openPaths[0] || null) : state.activePath;
    store().patch({ openPaths: openPaths, activePath: active });
    showActive();
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsEditor = {
    mount: mount,
    openPath: openPath,
    closePath: closePath,
    save: save,
    saveAll: saveAll,
    restore: restore,
    reveal: reveal,
    refreshProblems: refreshProblems,
    onRename: onRename,
    onRemoved: onRemoved,
    layout: function () { adapter().layout(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);

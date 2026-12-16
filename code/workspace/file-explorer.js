/**
 * code/workspace/file-explorer.js — open editors, project tree, recent files.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let root = null;
  let api = {};
  let expanded = new Set(['', 'src']);
  let recent = [];
  let nodes = [];
  let filter = '';

  function remember(path) {
    if (!path) return;
    recent = [path].concat(recent.filter(function (p) { return p !== path; })).slice(0, 8);
  }

  function childrenOf(dir) {
    const prefix = dir ? dir + '/' : '';
    const map = new Map();
    nodes.forEach(function (node) {
      if (prefix && node.path.indexOf(prefix) !== 0) return;
      if (!prefix && !node.path) return;
      const rest = prefix ? node.path.slice(prefix.length) : node.path;
      if (!rest) return;
      const slash = rest.indexOf('/');
      const name = slash === -1 ? rest : rest.slice(0, slash);
      const path = prefix + name;
      const isDir = slash !== -1 || node.type === 'dir';
      if (!map.has(path)) map.set(path, { name: name, path: path, type: isDir && slash !== -1 ? 'dir' : (slash === -1 ? node.type : 'dir') });
      else if (slash !== -1) map.get(path).type = 'dir';
    });
    return Array.from(map.values()).filter(function (item) {
      if (!filter) return true;
      return item.path.toLowerCase().indexOf(filter) !== -1;
    }).sort(function (a, b) {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  function row(item, depth) {
    const btn = util.el('button', 'ws-tree__row' + (item.type === 'dir' ? ' is-dir' : ''));
    btn.type = 'button';
    btn.style.paddingLeft = (8 + depth * 14) + 'px';
    btn.dataset.path = item.path;
    btn.dataset.type = item.type;
    const twist = util.el('span', 'ws-tree__twist', item.type === 'dir' ? (expanded.has(item.path) ? '▾' : '▸') : '');
    const label = util.el('span', 'ws-tree__label', item.name);
    btn.appendChild(twist);
    btn.appendChild(label);
    const state = global.SuperioX.wsStore.get();
    if (state.activePath === item.path) btn.classList.add('is-active');
    if (state.dirty && state.dirty[item.path]) btn.classList.add('is-dirty');
    btn.addEventListener('click', function () {
      if (item.type === 'dir') {
        if (expanded.has(item.path)) expanded.delete(item.path);
        else expanded.add(item.path);
        paintTree();
      } else if (api.openFile) api.openFile(item.path);
    });
    btn.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      openMenu(btn, item);
    });
    return btn;
  }

  function paintBranch(container, dir, depth) {
    childrenOf(dir).forEach(function (item) {
      container.appendChild(row(item, depth));
      if (item.type === 'dir' && (expanded.has(item.path) || filter)) paintBranch(container, item.path, depth + 1);
    });
  }

  function paintTree() {
    const tree = root && root.querySelector('[data-role="tree"]');
    if (!tree) return;
    tree.innerHTML = '';
    paintBranch(tree, '', 0);
    if (!tree.children.length) tree.appendChild(util.el('p', 'ws-empty', filter ? 'No matching files.' : 'This project has no files.'));
  }

  function paintOpen() {
    const host = root && root.querySelector('[data-role="open"]');
    if (!host) return;
    host.innerHTML = '';
    const state = global.SuperioX.wsStore.get();
    if (!state.openPaths.length) {
      host.appendChild(util.el('p', 'ws-empty', 'Nothing open.'));
      return;
    }
    state.openPaths.forEach(function (path) {
      const btn = util.el('button', 'ws-tree__row' + (path === state.activePath ? ' is-active' : ''));
      btn.type = 'button';
      btn.textContent = util.baseName(path) + (state.dirty[path] ? ' •' : '');
      btn.title = path;
      btn.addEventListener('click', function () { api.openFile && api.openFile(path); });
      host.appendChild(btn);
    });
  }

  function paintRecent() {
    const host = root && root.querySelector('[data-role="recent"]');
    if (!host) return;
    host.innerHTML = '';
    if (!recent.length) {
      host.appendChild(util.el('p', 'ws-empty', 'No recent files.'));
      return;
    }
    recent.forEach(function (path) {
      const btn = util.el('button', 'ws-tree__row');
      btn.type = 'button';
      btn.textContent = util.baseName(path);
      btn.title = path;
      btn.addEventListener('click', function () { api.openFile && api.openFile(path); });
      host.appendChild(btn);
    });
  }

  function ask(message, value) {
    const next = window.prompt(message, value || '');
    if (next == null) return null;
    return next.trim();
  }

  function openMenu(anchor, item) {
    const menu = global.SuperioX.CodeMenu;
    if (!menu) return;
    const items = [
      { id: 'open', label: 'Open' },
      { id: 'side', label: 'Open to the side' },
      { id: 'new-file', label: 'New file' },
      { id: 'new-folder', label: 'New folder' },
      { id: 'rename', label: 'Rename' },
      { id: 'duplicate', label: 'Duplicate' },
      { id: 'copy', label: 'Copy path' },
      { id: 'history', label: 'Compare saved version' },
      { id: 'delete', label: 'Delete', danger: true }
    ];
    if (item.type === 'dir') items.splice(1, 1);
    menu.open({
      anchor: anchor,
      items: items,
      onSelect: function (action) { act(action, item); }
    });
  }

  async function act(action, item) {
    const project = global.SuperioX.wsStore.get().project;
    if (!project) return;
    const fileService = global.SuperioX.fileService;
    try {
      if (action === 'open' && item.type === 'file') api.openFile(item.path);
      else if (action === 'side' && item.type === 'file') api.openSide(item.path);
      else if (action === 'new-file') {
        const dir = item.type === 'dir' ? item.path : util.dirName(item.path);
        const name = ask('File name', 'untitled.js');
        if (!name) return;
        const path = util.normalizePath(util.joinPath(dir, name));
        await fileService.writeFile(project.id, path, '');
        api.openFile(path);
      } else if (action === 'new-folder') {
        const dir = item.type === 'dir' ? item.path : util.dirName(item.path);
        const name = ask('Folder name', 'folder');
        if (!name) return;
        await fileService.mkdir(project.id, util.joinPath(dir, name));
        expanded.add(util.normalizePath(util.joinPath(dir, name)));
      } else if (action === 'rename') {
        const name = ask('New name', item.name);
        if (!name) return;
        const dest = util.normalizePath(util.joinPath(util.dirName(item.path), name));
        await fileService.renamePath(project.id, item.path, dest);
        if (api.renamed) api.renamed(item.path, dest);
      } else if (action === 'duplicate' && item.type === 'file') {
        const dest = await fileService.duplicatePath(project.id, item.path);
        api.openFile(dest);
      } else if (action === 'copy') {
        if (navigator.clipboard) await navigator.clipboard.writeText(item.path);
        global.SuperioX.wsNotify.push('Path copied', 'success');
      } else if (action === 'history' && item.type === 'file') {
        if (api.history) api.history(item.path);
      } else if (action === 'delete') {
        const ok = window.confirm('Delete ' + item.path + '? This cannot be undone.');
        if (!ok) return;
        await fileService.removePath(project.id, item.path);
        if (api.removed) api.removed(item.path);
      }
      await refresh();
    } catch (err) {
      global.SuperioX.wsNotify.push(err.message || 'File action failed', 'danger');
    }
  }

  async function refresh() {
    const project = global.SuperioX.wsStore.get().project;
    if (!project) return;
    nodes = await global.SuperioX.fileService.list(project.id);
    paintTree();
    paintOpen();
    paintRecent();
  }

  function mount(container, handlers) {
    api = handlers || {};
    root = util.el('aside', 'ws-explorer');
    root.setAttribute('aria-label', 'Project files');
    const head = util.el('div', 'ws-explorer__head');
    head.appendChild(util.el('span', 'ws-explorer__title', 'Files'));
    const add = util.el('button', 'ws-icon-btn');
    add.type = 'button';
    add.innerHTML = util.icon('plus');
    add.setAttribute('aria-label', 'New file');
    add.addEventListener('click', function () {
      act('new-file', { type: 'dir', path: '', name: '' });
    });
    head.appendChild(add);
    const search = document.createElement('input');
    search.className = 'ws-explorer__filter';
    search.placeholder = 'Filter';
    search.setAttribute('aria-label', 'Filter files');
    search.addEventListener('input', function () {
      filter = search.value.trim().toLowerCase();
      paintTree();
    });
    root.appendChild(head);
    root.appendChild(search);
    root.appendChild(section('Open editors', 'open'));
    root.appendChild(section('Project', 'tree'));
    root.appendChild(section('Recent', 'recent'));
    container.appendChild(root);
  }

  function section(title, role) {
    const wrap = util.el('section', 'ws-explorer__section');
    wrap.appendChild(util.el('h2', 'ws-kicker', title));
    const body = util.el('div', 'ws-explorer__section-body');
    body.dataset.role = role;
    wrap.appendChild(body);
    return wrap;
  }

  function noteOpen(path) { remember(path); paintOpen(); paintRecent(); paintTree(); }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsExplorer = {
    mount: mount,
    refresh: refresh,
    noteOpen: noteOpen,
    root: function () { return root; }
  };
})(typeof window !== 'undefined' ? window : globalThis);

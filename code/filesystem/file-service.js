/**
 * code/filesystem/file-service.js — project file operations on the virtual FS.
 * This is the only API the UI should use to read or change files.
 */
(function (global) {
  'use strict';

  const vfs = global.SuperioX.vfs;
  const util = global.SuperioX.wsUtil;
  const bus = global.SuperioX.wsBus;
  const STORES = vfs.STORES;

  function nodeKey(projectId, path) {
    return projectId + '\n' + path;
  }

  function now() { return new Date().toISOString(); }

  function id(prefix) {
    const model = global.SuperioX.codeModel;
    if (model && model.generateId) return model.generateId(prefix);
    return prefix + '_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  async function list(projectId) {
    const all = await vfs.getAll(STORES.NODES);
    return all.filter(function (n) { return n.projectId === projectId; })
      .sort(function (a, b) { return a.path < b.path ? -1 : a.path > b.path ? 1 : 0; });
  }

  async function read(projectId, path) {
    path = util.normalizePath(path);
    if (!path) return null;
    return vfs.get(STORES.NODES, nodeKey(projectId, path));
  }

  function makeNode(projectId, path, type, content) {
    const ts = now();
    return {
      key: nodeKey(projectId, path),
      projectId: projectId,
      path: path,
      type: type,
      name: util.baseName(path),
      content: type === 'file' ? String(content == null ? '' : content) : '',
      createdAt: ts,
      updatedAt: ts
    };
  }

  async function ensureDir(projectId, dir) {
    dir = util.normalizePath(dir);
    if (!dir) return;
    const parts = dir.split('/');
    let acc = '';
    const existing = await list(projectId);
    const have = new Set(existing.map(function (n) { return n.path; }));
    const created = [];
    for (let i = 0; i < parts.length; i++) {
      acc = acc ? acc + '/' + parts[i] : parts[i];
      if (!have.has(acc)) {
        created.push(makeNode(projectId, acc, 'dir', ''));
        have.add(acc);
      }
    }
    if (created.length) await vfs.putMany(STORES.NODES, created);
  }

  async function snapshot(projectId, path, content, source) {
    const entry = {
      id: id('hist'),
      projectId: projectId,
      path: path,
      content: String(content == null ? '' : content),
      source: source || 'user',
      savedAt: now()
    };
    await vfs.put(STORES.HISTORY, entry);
    const all = await vfs.getAll(STORES.HISTORY);
    const mine = all.filter(function (h) { return h.projectId === projectId && h.path === path; })
      .sort(function (a, b) { return a.savedAt < b.savedAt ? 1 : -1; });
    if (mine.length > 20) {
      await vfs.removeMany(STORES.HISTORY, mine.slice(20).map(function (h) { return h.id; }));
    }
    return entry;
  }

  async function writeFile(projectId, path, content, opts) {
    opts = opts || {};
    path = util.normalizePath(path);
    if (!path) throw new Error('A file path is required.');
    if (path.length > 400) throw new Error('That path is too long.');
    await ensureDir(projectId, util.dirName(path));
    const prev = await read(projectId, path);
    if (prev && prev.type === 'dir') throw new Error('A folder already uses that path.');
    if (prev && !opts.skipSnapshot) await snapshot(projectId, path, prev.content, 'user');
    const ts = now();
    const node = prev ? Object.assign({}, prev, {
      content: String(content == null ? '' : content),
      updatedAt: ts,
      type: 'file',
      name: util.baseName(path)
    }) : makeNode(projectId, path, 'file', content);
    await vfs.put(STORES.NODES, node);
    bus.emit('file:written', { projectId: projectId, path: path, node: node });
    touchProject(projectId);
    return node;
  }

  async function mkdir(projectId, path) {
    path = util.normalizePath(path);
    if (!path) throw new Error('A folder path is required.');
    const prev = await read(projectId, path);
    if (prev && prev.type === 'file') throw new Error('A file already uses that path.');
    await ensureDir(projectId, path);
    bus.emit('file:written', { projectId: projectId, path: path, kind: 'dir' });
    return read(projectId, path);
  }

  function isInside(path, dir) {
    return path === dir || path.indexOf(dir + '/') === 0;
  }

  async function removePath(projectId, path) {
    path = util.normalizePath(path);
    if (!path) throw new Error('Choose a file or folder.');
    const nodes = await list(projectId);
    const doomed = nodes.filter(function (n) { return isInside(n.path, path); });
    if (!doomed.length) throw new Error('Nothing found at that path.');
    await vfs.removeMany(STORES.NODES, doomed.map(function (n) { return n.key; }));
    bus.emit('file:removed', { projectId: projectId, path: path, paths: doomed.map(function (n) { return n.path; }) });
    touchProject(projectId);
  }

  async function renamePath(projectId, path, nextPath) {
    path = util.normalizePath(path);
    nextPath = util.normalizePath(nextPath);
    if (!path || !nextPath) throw new Error('Both paths are required.');
    if (path === nextPath) return;
    const nodes = await list(projectId);
    const hit = nodes.find(function (n) { return n.path === nextPath; });
    if (hit) throw new Error('That name is already in use.');
    const moving = nodes.filter(function (n) { return isInside(n.path, path); });
    if (!moving.length) throw new Error('Nothing found at that path.');
    await ensureDir(projectId, util.dirName(nextPath));
    const replacements = moving.map(function (n) {
      const rel = n.path.slice(path.length);
      const dest = nextPath + rel;
      return Object.assign({}, n, {
        key: nodeKey(projectId, dest),
        path: dest,
        name: util.baseName(dest),
        updatedAt: now()
      });
    });
    await vfs.putMany(STORES.NODES, replacements);
    await vfs.removeMany(STORES.NODES, moving.map(function (n) { return n.key; }));
    bus.emit('file:renamed', { projectId: projectId, from: path, to: nextPath });
    touchProject(projectId);
  }

  async function duplicatePath(projectId, path) {
    path = util.normalizePath(path);
    const nodes = await list(projectId);
    const src = nodes.find(function (n) { return n.path === path; });
    if (!src) throw new Error('Nothing found at that path.');
    const parent = util.dirName(path);
    const base = util.baseName(path);
    let destName = base.indexOf('.') > 0
      ? base.replace(/(\.[^.]+)$/, ' copy$1')
      : base + ' copy';
    let dest = util.joinPath(parent, destName);
    let i = 2;
    const have = new Set(nodes.map(function (n) { return n.path; }));
    while (have.has(dest)) {
      destName = base.indexOf('.') > 0
        ? base.replace(/(\.[^.]+)$/, ' copy ' + i + '$1')
        : base + ' copy ' + i;
      dest = util.joinPath(parent, destName);
      i += 1;
    }
    const moving = nodes.filter(function (n) { return isInside(n.path, path); });
    const copies = moving.map(function (n) {
      const rel = n.path.slice(path.length);
      const p = dest + rel;
      return makeNode(projectId, p, n.type, n.content);
    });
    await vfs.putMany(STORES.NODES, copies);
    bus.emit('file:written', { projectId: projectId, path: dest });
    return dest;
  }

  async function history(projectId, path) {
    path = util.normalizePath(path);
    const all = await vfs.getAll(STORES.HISTORY);
    return all.filter(function (h) { return h.projectId === projectId && h.path === path; })
      .sort(function (a, b) { return a.savedAt < b.savedAt ? 1 : -1; });
  }

  async function copyProject(fromId, toId) {
    const nodes = await list(fromId);
    if (!nodes.length) return;
    await vfs.putMany(STORES.NODES, nodes.map(function (n) {
      return Object.assign({}, n, { key: nodeKey(toId, n.path), projectId: toId });
    }));
  }

  async function deleteProject(projectId) {
    const [nodes, historyRows, agents, tasks, activity] = await Promise.all([
      vfs.getAll(STORES.NODES),
      vfs.getAll(STORES.HISTORY),
      vfs.getAll(STORES.AGENTS),
      vfs.getAll(STORES.TASKS),
      vfs.getAll(STORES.ACTIVITY)
    ]);
    await vfs.removeMany(STORES.NODES, nodes.filter(function (n) { return n.projectId === projectId; }).map(function (n) { return n.key; }));
    await vfs.removeMany(STORES.HISTORY, historyRows.filter(function (n) { return n.projectId === projectId; }).map(function (n) { return n.id; }));
    await vfs.removeMany(STORES.AGENTS, agents.filter(function (n) { return n.projectId === projectId; }).map(function (n) { return n.id; }));
    await vfs.removeMany(STORES.TASKS, tasks.filter(function (n) { return n.projectId === projectId; }).map(function (n) { return n.id; }));
    await vfs.removeMany(STORES.ACTIVITY, activity.filter(function (n) { return n.projectId === projectId; }).map(function (n) { return n.id; }));
  }

  function seedContent(project) {
    const name = String(project.name || 'Project').replace(/[<>&]/g, '');
    const readme = [
      '# ' + (project.name || 'Project'),
      '',
      'This project is stored on this device inside CDX CODE.',
      '',
      '- IDE — edit files yourself',
      '- Hybrid — keep the editor open while you track agent work',
      '- Agents — save instructions for later',
      '',
      'No model provider is connected. Instructions are saved here and are not sent anywhere.',
      ''
    ].join('\n');
    const html = [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<title>' + name + '</title>',
      '<link rel="stylesheet" href="styles.css">',
      '</head>',
      '<body>',
      '  <main>',
      '    <p class="eyebrow">CDX CODE</p>',
      '    <h1>' + name + '</h1>',
      '    <p>Edit these files, then open Preview to see this page.</p>',
      '  </main>',
      '  <script src="app.js"></script>',
      '</body>',
      '</html>',
      ''
    ].join('\n');
    const css = [
      ':root { color-scheme: dark; }',
      'body {',
      '  margin: 0;',
      '  min-height: 100vh;',
      '  display: grid;',
      '  place-items: center;',
      '  background: #000;',
      '  color: #f5f5f7;',
      '  font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif;',
      '}',
      'main { width: min(40rem, calc(100% - 2rem)); }',
      '.eyebrow { letter-spacing: 0.14em; font-size: 0.72rem; color: #8e8e93; }',
      'h1 { font-weight: 600; letter-spacing: -0.03em; margin: 0.4rem 0 0.6rem; }',
      'p { color: #c7c7cc; line-height: 1.5; }',
      ''
    ].join('\n');
    const js = [
      'const heading = document.querySelector("h1");',
      'if (heading) heading.dataset.ready = "true";',
      ''
    ].join('\n');
    return [
      { path: 'src', type: 'dir', content: '' },
      { path: 'README.md', type: 'file', content: readme },
      { path: 'src/index.html', type: 'file', content: html },
      { path: 'src/styles.css', type: 'file', content: css },
      { path: 'src/app.js', type: 'file', content: js }
    ];
  }

  async function ensureSeed(project) {
    const nodes = await list(project.id);
    if (nodes.length) return nodes;
    const seeded = seedContent(project).map(function (item) {
      return makeNode(project.id, item.path, item.type, item.content);
    });
    await vfs.putMany(STORES.NODES, seeded);
    bus.emit('file:written', { projectId: project.id, path: 'README.md', seeded: true });
    return list(project.id);
  }

  function touchProject(projectId) {
    const service = global.SuperioX.codeService;
    if (service && typeof service.touchProject === 'function') {
      service.touchProject(projectId).catch(function () {});
    }
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.fileService = {
    list: list,
    read: read,
    writeFile: writeFile,
    mkdir: mkdir,
    removePath: removePath,
    renamePath: renamePath,
    duplicatePath: duplicatePath,
    history: history,
    snapshot: snapshot,
    copyProject: copyProject,
    deleteProject: deleteProject,
    ensureSeed: ensureSeed
  };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * code/panels/terminal-panel.js
 * Runs a small set of commands against the project files on this device.
 * Anything that needs a real machine is refused, not simulated.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let cwd = '';
  let history = [];
  let histIndex = 0;
  let view = null;
  let input = null;
  let projectId = null;

  function fs() { return global.SuperioX.fileService; }

  function print(text, kind) {
    if (!view) return;
    const line = util.el('div', 'ws-term__line' + (kind ? ' is-' + kind : ''));
    line.textContent = text;
    view.appendChild(line);
    view.scrollTop = view.scrollHeight;
  }

  function resolve(token) {
    if (!token || token === '.') return cwd;
    if (token === '/') return '';
    if (token.charAt(0) === '/') return util.normalizePath(token);
    return util.normalizePath((cwd ? cwd + '/' : '') + token);
  }

  async function run(raw) {
    const line = String(raw || '').trim();
    if (!line) return;
    history.push(line);
    histIndex = history.length;
    print((cwd ? cwd : '~') + ' $ ' + line, 'cmd');
    const parts = line.split(/\s+/);
    const cmd = parts[0];
    const arg = parts.slice(1).join(' ');
    try {
      if (cmd === 'help') {
        print('Local files only: ls, pwd, cd, cat, mkdir, touch, rm, clear');
        print('Installs, git, servers, and scripts are not run. No runtime is connected.');
        return;
      }
      if (cmd === 'clear') { if (view) view.innerHTML = ''; return; }
      if (cmd === 'pwd') { print('/' + cwd); return; }
      if (cmd === 'cd') {
        const next = resolve(arg || '');
        if (next) {
          const node = await fs().read(projectId, next);
          if (!node || node.type !== 'dir') { print('No folder named ' + (arg || next), 'err'); return; }
        }
        cwd = next;
        return;
      }
      if (cmd === 'ls') {
        const dir = resolve(arg || '.');
        const nodes = await fs().list(projectId);
        const prefix = dir ? dir + '/' : '';
        const names = [];
        nodes.forEach(function (n) {
          if (dir && n.path === dir) return;
          if (prefix && n.path.indexOf(prefix) !== 0) return;
          if (!prefix && n.path.indexOf('/') !== -1) return;
          const rest = prefix ? n.path.slice(prefix.length) : n.path;
          if (!rest || rest.indexOf('/') !== -1) return;
          names.push(n.type === 'dir' ? rest + '/' : rest);
        });
        print(names.length ? names.join('  ') : '(empty)');
        return;
      }
      if (cmd === 'cat') {
        if (!arg) { print('Usage: cat <file>', 'err'); return; }
        const node = await fs().read(projectId, resolve(arg));
        if (!node || node.type !== 'file') { print('File not found.', 'err'); return; }
        print(node.content);
        return;
      }
      if (cmd === 'mkdir') {
        if (!arg) { print('Usage: mkdir <folder>', 'err'); return; }
        await fs().mkdir(projectId, resolve(arg));
        print('Created folder ' + resolve(arg));
        return;
      }
      if (cmd === 'touch') {
        if (!arg) { print('Usage: touch <file>', 'err'); return; }
        const path = resolve(arg);
        const existing = await fs().read(projectId, path);
        if (!existing) await fs().writeFile(projectId, path, '');
        print(path);
        return;
      }
      if (cmd === 'rm') {
        if (!arg) { print('Usage: rm <path>', 'err'); return; }
        await fs().removePath(projectId, resolve(arg));
        print('Removed ' + resolve(arg));
        return;
      }
      print('"' + cmd + '" was not executed. No runtime is connected. Type help for local file commands.', 'err');
    } catch (err) {
      print(err.message || 'Command failed.', 'err');
    }
  }

  function mount(container) {
    container.innerHTML = '';
    container.classList.add('ws-term');
    const note = util.el('p', 'ws-term__note', 'File commands change this project on this device. Other commands are refused.');
    view = util.el('div', 'ws-term__view');
    view.setAttribute('role', 'log');
    const form = util.el('form', 'ws-term__form');
    input = document.createElement('input');
    input.className = 'ws-term__input';
    input.setAttribute('aria-label', 'Terminal command');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = 'help';
    form.appendChild(input);
    container.appendChild(note);
    container.appendChild(view);
    container.appendChild(form);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      const value = input.value;
      input.value = '';
      run(value);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        histIndex = Math.max(0, histIndex - 1);
        input.value = history[histIndex] || '';
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        histIndex = Math.min(history.length, histIndex + 1);
        input.value = history[histIndex] || '';
      }
    });
    print('CDX local files. Type help.');
  }

  function setProject(id) {
    projectId = id;
    cwd = '';
  }

  function focus() { if (input) input.focus(); }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.terminalPanel = { mount: mount, setProject: setProject, focus: focus, print: print };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * code/workspace/global-search.js — file names, folders, and text.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let overlay = null;
  let input = null;
  let replaceInput = null;
  let list = null;
  let timer = null;

  function close() { if (overlay) overlay.hidden = true; }

  async function run() {
    const project = global.SuperioX.wsStore.get().project;
    const q = input.value.trim();
    list.innerHTML = '';
    if (!project || q.length < 1) return;
    const hits = await global.SuperioX.fileIndex.search(project.id, q, 60);
    if (!hits.length) {
      list.appendChild(util.el('p', 'ws-empty', 'No matches.'));
      return;
    }
    hits.forEach(function (hit) {
      const btn = util.el('button', 'ws-search__hit');
      btn.type = 'button';
      btn.appendChild(util.el('strong', null, hit.path + (hit.kind === 'text' ? ':' + hit.line : '')));
      btn.appendChild(util.el('span', null, hit.preview));
      btn.addEventListener('click', function () {
        close();
        if (hit.type === 'file') {
          global.SuperioX.wsEditor.openPath(hit.path).then(function () {
            if (hit.line) global.SuperioX.wsEditor.reveal(hit.line, hit.column || 1);
          });
        }
      });
      list.appendChild(btn);
    });
  }

  async function replace() {
    const project = global.SuperioX.wsStore.get().project;
    const q = input.value;
    if (!project || !q) return;
    const ok = window.confirm('Replace "' + q + '" in saved project files on this device?');
    if (!ok) return;
    const result = await global.SuperioX.fileIndex.replaceAll(project.id, q, replaceInput.value);
    global.SuperioX.wsNotify.push('Replaced ' + result.count + ' in ' + result.files + ' files.', 'success');
    global.SuperioX.wsEditor.restore();
    global.SuperioX.wsExplorer.refresh();
    run();
  }

  function mount(host) {
    overlay = util.el('div', 'ws-palette ws-search');
    overlay.hidden = true;
    const sheet = util.el('div', 'ws-palette__sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Search project');
    input = document.createElement('input');
    input.className = 'ws-palette__input';
    input.placeholder = 'Search files and text';
    input.setAttribute('aria-label', 'Search');
    replaceInput = document.createElement('input');
    replaceInput.className = 'ws-palette__input';
    replaceInput.placeholder = 'Replace with';
    replaceInput.setAttribute('aria-label', 'Replacement');
    const row = util.el('div', 'ws-search__actions');
    const go = util.el('button', 'ws-btn ws-btn--primary', 'Replace');
    go.type = 'button';
    go.addEventListener('click', replace);
    row.appendChild(go);
    list = util.el('div', 'ws-palette__list');
    sheet.appendChild(input);
    sheet.appendChild(replaceInput);
    sheet.appendChild(row);
    sheet.appendChild(list);
    overlay.appendChild(sheet);
    host.appendChild(overlay);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(run, 120);
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }

  function open() {
    if (!overlay) return;
    overlay.hidden = false;
    input.focus();
    input.select();
    run();
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsSearch = { mount: mount, open: open, close: close };
})(typeof window !== 'undefined' ? window : globalThis);

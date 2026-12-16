/**
 * code/workspace/command-palette.js — searchable commands.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let overlay = null;
  let input = null;
  let list = null;
  let commands = [];
  let active = 0;

  function score(label, query) {
    const l = label.toLowerCase();
    const q = query.toLowerCase().trim();
    if (!q) return 1;
    if (l.indexOf(q) !== -1) return l.indexOf(q) === 0 ? 3 : 2;
    let i = 0;
    for (let c = 0; c < l.length && i < q.length; c++) if (l.charAt(c) === q.charAt(i)) i++;
    return i === q.length ? 1 : 0;
  }

  function filtered() {
    const q = input ? input.value : '';
    return commands.map(function (cmd) { return { cmd: cmd, score: score(cmd.label, q) }; })
      .filter(function (row) { return row.score > 0; })
      .sort(function (a, b) { return b.score - a.score; });
  }

  function paint() {
    const rows = filtered();
    list.innerHTML = '';
    if (!rows.length) {
      list.appendChild(util.el('p', 'ws-empty', 'No matching command.'));
      return;
    }
    if (active >= rows.length) active = 0;
    rows.forEach(function (row, index) {
      const btn = util.el('button', 'ws-palette__item' + (index === active ? ' is-active' : ''));
      btn.type = 'button';
      const label = util.el('span', null, row.cmd.label);
      const keys = util.el('span', 'ws-palette__keys', row.cmd.keys || '');
      btn.appendChild(label);
      btn.appendChild(keys);
      btn.addEventListener('click', function () { choose(row.cmd); });
      list.appendChild(btn);
    });
  }

  function choose(cmd) {
    close();
    try { cmd.run(); } catch (err) {
      global.SuperioX.wsNotify.push(err.message || 'Command failed', 'danger');
    }
  }

  function open() {
    if (!overlay) return;
    overlay.hidden = false;
    input.value = '';
    active = 0;
    paint();
    input.focus();
  }

  function close() {
    if (overlay) overlay.hidden = true;
  }

  function mount(host, defs) {
    commands = defs || [];
    overlay = util.el('div', 'ws-palette');
    overlay.hidden = true;
    const sheet = util.el('div', 'ws-palette__sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Command palette');
    input = document.createElement('input');
    input.className = 'ws-palette__input';
    input.placeholder = 'Type a command';
    input.setAttribute('aria-label', 'Command');
    list = util.el('div', 'ws-palette__list');
    sheet.appendChild(input);
    sheet.appendChild(list);
    overlay.appendChild(sheet);
    host.appendChild(overlay);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    input.addEventListener('input', function () { active = 0; paint(); });
    input.addEventListener('keydown', function (e) {
      const rows = filtered();
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(rows.length - 1, active + 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); paint(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (rows[active]) choose(rows[active].cmd); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsPalette = { mount: mount, open: open, close: close };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * code/agents/diff-viewer.js — line diff between two saved versions.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;

  function diffLines(before, after) {
    const a = String(before == null ? '' : before).split('\n');
    const b = String(after == null ? '' : after).split('\n');
    const n = a.length;
    const m = b.length;
    if (n * m > 250000) {
      return [{ type: 'context', text: 'This file is too large to diff in the page.' }];
    }
    const dp = new Array(n + 1);
    for (let i = 0; i <= n; i++) dp[i] = new Uint16Array(m + 1);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const rows = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { rows.push({ type: 'context', text: a[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { rows.push({ type: 'del', text: a[i] }); i++; }
      else { rows.push({ type: 'add', text: b[j] }); j++; }
    }
    while (i < n) { rows.push({ type: 'del', text: a[i++] }); }
    while (j < m) { rows.push({ type: 'add', text: b[j++] }); }
    return rows;
  }

  function open(opts) {
    opts = opts || {};
    const rows = diffLines(opts.before, opts.after);
    let added = 0;
    let removed = 0;
    rows.forEach(function (r) {
      if (r.type === 'add') added++;
      if (r.type === 'del') removed++;
    });
    const overlay = util.el('div', 'ws-overlay');
    const sheet = util.el('div', 'ws-sheet ws-sheet--diff');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    const head = util.el('div', 'ws-sheet__head');
    head.appendChild(util.el('h2', 'ws-sheet__title', opts.title || 'Changes'));
    const meta = util.el('p', 'ws-sheet__meta', '+' + added + '  −' + removed + (opts.note ? ' · ' + opts.note : ''));
    const close = util.el('button', 'ws-icon-btn');
    close.type = 'button';
    close.innerHTML = util.icon('close');
    close.setAttribute('aria-label', 'Close');
    head.appendChild(close);
    const body = util.el('div', 'ws-diff');
    const pre = document.createElement('pre');
    rows.forEach(function (r) {
      const line = document.createElement('div');
      line.className = 'ws-diff__line ws-diff__line--' + r.type;
      const mark = r.type === 'add' ? '+' : r.type === 'del' ? '−' : ' ';
      line.textContent = mark + ' ' + r.text;
      pre.appendChild(line);
    });
    body.appendChild(pre);
    const actions = util.el('div', 'ws-sheet__actions');
    sheet.appendChild(head);
    sheet.appendChild(meta);
    sheet.appendChild(body);
    sheet.appendChild(actions);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
    function dismiss() { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }
    close.addEventListener('click', dismiss);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) dismiss(); });
    if (typeof opts.onRestore === 'function') {
      const restore = util.el('button', 'ws-btn ws-btn--ghost', 'Restore this version');
      restore.type = 'button';
      restore.addEventListener('click', function () {
        opts.onRestore();
        dismiss();
      });
      actions.appendChild(restore);
    }
    const keep = util.el('button', 'ws-btn ws-btn--primary', 'Keep current');
    keep.type = 'button';
    keep.addEventListener('click', dismiss);
    actions.appendChild(keep);
    requestAnimationFrame(function () { overlay.classList.add('is-open'); });
    return { close: dismiss };
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.diffViewer = { open: open, diffLines: diffLines };
})(typeof window !== 'undefined' ? window : globalThis);

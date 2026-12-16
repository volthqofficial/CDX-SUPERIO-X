/**
 * code/agents/approval-dialog.js
 * Agents cannot change files until a provider exists.
 * This dialog says that plainly. It never auto-approves.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;

  function open() {
    const overlay = util.el('div', 'ws-overlay');
    const sheet = util.el('div', 'ws-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'ws-approval-title');
    const title = util.el('h2', 'ws-sheet__title', 'No changes to review');
    title.id = 'ws-approval-title';
    const text = util.el('p', 'ws-sheet__text', 'Agents have not modified this project. No model provider is connected, so an instruction cannot create, edit, or delete files. Saved versions of a file can still be compared from the file menu.');
    const actions = util.el('div', 'ws-sheet__actions');
    const ok = util.el('button', 'ws-btn ws-btn--primary', 'Close');
    ok.type = 'button';
    actions.appendChild(ok);
    sheet.appendChild(title);
    sheet.appendChild(text);
    sheet.appendChild(actions);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
    function dismiss() { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }
    ok.addEventListener('click', dismiss);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) dismiss(); });
    requestAnimationFrame(function () { overlay.classList.add('is-open'); });
    ok.focus();
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.approvalDialog = { open: open };
})(typeof window !== 'undefined' ? window : globalThis);

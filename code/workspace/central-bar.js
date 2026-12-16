/**
 * code/workspace/central-bar.js — IDE, Hybrid, Agents.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  const MODES = [
    { id: 'ide', label: 'IDE', hint: 'Editor' },
    { id: 'hybrid', label: 'Hybrid', hint: 'Editor and agents' },
    { id: 'agents', label: 'Agents', hint: 'Instructions' }
  ];
  let root = null;
  let onChange = null;

  function mount(container, api) {
    onChange = api && api.onChange;
    root = util.el('div', 'ws-modes');
    root.setAttribute('role', 'tablist');
    root.setAttribute('aria-label', 'Workspace mode');
    MODES.forEach(function (mode) {
      const btn = util.el('button', 'ws-modes__btn');
      btn.type = 'button';
      btn.dataset.mode = mode.id;
      btn.setAttribute('role', 'tab');
      btn.title = mode.hint;
      const label = util.el('span', 'ws-modes__label', mode.label);
      const hint = util.el('span', 'ws-modes__hint', mode.hint);
      btn.appendChild(label);
      btn.appendChild(hint);
      btn.addEventListener('click', function () { if (onChange) onChange(mode.id); });
      root.appendChild(btn);
    });
    container.appendChild(root);
  }

  function update(state) {
    if (!root) return;
    root.querySelectorAll('.ws-modes__btn').forEach(function (btn) {
      const on = btn.dataset.mode === state.mode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsModes = { mount: mount, update: update };
})(typeof window !== 'undefined' ? window : globalThis);

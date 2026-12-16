/**
 * code/workspace/status-bar.js — only facts the workspace actually has.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let root = null;

  function item(text, title) {
    const el = util.el('span', 'ws-status__item', text);
    if (title) el.title = title;
    return el;
  }

  function mount(container) {
    root = util.el('footer', 'ws-status');
    container.appendChild(root);
  }

  function update(state) {
    if (!root) return;
    const mode = state.mode === 'hybrid' ? 'Hybrid' : state.mode === 'agents' ? 'Agents' : 'IDE';
    const lang = state.language || 'plaintext';
    const line = state.cursor ? state.cursor.line : 1;
    const col = state.cursor ? state.cursor.column : 1;
    root.innerHTML = '';
    root.appendChild(item('Local only', 'Git is not connected. Files stay on this device.'));
    root.appendChild(item(lang));
    root.appendChild(item('Ln ' + line + ', Col ' + col));
    root.appendChild(item('UTF-8'));
    root.appendChild(item('Spaces ' + (global.SuperioX.wsPrefs.get().tabSize || 2)));
    root.appendChild(item(mode));
    root.appendChild(item('Agents idle', 'No model provider is connected.'));
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsStatus = { mount: mount, update: update };
})(typeof window !== 'undefined' ? window : globalThis);

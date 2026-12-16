/**
 * code/panels/debug-console.js
 * There is no debug adapter. The panel says so instead of inventing a session.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;

  function mount(container) {
    container.innerHTML = '';
    container.classList.add('ws-debug');
    container.appendChild(util.el('p', 'ws-empty', 'No debug adapter is connected. Breakpoints, variables, and stack traces are not available in this workspace.'));
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.debugConsole = { mount: mount };
})(typeof window !== 'undefined' ? window : globalThis);

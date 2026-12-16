/**
 * code/panels/output-panel.js — local workspace messages. Not a program log.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  const lines = [];
  let host = null;

  function push(message) {
    lines.push({ at: new Date().toISOString(), message: message });
    if (lines.length > 200) lines.shift();
    paint();
  }

  function paint() {
    if (!host) return;
    host.innerHTML = '';
    if (!lines.length) {
      host.appendChild(util.el('p', 'ws-empty', 'Output from saves and file changes will show here.'));
      return;
    }
    lines.slice().reverse().forEach(function (line) {
      host.appendChild(util.el('div', 'ws-output__line', line.message));
    });
  }

  function mount(container) {
    container.innerHTML = '';
    container.classList.add('ws-output');
    host = util.el('div', 'ws-output__list');
    container.appendChild(host);
    paint();
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.outputPanel = { mount: mount, push: push };
})(typeof window !== 'undefined' ? window : globalThis);

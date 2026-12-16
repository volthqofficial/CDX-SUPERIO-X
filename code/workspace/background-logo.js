/**
 * code/workspace/background-logo.js — quiet CDX mark behind the workspace.
 */
(function (global) {
  'use strict';

  function mount(container) {
    container.className = 'ws-logo';
    container.setAttribute('aria-hidden', 'true');
    container.textContent = 'CDX';
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsLogo = { mount: mount };
})(typeof window !== 'undefined' ? window : globalThis);

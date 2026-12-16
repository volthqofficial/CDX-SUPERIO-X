/**
 * code/workspace/notifications.js — short notices that do not block the editor.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let stack = null;
  const timers = new WeakMap();

  function mount(container) {
    stack = util.el('div', 'ws-toasts');
    stack.setAttribute('aria-live', 'polite');
    container.appendChild(stack);
  }

  function push(message, tone) {
    if (!stack) return;
    const item = util.el('div', 'ws-toast is-' + (tone || 'info'), message);
    item.setAttribute('role', 'status');
    stack.appendChild(item);
    while (stack.children.length > 3) stack.removeChild(stack.firstChild);
    const timer = setTimeout(function () { dismiss(item); }, 3200);
    timers.set(item, timer);
    item.addEventListener('click', function () { dismiss(item); });
  }

  function dismiss(item) {
    const timer = timers.get(item);
    if (timer) clearTimeout(timer);
    item.classList.add('is-out');
    setTimeout(function () { if (item.parentNode) item.parentNode.removeChild(item); }, 180);
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsNotify = { mount: mount, push: push };
})(typeof window !== 'undefined' ? window : globalThis);

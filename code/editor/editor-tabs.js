/**
 * code/editor/editor-tabs.js — open-file tabs.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;

  function render(container, state, handlers) {
    container.innerHTML = '';
    container.className = 'ws-tabs';
    container.setAttribute('role', 'tablist');
    if (!state.openPaths.length) {
      container.hidden = true;
      return;
    }
    container.hidden = false;
    state.openPaths.forEach(function (path) {
      const tab = util.el('button', 'ws-tab' + (path === state.activePath ? ' is-active' : ''));
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', path === state.activePath ? 'true' : 'false');
      tab.title = path;
      const name = util.el('span', 'ws-tab__name', util.baseName(path));
      tab.appendChild(name);
      if (state.dirty && state.dirty[path]) {
        const dot = util.el('span', 'ws-tab__dirty');
        dot.setAttribute('aria-label', 'Unsaved');
        tab.appendChild(dot);
      }
      const close = util.el('span', 'ws-tab__close', '×');
      close.setAttribute('aria-label', 'Close ' + util.baseName(path));
      close.addEventListener('click', function (e) {
        e.stopPropagation();
        handlers.close(path);
      });
      tab.appendChild(close);
      tab.addEventListener('click', function () { handlers.select(path); });
      tab.addEventListener('auxclick', function (e) {
        if (e.button === 1) { e.preventDefault(); handlers.close(path); }
      });
      container.appendChild(tab);
    });
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.editorTabs = { render: render };
})(typeof window !== 'undefined' ? window : globalThis);

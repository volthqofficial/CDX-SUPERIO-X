/**
 * code/panels/problems-panel.js — markers reported by the editor.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let host = null;
  let onOpen = null;

  function severity(marker) {
    const monaco = global.monaco;
    if (!monaco) return 'info';
    if (marker.severity === monaco.MarkerSeverity.Error) return 'error';
    if (marker.severity === monaco.MarkerSeverity.Warning) return 'warning';
    return 'info';
  }

  function render(markers, path) {
    if (!host) return;
    host.innerHTML = '';
    if (!markers || !markers.length) {
      host.appendChild(util.el('p', 'ws-empty', path
        ? 'No problems reported for ' + util.baseName(path) + '.'
        : 'Open a file to see editor diagnostics.'));
      return;
    }
    markers.forEach(function (marker) {
      const row = util.el('button', 'ws-problem is-' + severity(marker));
      row.type = 'button';
      row.textContent = util.baseName(path) + ':' + marker.startLineNumber + ':' + marker.startColumn + '  ' + marker.message;
      row.addEventListener('click', function () {
        if (onOpen) onOpen(path, marker.startLineNumber, marker.startColumn);
      });
      host.appendChild(row);
    });
  }

  function mount(container, handlers) {
    onOpen = handlers && handlers.open;
    container.innerHTML = '';
    container.classList.add('ws-problems');
    host = container;
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.problemsPanel = { mount: mount, render: render };
})(typeof window !== 'undefined' ? window : globalThis);

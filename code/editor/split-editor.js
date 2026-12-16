/**
 * code/editor/split-editor.js — second editor pane.
 * The same Monaco models stay alive when the pane opens and closes.
 */
(function (global) {
  'use strict';

  const adapter = function () { return global.SuperioX.monacoAdapter; };
  let host = null;
  let path = null;
  let onChange = null;

  function ensure(container) {
    if (host && host.parentNode === container) return host;
    container.innerHTML = '';
    host = document.createElement('div');
    host.className = 'ws-editor__monaco';
    container.appendChild(host);
    return host;
  }

  async function show(container, projectId, filePath, value, language) {
    path = filePath;
    const node = ensure(container);
    container.hidden = false;
    const monaco = adapter();
    await monaco.load();
    let ed = monaco.secondary();
    if (!ed) ed = await monaco.mountSplit(node);
    const model = monaco.modelFor(projectId, filePath, value, language);
    if (model.getValue() !== value && value != null) model.setValue(value);
    ed.setModel(model);
    if (onChange) onChange.dispose();
    onChange = ed.onDidChangeModelContent(function () {
      global.SuperioX.wsBus.emit('editor:change', { path: filePath, value: ed.getValue(), source: 'split' });
    });
    monaco.layout();
  }

  function hide(container) {
    if (onChange) { onChange.dispose(); onChange = null; }
    adapter().disposeSplit();
    if (container) container.hidden = true;
    path = null;
  }

  function currentPath() { return path; }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.splitEditor = { show: show, hide: hide, currentPath: currentPath };
})(typeof window !== 'undefined' ? window : globalThis);

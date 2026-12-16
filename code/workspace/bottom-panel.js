/**
 * code/workspace/bottom-panel.js — terminal, output, problems, debug, logs, preview.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  const TABS = [
    { id: 'terminal', label: 'Terminal' },
    { id: 'output', label: 'Output' },
    { id: 'problems', label: 'Problems' },
    { id: 'debug', label: 'Debug' },
    { id: 'logs', label: 'Agent logs' },
    { id: 'preview', label: 'Preview' }
  ];
  let root = null;
  let pages = {};

  function setTab(id) {
    global.SuperioX.wsStore.patch({ bottomTab: id, bottomOpen: true });
    global.SuperioX.wsLayout.saveLayout(global.SuperioX.wsStore.get().project.id, global.SuperioX.wsStore.get());
    paint();
    if (id === 'terminal') global.SuperioX.terminalPanel.focus();
    if (id === 'preview') global.SuperioX.previewPanel.refresh();
    if (id === 'logs') refreshLogs();
    if (id === 'problems') global.SuperioX.wsEditor.refreshProblems();
  }

  async function refreshLogs() {
    const project = global.SuperioX.wsStore.get().project;
    if (!project || !pages.logs) return;
    const entries = await global.SuperioX.agentStore.listActivity(project.id);
    global.SuperioX.agentLog.render(pages.logs, entries);
  }

  function paint() {
    const state = global.SuperioX.wsStore.get();
    root.hidden = !state.bottomOpen;
    root.style.height = state.bottomOpen ? state.bottomHeight + 'px' : '';
    root.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.tab === state.bottomTab);
    });
    Object.keys(pages).forEach(function (id) {
      pages[id].hidden = id !== state.bottomTab;
    });
  }

  function mount(container) {
    root = util.el('section', 'ws-bottom');
    root.setAttribute('aria-label', 'Bottom panel');
    const handle = util.el('div', 'ws-bottom__handle');
    handle.title = 'Drag to resize';
    let startY = 0;
    let startH = 0;
    function move(e) {
      const y = e.clientY || (e.touches && e.touches[0].clientY);
      const next = Math.max(120, Math.min(window.innerHeight * 0.7, startH + (startY - y)));
      global.SuperioX.wsStore.patch({ bottomHeight: next });
      root.style.height = next + 'px';
      global.SuperioX.wsEditor.layout();
    }
    function end() {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      const project = global.SuperioX.wsStore.get().project;
      if (project) global.SuperioX.wsLayout.saveLayout(project.id, global.SuperioX.wsStore.get());
    }
    handle.addEventListener('pointerdown', function (e) {
      startY = e.clientY;
      startH = root.getBoundingClientRect().height;
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
    });
    const bar = util.el('div', 'ws-bottom__bar');
    TABS.forEach(function (tab) {
      const btn = util.el('button', 'ws-bottom__tab', tab.label);
      btn.type = 'button';
      btn.dataset.tab = tab.id;
      btn.addEventListener('click', function () { setTab(tab.id); });
      bar.appendChild(btn);
    });
    const close = util.el('button', 'ws-icon-btn ws-bottom__close');
    close.type = 'button';
    close.innerHTML = util.icon('close', 14);
    close.setAttribute('aria-label', 'Hide panel');
    close.addEventListener('click', function () {
      global.SuperioX.wsStore.patch({ bottomOpen: false });
      paint();
      global.SuperioX.wsEditor.layout();
    });
    bar.appendChild(close);
    const body = util.el('div', 'ws-bottom__body');
    pages.terminal = util.el('div', 'ws-bottom__page');
    pages.output = util.el('div', 'ws-bottom__page');
    pages.problems = util.el('div', 'ws-bottom__page');
    pages.debug = util.el('div', 'ws-bottom__page');
    pages.logs = util.el('div', 'ws-bottom__page');
    pages.preview = util.el('div', 'ws-bottom__page');
    global.SuperioX.terminalPanel.mount(pages.terminal);
    global.SuperioX.outputPanel.mount(pages.output);
    global.SuperioX.problemsPanel.mount(pages.problems, {
      open: function (path, line, column) {
        global.SuperioX.wsEditor.openPath(path).then(function () {
          global.SuperioX.wsEditor.reveal(line, column);
        });
      }
    });
    global.SuperioX.debugConsole.mount(pages.debug);
    global.SuperioX.previewPanel.mount(pages.preview);
    Object.keys(pages).forEach(function (id) { body.appendChild(pages[id]); });
    root.appendChild(handle);
    root.appendChild(bar);
    root.appendChild(body);
    container.appendChild(root);
    global.SuperioX.wsBus.on('activity', refreshLogs);
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsBottom = { mount: mount, paint: paint, setTab: setTab };
})(typeof window !== 'undefined' ? window : globalThis);

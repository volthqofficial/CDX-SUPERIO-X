/**
 * CDX CODE - HYBRID mode.
 * Owns: split layout, Agent Workspace pane, Changes, splitter resize.
 * Explorer, tabs and editor come from code-ide.js. Tasks come from
 * code-agents.js. Load after code-workspace.js, before code-shell.js.
 */
(function(global) {
  'use strict';

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeModes = global.SuperioX.codeModes || {};

  global.SuperioX.codeModes.hybrid = function(ctx) {
    const state = ctx.state;
    const esc = ctx.esc;
    const fileName = ctx.fileName;
    const svgIcon = ctx.svgIcon;
    const setMessage = ctx.setMessage;
    const renderWorkspace = ctx.renderWorkspace;

    function render() {
      const ide = ctx.mode('ide');
      if (!ide) return '<p class="cdx-ws__empty">Missing mode file: code-ide.js</p>';
      const changes = state.openPaths.length ? state.openPaths.map((path) =>
        '<button type="button" class="cdx-ws__change-row' + (path === state.activePath ? ' is-active' : '') + '" data-action="open-tab" data-path="' + esc(path) + '">' +
        '<span class="cdx-ws__change-badge">M</span><span class="cdx-ws__change-name">' + esc(fileName(path)) + '</span>' +
        '<span class="cdx-ws__change-path">' + esc(path) + '</span></button>').join('')
        : '<p class="cdx-ws__empty">No open files. Open a file to see it here.</p>';
      return ide.renderLayout(
        '<div class="cdx-ws__split-wrap">' +
        '<div class="cdx-ws__split-top" style="flex-basis:' + state.split + '%">' +
        '<div class="cdx-ws__editor-area" data-role="editor-area"></div></div>' +
        '<div class="cdx-ws__splitter" role="separator" aria-label="Resize editor and agent workspace" aria-orientation="horizontal" tabindex="0"><i></i></div>' +
        '<section class="cdx-ws__agent-pane" style="flex-basis:' + (100 - state.split) + '%">' +
        '<div class="cdx-ws__pane-title"><span class="cdx-ws__pane-title-main">' + svgIcon('sparkle') + 'Agent Workspace</span>' +
        '<span class="cdx-ws__pane-status"><i></i>' + state.tasks.length + ' queued \u00B7 Runtime offline</span></div>' +
        '<div class="cdx-ws__task-list" data-role="task-list"></div>' +
        '<div class="cdx-ws__changes"><div class="cdx-ws__changes-head"><span>Changes</span><span>' + state.openPaths.length + ' open</span></div>' + changes + '</div>' +
        '<div class="cdx-ws__review-row">' +
        '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="review-changes">\u2713 Review</button>' +
        '<button type="button" class="cdx-ws__button" data-action="review-changes">\u2713 Approve</button></div>' +
        '</section></div>');
    }

    function afterRender() {
      const ide = ctx.mode('ide');
      if (ide) ide.afterRender();
      const agents = ctx.mode('agents');
      if (agents) agents.renderTasks();
    }

    async function handleAction(action) {
      if (action === 'review-changes') {
        setMessage('Change proposals and approval require an agent runtime. Nothing has been reviewed or approved.');
      } else if (action === 'resize-split') {
        state.split = Math.max(25, Math.min(82, state.split));
        renderWorkspace();
      } else return false;
      return true;
    }

    function bindEvents(host) {
      host.addEventListener('keydown', (event) => {
        const splitter = event.target.closest('.cdx-ws__splitter');
        if (!splitter || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        state.split = Math.max(25, Math.min(82, state.split + (event.key === 'ArrowUp' ? -5 : 5)));
        const top = state.host.querySelector('.cdx-ws__split-top');
        const bottom = state.host.querySelector('.cdx-ws__agent-pane');
        if (top) top.style.flexBasis = state.split + '%';
        if (bottom) bottom.style.flexBasis = (100 - state.split) + '%';
      });
      host.addEventListener('pointerdown', (event) => {
        const splitter = event.target.closest('.cdx-ws__splitter');
        if (!splitter) return;
        const area = state.host.querySelector('.cdx-ws__split-wrap');
        const bounds = area.getBoundingClientRect();
        const move = (moveEvent) => {
          const ratio = ((moveEvent.clientY - bounds.top) / bounds.height) * 100;
          state.split = Math.max(25, Math.min(82, ratio));
          const top = state.host.querySelector('.cdx-ws__split-top');
          const bottom = state.host.querySelector('.cdx-ws__agent-pane');
          if (top) top.style.flexBasis = state.split + '%';
          if (bottom) bottom.style.flexBasis = (100 - state.split) + '%';
        };
        const stop = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', stop);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', stop, { once: true });
      });
    }

    return { render, afterRender, handleAction, bindEvents };
  };
})(typeof window !== 'undefined' ? window : globalThis);

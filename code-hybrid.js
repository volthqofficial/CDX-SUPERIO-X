/**
 * CDX CODE - HYBRID mode.
 * Owns: split layout, Agent Workspace pane, real Changes, splitter resize.
 * Explorer, tabs and editor come from code-ide.js. Tasks and proposals
 * come from code-agents.js / code-engine.js. Changes shows the pending
 * agent proposal when one exists, otherwise the open files (labelled
 * as open, never as modified).
 * Load after code-workspace.js, before code-shell.js.
 */
(function(global) {
  'use strict';

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeModes = global.SuperioX.codeModes || {};

  global.SuperioX.codeModes.hybrid = function(ctx) {
    const state = ctx.state;
    const engine = ctx.engine;
    const esc = ctx.esc;
    const fileName = ctx.fileName;
    const svgIcon = ctx.svgIcon;
    const setMessage = ctx.setMessage;
    const renderWorkspace = ctx.renderWorkspace;

    function paneStatus() {
      if (state.agentRunning) return 'Running\u2026';
      if (state.proposal) return 'Proposal ready';
      const provider = engine.getProvider();
      if (provider) return provider.model;
      return state.tasks.length + ' queued \u00B7 no provider';
    }

    /* Lowest point is TILL the text bar. What was stopping it:
       the split area's own bottom edge ended way above the bar
       (layout padding from the measured composer height), so
       the splitter hit that invisible edge at ~65% and a black
       void sat under the agent window. Now the area is forced
       to end exactly at the text bar top, split is a percentage
       of that area, and max puts the splitter bottom flush
       with the bar: agent window fully lowered, no void, never
       below the bar. Upper limit stays 25%. */
    const SPLIT_MIN = 25;
    function splitGeometry(area) {
      if (!area || !state.host) return null;
      const bounds = area.getBoundingClientRect();
      if (!bounds.height) return null;
      const command = state.host.querySelector('.cdx-ws__command');
      const visibleBottom = command
        ? command.getBoundingClientRect().top : bounds.bottom;
      const visibleHeight = Math.max(1, visibleBottom - bounds.top);
      return {
        bounds,
        visibleHeight,
        maxSplit: ((visibleHeight - 18) / visibleHeight) * 100
      };
    }
    function clampSplit(value, geometry) {
      const max = geometry ? geometry.maxSplit : 96;
      return Math.max(Math.min(SPLIT_MIN, max), Math.min(max, value));
    }
    function applySplit() {
      if (!state.host) return;
      const area = state.host.querySelector('.cdx-ws__split-wrap');
      if (!area) return;
      const geometry = splitGeometry(area);
      if (!geometry) return;
      /* Force the area to end at the text bar top, whatever
         padding or flex sizing tried to cap it higher. */
      const layout = area.closest('.cdx-ws__ide-layout');
      if (layout) layout.style.paddingBottom = '0px';
      area.style.flex = '0 0 ' + geometry.visibleHeight + 'px';
      area.style.height = geometry.visibleHeight + 'px';
      state.split = clampSplit(state.split, geometry);
      const topHeight = (state.split / 100) * geometry.visibleHeight;
      const bottomHeight = Math.max(0,
        geometry.visibleHeight - topHeight - 18);
      const top = state.host.querySelector('.cdx-ws__split-top');
      const bottom = state.host.querySelector('.cdx-ws__agent-pane');
      if (top) top.style.flexBasis = topHeight + 'px';
      if (bottom) bottom.style.flexBasis = bottomHeight + 'px';
    }

    function renderChanges() {
      if (state.proposal) {
        const rows = state.proposal.edits.map((edit) => {
          const badge = edit.action === 'create' ? 'A' : edit.action === 'delete' ? 'D' : 'M';
          return '<button type="button" class="cdx-ws__change-row" data-action="toggle-panel" data-panel="diff">' +
            '<span class="cdx-ws__change-badge">' + badge + '</span>' +
            '<span class="cdx-ws__change-name">' + esc(fileName(edit.path)) + '</span>' +
            '<span class="cdx-ws__change-path">' + esc(edit.path) + '  +' + edit.added + ' -' + edit.removed + '</span></button>';
        }).join('');
        return '<div class="cdx-ws__changes"><div class="cdx-ws__changes-head"><span>Changes</span><span>' +
          state.proposal.edits.length + ' file(s)</span></div>' + rows + '</div>' +
          '<div class="cdx-ws__review-row">' +
          '<button type="button" class="cdx-ws__button" data-action="toggle-panel" data-panel="diff">Review</button>' +
          '<button type="button" class="cdx-ws__button" data-action="reject-proposal">Reject</button>' +
          '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="apply-proposal">\u2713 Approve</button></div>';
      }
      const rows = state.openPaths.length ? state.openPaths.map((path) =>
        '<button type="button" class="cdx-ws__change-row' + (path === state.activePath ? ' is-active' : '') +
        '" data-action="open-tab" data-path="' + esc(path) + '">' +
        '<span class="cdx-ws__change-badge">' + (state.dirtyPaths.has(path) ? '\u25CF' : '\u00B7') + '</span>' +
        '<span class="cdx-ws__change-name">' + esc(fileName(path)) + '</span>' +
        '<span class="cdx-ws__change-path">' + esc(path) + '</span></button>').join('')
        : '<p class="cdx-ws__empty">No open files. Open a file to see it here.</p>';
      return '<div class="cdx-ws__changes"><div class="cdx-ws__changes-head"><span>Open files</span><span>' +
        state.openPaths.length + ' open</span></div>' + rows + '</div>';
    }

    function render() {
      const ide = ctx.mode('ide');
      if (!ide) return '<p class="cdx-ws__empty">Missing mode file: code-ide.js</p>';
      return ide.renderLayout(
        '<div class="cdx-ws__split-wrap">' +
        '<div class="cdx-ws__split-top" style="flex-basis:' + Math.min(state.split, 100) + '%">' +
        '<div class="cdx-ws__editor-area" data-role="editor-area"></div></div>' +
        '<div class="cdx-ws__splitter" role="separator" aria-label="Resize editor and agent workspace" aria-orientation="horizontal" tabindex="0"><i></i></div>' +
        '<section class="cdx-ws__agent-pane" style="flex-basis:' + Math.max(0, 100 - state.split) + '%">' +
        '<div class="cdx-ws__pane-title"><span class="cdx-ws__pane-title-main">' + svgIcon('sparkle') + 'Agent Workspace</span>' +
        '<span class="cdx-ws__pane-status"><i></i>' + esc(paneStatus()) + '</span></div>' +
        '<div class="cdx-ws__task-list" data-role="task-list"></div>' +
        renderChanges() +
        '</section></div>');
    }

    function afterRender() {
      const ide = ctx.mode('ide');
      if (ide) ide.afterRender();
      const agents = ctx.mode('agents');
      if (agents) agents.renderTasks();
      applySplit();
      requestAnimationFrame(applySplit);
    }

    async function handleAction(action) {
      if (action === 'review-changes') {
        state.bottomPanel = state.bottomPanel === 'diff' ? '' : 'diff';
        renderWorkspace();
      } else if (action === 'resize-split') {
        applySplit();
        renderWorkspace();
      } else return false;
      return true;
    }

    function bindEvents(host) {
      if (!state.splitLimitBound) {
        state.splitLimitBound = true;
        global.addEventListener('resize', applySplit);
        if (global.visualViewport) global.visualViewport.addEventListener('resize', applySplit);
      }
      host.addEventListener('keydown', (event) => {
        const splitter = event.target.closest('.cdx-ws__splitter');
        if (!splitter || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        state.split += (event.key === 'ArrowUp' ? -5 : 5);
        applySplit();
      });
      host.addEventListener('pointerdown', (event) => {
        const splitter = event.target.closest('.cdx-ws__splitter');
        if (!splitter) return;
        event.preventDefault();
        const area = state.host.querySelector('.cdx-ws__split-wrap');
        const bounds = area.getBoundingClientRect();
        const geometry = splitGeometry(area);
        const visibleHeight = geometry ? geometry.visibleHeight : bounds.height;
        const workspace = state.host.querySelector('.cdx-workspace');
        if (workspace) workspace.classList.add('is-splitting');
        /* One layout update per frame, however fast the finger
           moves: unthrottled pointermove forced a full editor
           relayout per event and iOS painted stale text layers
           at the old positions (the duplicated status bar). */
        let raf = 0;
        let lastY = event.clientY;
        const apply = () => {
          raf = 0;
          state.split = ((lastY - bounds.top) / visibleHeight) * 100;
          applySplit();
        };
        const move = (moveEvent) => {
          lastY = moveEvent.clientY;
          if (!raf) raf = requestAnimationFrame(apply);
        };
        const stop = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', stop);
          window.removeEventListener('pointercancel', stop);
          if (raf) cancelAnimationFrame(raf);
          apply();
          if (workspace) workspace.classList.remove('is-splitting');
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', stop, { once: true });
        window.addEventListener('pointercancel', stop, { once: true });
      });
    }

    return { render, afterRender, handleAction, bindEvents, applySplit };
  };
})(typeof window !== 'undefined' ? window : globalThis);

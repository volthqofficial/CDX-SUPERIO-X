/**
 * CDX CODE - AGENTS mode.
 * Owns: chat screen, task queue, agent execution, proposal creation.
 * HYBRID reuses renderTasks() from here: the exact same chat.
 * Execution: code-engine runAgent() with the user's own provider.
 * No provider = tasks queue locally and say so. Never fake a run.
 * Load after code-workspace.js, before code-shell.js.
 */
(function(global) {
  'use strict';

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeModes = global.SuperioX.codeModes || {};

  global.SuperioX.codeModes.agents = function(ctx) {
    const state = ctx.state;
    const service = ctx.service;
    const engine = ctx.engine;
    const esc = ctx.esc;
    const logoSvg = ctx.logoSvg;
    const svgIcon = ctx.svgIcon;
    const setMessage = ctx.setMessage;
    const renderWorkspace = ctx.renderWorkspace;

    function taskStatus(task) {
      if (state.agentRunning && state.runningTaskId === task.id) return 'Running\u2026';
      if (state.proposal && state.proposal.taskId === task.id) return 'Proposal ready \u00B7 review in HYBRID';
      const entry = [...state.agentLog].reverse().find((item) => item.taskId === task.id && item.status);
      if (entry) return entry.status;
      return engine.getProvider() ? 'Queued' : 'Queued \u00B7 Not executed';
    }

    function renderTasks() {
      const targets = state.host.querySelectorAll('[data-role="task-list"]');
      /* One clean chat in AGENTS and HYBRID, oldest first, newest last. */
      let html = [...state.tasks].reverse().map((task) =>
        '<div class="cdx-ws__chat-message"><div class="cdx-ws__chat-bubble">' + esc(task.instruction) + '</div>' +
        '<div class="cdx-ws__chat-meta"><span>' + esc(taskStatus(task)) + '</span>' +
        '<button type="button" data-action="delete-task" data-task-id="' + esc(task.id) + '">Remove</button></div></div>'
      ).join('');
      html += state.agentLog.filter((item) => item.role === 'agent').map((item) =>
        '<div class="cdx-ws__chat-message" style="align-self:flex-start;align-items:flex-start">' +
        '<div class="cdx-ws__chat-bubble" style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(item.text) + '</div>' +
        '<div class="cdx-ws__chat-meta"><span>CDX Agent</span></div></div>'
      ).join('');
      if (state.agentRunning) {
        html += '<div class="cdx-ws__chat-message" style="align-self:flex-start;align-items:flex-start">' +
          '<div class="cdx-ws__chat-bubble">Reading the project and working\u2026</div>' +
          '<div class="cdx-ws__chat-meta"><span>Running</span>' +
          '<button type="button" data-action="cancel-agent">Cancel</button></div></div>';
      }
      if (state.proposal) {
        const added = state.proposal.edits.reduce((sum, edit) => sum + edit.added, 0);
        const removed = state.proposal.edits.reduce((sum, edit) => sum + edit.removed, 0);
        html += '<div class="cdx-ws__chat-message" style="align-self:flex-start;align-items:flex-start">' +
          '<div class="cdx-ws__chat-bubble">Proposal: ' + state.proposal.edits.length +
          ' file(s), +' + added + ' -' + removed + '. Nothing is applied until you approve.</div>' +
          '<div class="cdx-ws__chat-meta">' +
          '<button type="button" data-action="toggle-panel" data-panel="diff">Review diff</button>' +
          '<button type="button" data-action="reject-proposal">Reject</button>' +
          '<button type="button" data-action="apply-proposal">Approve</button></div></div>';
      }
      if (!html) {
        html = state.mode === 'hybrid'
          ? '<p class="cdx-ws__empty">What should we build?<br>Describe a task in the composer below.</p>' : '';
      }
      targets.forEach((target) => {
        target.innerHTML = html;
        /* AGENTS is a chat: newest at the bottom, scroll to it.
           HYBRID is a window: title, tasks, then Open files.
           Forcing it to the bottom hid the title and tasks and
           left a black-looking pane, so it stays where it is. */
        const scroller = target.closest('.cdx-ws__agents');
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
    }

    function render() {
      const addButton = '<button type="button" class="cdx-ws__round-button cdx-ws__agents-add" ' +
        'data-action="new-file" aria-label="Create a file">' + svgIcon('plus') + '</button>';
      if (!state.tasks.length && !state.agentLog.length) {
        const provider = engine.getProvider();
        return '<section class="cdx-ws__agents">' + addButton + '<div class="cdx-ws__chat-empty">' +
          logoSvg('cdx-ws__chat-logo') +
          '<h1>What should we build?</h1>' +
          '<p>' + (provider
            ? 'CDX Agent (' + esc(provider.model) + ') will read this project and propose changes for your approval.'
            : 'Describe a task below. Tap the CDX button to connect an AI provider, or tasks stay queued on this device.') + '</p>' +
          '</div><div class="cdx-ws__task-list" data-role="task-list"></div></section>';
      }
      return '<section class="cdx-ws__agents">' + addButton +
        '<div class="cdx-ws__task-list cdx-ws__chat-list" data-role="task-list"></div></section>';
    }

    async function runTask(task, instruction) {
      const provider = engine.getProvider();
      state.agentRunning = true;
      state.runningTaskId = task.id;
      state.agentAbort = new AbortController();
      const timer = setTimeout(() => state.agentAbort.abort(), 120000);
      renderWorkspace();
      try {
        const result = await engine.runAgent({
          provider,
          files: state.files,
          task: instruction,
          activePath: state.activePath,
          signal: state.agentAbort.signal
        });
        if (result.edits.length) {
          state.proposal = { taskId: task.id, summary: result.summary, edits: result.edits, at: Date.now() };
          state.agentLog.push({
            role: 'agent', taskId: task.id, status: 'Proposal ready', at: Date.now(),
            text: (result.summary || 'I prepared changes for your review.') +
              '\n\n' + result.edits.map((edit) => edit.action.toUpperCase() + ' ' + edit.path +
                '  +' + edit.added + ' -' + edit.removed).join('\n')
          });
          setMessage('Proposal ready. Review it in HYBRID.');
        } else {
          state.agentLog.push({
            role: 'agent', taskId: task.id, status: 'Answered', at: Date.now(),
            text: result.summary || '(empty answer)'
          });
          setMessage('CDX Agent answered.');
        }
      } catch (error) {
        const cancelled = error && error.name === 'AbortError';
        state.agentLog.push({
          role: 'agent', taskId: task.id, status: cancelled ? 'Cancelled' : 'Failed', at: Date.now(),
          text: cancelled ? 'Cancelled. No files were changed.'
            : 'Failed: ' + (error.message || 'provider request failed') + '\nThe task stays in your queue.'
        });
        setMessage(cancelled ? 'Agent cancelled.' : 'Agent failed. See the chat for details.');
      } finally {
        clearTimeout(timer);
        state.agentRunning = false;
        state.runningTaskId = null;
        state.agentAbort = null;
        ctx.saveAgentStore();
        renderWorkspace();
      }
    }

    async function createTask(instruction, title) {
      const task = await service.createTask(state.projectId, title || instruction.trim().slice(0, 80), instruction);
      state.tasks.unshift(task);
      const provider = engine.getProvider();
      if (state.queueMode === 'auto' && provider && !state.proposal && !state.agentRunning) {
        await runTask(task, instruction);
        return task;
      }
      renderTasks();
      if (state.mode === 'agents') renderWorkspace();
      if (state.proposal) setMessage('Task queued. Review the pending proposal first.');
      else if (state.agentRunning) setMessage('Task queued. An agent is already running.');
      else if (state.queueMode !== 'auto') setMessage('Task saved to the local queue (LOCAL mode).');
      else setMessage('Task saved to the local queue. Tap CDX to connect a provider.');
      return task;
    }

    function afterRender() {
      renderTasks();
    }

    async function handleAction(action, target) {
      if (action === 'create-task') {
        const input = state.host.querySelector('[data-role="task-instruction"]');
        if (!input || !input.value.trim()) { setMessage('Enter task instructions first.'); return; }
        const instruction = input.value.trim();
        await createTask(instruction);
        input.value = '';
      } else if (action === 'delete-task') {
        await service.deleteTask(state.projectId, target.dataset.taskId);
        state.tasks = state.tasks.filter((task) => task.id !== target.dataset.taskId);
        state.agentLog = state.agentLog.filter((item) => item.taskId !== target.dataset.taskId);
        if (state.proposal && state.proposal.taskId === target.dataset.taskId) state.proposal = null;
        ctx.saveAgentStore();
        if (state.mode === 'agents') renderWorkspace();
        else renderTasks();
      } else return false;
      return true;
    }

    function bindEvents() {}

    return { render, afterRender, handleAction, bindEvents, createTask, renderTasks };
  };
})(typeof window !== 'undefined' ? window : globalThis);

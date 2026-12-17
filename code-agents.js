/**
 * CDX CODE - AGENTS mode.
 * Owns: clean chat screen and queued-task messages.
 * HYBRID reuses renderTasks() from here for its task cards. Do not duplicate.
 * Load after code-workspace.js, before code-shell.js.
 */
(function(global) {
  'use strict';

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeModes = global.SuperioX.codeModes || {};

  global.SuperioX.codeModes.agents = function(ctx) {
    const state = ctx.state;
    const service = ctx.service;
    const esc = ctx.esc;
    const logoSvg = ctx.logoSvg;
    const setMessage = ctx.setMessage;
    const renderWorkspace = ctx.renderWorkspace;

    function renderTasks() {
      const targets = state.host.querySelectorAll('[data-role="task-list"]');
      let html;
      if (state.mode === 'agents') {
        /* Chatbot view: each queued task is one clean user message. */
        html = state.tasks.map((task) =>
          '<div class="cdx-ws__chat-message"><div class="cdx-ws__chat-bubble">' + esc(task.instruction) + '</div>' +
          '<div class="cdx-ws__chat-meta"><span>Queued \u00B7 Not executed</span>' +
          '<button type="button" data-action="delete-task" data-task-id="' + esc(task.id) + '">Remove</button></div></div>'
        ).join('');
      } else {
        /* HYBRID keeps the detailed task cards. */
        html = state.tasks.length ? state.tasks.map((task) =>
          '<article class="cdx-ws__task"><div class="cdx-ws__task-heading"><strong>' + esc(task.title) + '</strong>' +
          '<span class="cdx-ws__pill">' + esc(task.status) + '</span></div><p>' + esc(task.instruction) + '</p>' +
          '<div class="cdx-ws__task-note">Not executed \u00B7 Agent runtime is not configured.</div>' +
          '<button type="button" class="cdx-ws__text-button" data-action="delete-task" data-task-id="' + esc(task.id) + '">Remove queued task</button></article>'
        ).join('') : '<p class="cdx-ws__empty">No tasks yet. Describe a task in the composer below to queue it.</p>';
      }
      targets.forEach((target) => { target.innerHTML = html; });
    }

    function render() {
      if (!state.tasks.length) {
        return '<section class="cdx-ws__agents"><div class="cdx-ws__chat-empty">' +
          logoSvg('cdx-ws__chat-logo') +
          '<h1>What should we build?</h1>' +
          '<p>Describe a task below. It will be saved to this project queue.</p>' +
          '</div><div class="cdx-ws__task-list" data-role="task-list"></div></section>';
      }
      return '<section class="cdx-ws__agents">' +
        '<div class="cdx-ws__task-list cdx-ws__chat-list" data-role="task-list"></div></section>';
    }

    async function createTask(instruction, title) {
      const task = await service.createTask(state.projectId, title || instruction.trim().slice(0, 80), instruction);
      state.tasks.unshift(task);
      renderTasks();
      if (state.mode === 'agents') renderWorkspace();
      setMessage('Task saved to the local project queue. It has not been run.');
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
        if (state.mode === 'agents') renderWorkspace();
        else renderTasks();
      } else return false;
      return true;
    }

    function bindEvents() {}

    return { render, afterRender, handleAction, bindEvents, createTask, renderTasks };
  };
})(typeof window !== 'undefined' ? window : globalThis);

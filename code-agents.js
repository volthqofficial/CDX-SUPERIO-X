/**
 * CDX CODE - AGENTS mode.
 * Owns: agent team screen, task queue form, task cards.
 * HYBRID reuses renderTasks() from here. Do not duplicate.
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
    const svgIcon = ctx.svgIcon;
    const setMessage = ctx.setMessage;
    const renderWorkspace = ctx.renderWorkspace;

    function renderTasks() {
      const targets = state.host.querySelectorAll('[data-role="task-list"]');
      const html = state.tasks.length ? state.tasks.map((task) =>
        '<article class="cdx-ws__task"><div class="cdx-ws__task-heading"><strong>' + esc(task.title) + '</strong>' +
        '<span class="cdx-ws__pill">' + esc(task.status) + '</span></div><p>' + esc(task.instruction) + '</p>' +
        '<div class="cdx-ws__task-note">Not executed \u00B7 Agent runtime is not configured.</div>' +
        '<button type="button" class="cdx-ws__text-button" data-action="delete-task" data-task-id="' + esc(task.id) + '">Remove queued task</button></article>'
      ).join('') : '<p class="cdx-ws__empty">No tasks yet. Describe a task in the composer below to queue it.</p>';
      targets.forEach((target) => { target.innerHTML = html; });
    }

    function render() {
      const roles = [
        { icon: 'nodes', name: 'Orchestrator Agent', desc: 'Coordinates the development team', context: 'Waiting for agent runtime' },
        { icon: 'code', name: 'Frontend Agent', desc: 'Interface and user experience', context: 'No task assigned' },
        { icon: 'server', name: 'Backend Agent', desc: 'APIs, data and infrastructure', context: 'No task assigned' },
        { icon: 'shield', name: 'Security Agent', desc: 'Authentication and security review', context: 'No task assigned' },
        { icon: 'check', name: 'QA Agent', desc: 'Testing and quality assurance', context: 'No task assigned' }
      ];
      return '<section class="cdx-ws__agents"><header><div><p class="cdx-ws__eyebrow">PROJECT DEVELOPMENT TEAM</p><h1>Autonomous development</h1>' +
        '<p class="cdx-ws__agents-sub"><i></i>Runtime not configured \u00B7 ' + state.tasks.length + ' tasks queued</p></div>' +
        '<span class="cdx-ws__runtime-status">' + svgIcon('sparkle') + 'Offline</span></header>' +
        '<div class="cdx-ws__agent-cards">' + roles.map((role) =>
          '<article class="cdx-ws__agent-card"><div class="cdx-ws__agent-card-top">' +
          '<span class="cdx-ws__agent-icon">' + svgIcon(role.icon) + '</span>' +
          '<span class="cdx-ws__agent-copy"><strong>' + role.name + '</strong><small>' + role.desc + '</small></span>' +
          '<span class="cdx-ws__pill">Queued</span></div>' +
          '<div class="cdx-ws__progress" aria-hidden="true"><i></i></div>' +
          '<div class="cdx-ws__agent-context">' + esc(role.context) + '</div></article>').join('') + '</div>' +
        '<form class="cdx-ws__task-form" data-role="task-form"><h2>Queue a task</h2>' +
        '<label>Task title<input name="title" maxlength="120" required placeholder="e.g. Add account settings"></label>' +
        '<label>Instructions<textarea name="instruction" rows="4" maxlength="4000" required placeholder="Describe the outcome, constraints, and acceptance criteria."></textarea></label>' +
        '<button class="cdx-ws__button cdx-ws__button--primary" type="submit">Add to task queue</button>' +
        '<p>Queued tasks are saved in this project. They are not sent to an AI or agent. Execution, change proposals, approval, and parallel agents require a backend runtime.</p></form>' +
        '<div class="cdx-ws__tasks-heading"><h2>Recent activity</h2><span>' + state.tasks.length + ' tasks</span></div>' +
        '<div class="cdx-ws__task-list" data-role="task-list"></div></section>';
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
        renderTasks();
      } else return false;
      return true;
    }

    function bindEvents(host) {
      host.addEventListener('submit', (event) => {
        if (!event.target.matches('[data-role="task-form"]')) return;
        event.preventDefault();
        const form = event.target;
        const data = new FormData(form);
        createTask(String(data.get('instruction') || ''), String(data.get('title') || ''))
          .then(() => form.reset())
          .catch((error) => setMessage(error.message));
      });
    }

    return { render, afterRender, handleAction, bindEvents, createTask, renderTasks };
  };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * code/workspace/agent-first.js — agent list, saved tasks, and activity.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let root = null;

  async function refresh() {
    if (!root) return;
    const project = global.SuperioX.wsStore.get().project;
    if (!project) return;
    const agents = await global.SuperioX.agentStore.ensureAgents(project.id);
    const tasks = await global.SuperioX.agentStore.listTasks(project.id);
    const activity = await global.SuperioX.agentStore.listActivity(project.id);
    const cards = root.querySelector('[data-role="cards"]');
    const taskHost = root.querySelector('[data-role="tasks"]');
    const logHost = root.querySelector('[data-role="log"]');
    cards.innerHTML = '';
    agents.forEach(function (agent) { cards.appendChild(global.SuperioX.agentCard.render(agent, tasks)); });
    taskHost.innerHTML = '';
    if (!tasks.length) taskHost.appendChild(util.el('p', 'ws-empty', 'No instructions saved.'));
    tasks.slice(0, 12).forEach(function (task) {
      const row = util.el('div', 'ws-task');
      const title = util.el('div', 'ws-task__title');
      title.appendChild(util.el('strong', null, task.agentName || 'AUTO'));
      title.appendChild(util.el('span', 'ws-task__status', task.status === 'cancelled' ? 'Cancelled' : 'Saved'));
      row.appendChild(title);
      row.appendChild(util.el('p', 'ws-task__text', task.instruction));
      row.appendChild(util.el('p', 'ws-task__note', task.note));
      if (task.status !== 'cancelled') {
        const cancel = util.el('button', 'ws-btn ws-btn--ghost', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', async function () {
          await global.SuperioX.agentStore.cancelTask(project.id, task.id);
          refresh();
        });
        row.appendChild(cancel);
      }
      taskHost.appendChild(row);
    });
    global.SuperioX.agentLog.render(logHost, activity);
  }

  function mount(container) {
    root = util.el('div', 'ws-agents');
    const head = util.el('div', 'ws-agents__head');
    head.appendChild(util.el('h2', 'ws-agents__title', 'Agents'));
    const review = util.el('button', 'ws-btn ws-btn--ghost', 'Review changes');
    review.type = 'button';
    review.addEventListener('click', function () { global.SuperioX.approvalDialog.open(); });
    head.appendChild(review);
    root.appendChild(head);
    root.appendChild(util.el('p', 'ws-agents__lead', 'These records live with the project. They stay idle because no model provider is connected.'));
    const grid = util.el('div', 'ws-agents__grid');
    grid.dataset.role = 'cards';
    root.appendChild(grid);
    root.appendChild(util.el('h3', 'ws-kicker', 'Instructions'));
    const tasks = util.el('div', 'ws-agents__tasks');
    tasks.dataset.role = 'tasks';
    root.appendChild(tasks);
    root.appendChild(util.el('h3', 'ws-kicker', 'Activity'));
    const log = util.el('div');
    log.dataset.role = 'log';
    root.appendChild(log);
    container.appendChild(root);
    global.SuperioX.wsBus.on('agents:refresh', refresh);
    global.SuperioX.wsBus.on('task:saved', refresh);
    global.SuperioX.wsBus.on('activity', refresh);
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsAgents = { mount: mount, refresh: refresh };
})(typeof window !== 'undefined' ? window : globalThis);

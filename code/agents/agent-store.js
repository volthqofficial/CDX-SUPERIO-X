/**
 * code/agents/agent-store.js
 * Local agent records and saved instructions.
 * Status stays idle. Nothing here calls a model.
 */
(function (global) {
  'use strict';

  const vfs = function () { return global.SuperioX.vfs; };
  const bus = function () { return global.SuperioX.wsBus; };

  const ROLES = [
    { role: 'orchestrator', name: 'Orchestrator', description: 'Would coordinate work once a model provider is connected.' },
    { role: 'frontend', name: 'Frontend', description: 'Interface work. No provider is connected, so this agent cannot edit files.' },
    { role: 'backend', name: 'Backend', description: 'Application logic. Instructions are stored on this device only.' },
    { role: 'security', name: 'Security', description: 'Review notes only. This does not scan the project.' },
    { role: 'qa', name: 'QA', description: 'Checks you ask for. Tests are not run from here.' }
  ];

  const STATUSES = ['idle', 'thinking', 'running', 'waiting', 'completed', 'failed', 'cancelled'];

  function now() { return new Date().toISOString(); }

  function makeId(prefix) {
    const model = global.SuperioX.codeModel;
    if (model && model.generateId) return model.generateId(prefix);
    return prefix + '_' + Date.now().toString(36);
  }

  async function listAgents(projectId) {
    const all = await vfs().getAll(vfs().STORES.AGENTS);
    return all.filter(function (a) { return a.projectId === projectId; })
      .sort(function (a, b) { return a.order - b.order; });
  }

  async function ensureAgents(projectId) {
    const existing = await listAgents(projectId);
    if (existing.length) return existing;
    const created = ROLES.map(function (role, index) {
      return {
        id: makeId('agt'),
        projectId: projectId,
        role: role.role,
        name: role.name,
        description: role.description,
        status: 'idle',
        task: '',
        order: index,
        createdAt: now(),
        updatedAt: now()
      };
    });
    await vfs().putMany(vfs().STORES.AGENTS, created);
    return created;
  }

  async function listTasks(projectId) {
    const all = await vfs().getAll(vfs().STORES.TASKS);
    return all.filter(function (t) { return t.projectId === projectId; })
      .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
  }

  async function listActivity(projectId) {
    const all = await vfs().getAll(vfs().STORES.ACTIVITY);
    return all.filter(function (t) { return t.projectId === projectId; })
      .sort(function (a, b) { return a.at < b.at ? 1 : -1; })
      .slice(0, 80);
  }

  async function log(projectId, message, extra) {
    const entry = Object.assign({
      id: makeId('log'),
      projectId: projectId,
      message: message,
      at: now(),
      level: 'info'
    }, extra || {});
    await vfs().put(vfs().STORES.ACTIVITY, entry);
    bus().emit('activity', entry);
    return entry;
  }

  async function saveInstruction(projectId, input) {
    const task = {
      id: makeId('task'),
      projectId: projectId,
      agentId: input.agentId || null,
      agentName: input.agentName || 'AUTO',
      instruction: String(input.instruction || '').slice(0, 8000),
      thinking: input.thinking || 'medium',
      attachments: input.attachments || [],
      context: input.context || {},
      status: 'saved',
      note: 'Saved on this device. No model provider is connected, so this was not executed.',
      createdAt: now(),
      updatedAt: now()
    };
    await vfs().put(vfs().STORES.TASKS, task);
    await log(projectId, 'Instruction saved for ' + task.agentName + '. Not executed.', { taskId: task.id, level: 'info' });
    bus().emit('task:saved', task);
    return task;
  }

  async function cancelTask(projectId, taskId) {
    const all = await listTasks(projectId);
    const task = all.find(function (t) { return t.id === taskId; });
    if (!task) return null;
    task.status = 'cancelled';
    task.updatedAt = now();
    task.note = 'Cancelled before execution. Nothing was sent to a model.';
    await vfs().put(vfs().STORES.TASKS, task);
    await log(projectId, 'Cancelled a saved instruction.', { taskId: task.id });
    bus().emit('task:saved', task);
    return task;
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.agentStore = {
    ROLES: ROLES,
    STATUSES: STATUSES,
    listAgents: listAgents,
    ensureAgents: ensureAgents,
    listTasks: listTasks,
    listActivity: listActivity,
    log: log,
    saveInstruction: saveInstruction,
    cancelTask: cancelTask
  };
})(typeof window !== 'undefined' ? window : globalThis);

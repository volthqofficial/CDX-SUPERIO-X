'use strict';

const assert = require('node:assert/strict');
const { beforeEach, test } = require('node:test');
const codeModel = require('./code-model.js');

const projects = new Map();
const codeDb = {
  STORES: { PROJECTS: 'projects' },
  get: async (_store, id) => projects.get(id) || null,
  put: async (_store, project) => {
    projects.set(project.id, structuredClone(project));
    return project.id;
  },
  remove: async (_store, id) => projects.delete(id),
  getAll: async () => Array.from(projects.values())
};

global.SuperioX = { codeModel, codeDb };
const service = require('./code-service.js');

beforeEach(() => projects.clear());

test('project files persist through edit, move, duplicate, and delete operations', async () => {
  const project = await service.createProject({ name: 'File operations' });
  await service.createFile(project.id, 'src/lib/index.js', 'file');
  await service.saveFile(project.id, 'src/lib/index.js', 'export const answer = 42;');

  assert.deepEqual((await service.listFiles(project.id)).map((file) => file.path), [
    'src', 'src/lib', 'src/lib/index.js'
  ]);

  await service.renameFile(project.id, 'src/lib', 'packages/core');
  await service.duplicateFile(project.id, 'packages/core', 'backup/core');

  const files = await service.listFiles(project.id);
  assert.equal(files.find((file) => file.path === 'packages/core/index.js').content, 'export const answer = 42;');
  assert.equal(files.find((file) => file.path === 'backup/core/index.js').content, 'export const answer = 42;');

  await service.deleteFile(project.id, 'backup');
  assert.equal((await service.listFiles(project.id)).some((file) => file.path.startsWith('backup/')), false);
});

test('rejects unsafe paths, conflicting paths, and non-file writes', async () => {
  const project = await service.createProject({ name: 'Path validation' });
  await assert.rejects(service.createFile(project.id, '../outside.txt'), /Invalid project path/);
  await assert.rejects(service.createFile(project.id, '/absolute.txt'), /relative/);
  await service.createFile(project.id, 'README.md', 'file');
  await assert.rejects(service.createFile(project.id, 'README.md/child.txt'), /file already occupies/);
  await assert.rejects(service.saveFile(project.id, 'missing.txt', 'nope'), /File not found/);
});

test('agent instructions are saved as assigned queued notes without claiming execution', async () => {
  const project = await service.createProject({ name: 'Task queue' });
  const task = await service.createTask(project.id, 'Review layout', 'Check the mobile navigation.', 'frontend');
  assert.equal(task.status, 'queued');
  assert.equal(task.runtime, 'unavailable');
  assert.equal(task.assignedAgent, 'frontend');
  assert.equal((await service.listTasks(project.id))[0].id, task.id);
  assert.equal((await service.listWorkspaceActivity(project.id))[0].action, 'Task queued');

  await assert.rejects(service.createTask(project.id, '', 'Missing title'), /task title/);
  await service.deleteTask(project.id, task.id);
  assert.deepEqual(await service.listTasks(project.id), []);
});

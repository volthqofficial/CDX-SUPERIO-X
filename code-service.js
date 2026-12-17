/**
 * code-service.js — business layer for CODE.
 *
 * The single interface the UI uses to read/write project data. Ensures
 * validation, timestamps, events, and consistent async semantics.
 * The UI must never touch IndexedDB directly.
 */
(function(global) {
  'use strict';
  
  const model = global.SuperioX.codeModel;
  const db = global.SuperioX.codeDb;
  
  const listeners = new Set();
  
  function emit(type, detail) {
    for (const fn of Array.from(listeners)) {
      try { fn(type, detail); } catch (err) {
        if (global.console) console.error('[code-service] listener failed', err);
      }
    }
  }
  
  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  
  async function listProjects(options) {
    options = options || {};
    const all = await db.getAll(db.STORES.PROJECTS);
    const filtered = all.filter((p) => (options.includeArchived ? true : !p.archived));
    filtered.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return filtered;
  }
  
  async function listArchived() {
    const all = await db.getAll(db.STORES.PROJECTS);
    return all.filter((p) => p.archived === true);
  }
  
  async function getProject(id) {
    if (typeof id !== 'string' || !id) throw new Error('Project id is required.');
    return db.get(db.STORES.PROJECTS, id);
  }
  
  async function createProject(input) {
    const project = model.createProject(input || {});
    const check = model.validateProject(project);
    if (!check.ok) throw new Error('Refusing to persist invalid project: ' + check.reason);
    await db.put(db.STORES.PROJECTS, project);
    emit('project-created', project);
    return project;
  }
  
  async function renameProject(id, name) {
    const check = model.validateName(name);
    if (!check.ok) throw new Error(check.reason);
    const existing = await getProject(id);
    if (!existing) throw new Error('Project not found.');
    const updated = { ...existing, name: check.normalized, updatedAt: model.nowIso() };
    await db.put(db.STORES.PROJECTS, updated);
    emit('project-updated', updated);
    return updated;
  }
  
  async function updateCover(id, payload) {
    const check = model.validateCoverPayload(payload);
    if (!check.ok) throw new Error(check.reason);
    const existing = await getProject(id);
    if (!existing) throw new Error('Project not found.');
    const ts = model.nowIso();
    const updated = {
      ...existing,
      cover: {
        source: payload.source,
        data: payload.data || null,
        mime: payload.mime || null,
        updatedAt: ts
      },
      updatedAt: ts
    };
    await db.put(db.STORES.PROJECTS, updated);
    emit('project-updated', updated);
    return updated;
  }
  
  async function duplicateProject(id) {
    const existing = await getProject(id);
    if (!existing) throw new Error('Project not found.');
    const ts = model.nowIso();
    const copy = JSON.parse(JSON.stringify(existing));
    copy.id = model.generateId('prj');
    copy.name = existing.name + ' (copy)';
    copy.createdAt = ts;
    copy.updatedAt = ts;
    copy.archived = false;
    copy.cover = existing.cover ? { ...existing.cover } : { source: 'automatic', data: null, mime: null, updatedAt: null };
    copy.metadata = existing.metadata ? { ...existing.metadata } : {};
    const check = model.validateProject(copy);
    if (!check.ok) throw new Error('Refusing to persist invalid duplicate: ' + check.reason);
    await db.put(db.STORES.PROJECTS, copy);
    emit('project-created', copy);
    return copy;
  }
  
  async function archiveProject(id) {
    const existing = await getProject(id);
    if (!existing) throw new Error('Project not found.');
    const updated = { ...existing, archived: true, updatedAt: model.nowIso() };
    await db.put(db.STORES.PROJECTS, updated);
    emit('project-archived', updated);
    return updated;
  }
  
  async function restoreProject(id) {
    const existing = await getProject(id);
    if (!existing) throw new Error('Project not found.');
    const updated = { ...existing, archived: false, updatedAt: model.nowIso() };
    await db.put(db.STORES.PROJECTS, updated);
    emit('project-restored', updated);
    return updated;
  }
  
  async function deleteProject(id) {
    const existing = await getProject(id);
    if (!existing) throw new Error('Project not found.');
    await db.remove(db.STORES.PROJECTS, id);
    emit('project-deleted', { id });
    return true;
  }
  
  async function updateStatus(id, status) {
    if (model.PROJECT_STATUSES.indexOf(status) === -1) throw new Error('Invalid status.');
    const existing = await getProject(id);
    if (!existing) throw new Error('Project not found.');
    const updated = { ...existing, status, updatedAt: model.nowIso() };
    await db.put(db.STORES.PROJECTS, updated);
    emit('project-updated', updated);
    return updated;
  }

  function normalizePath(path) {
    if (typeof path !== 'string') throw new Error('A file path is required.');
    if (path.startsWith('/') || path.startsWith('\\')) throw new Error('Project paths must be relative.');
    const normalized = path.replace(/\\/g, '/').replace(/\/+$/g, '');
    const segments = normalized.split('/');
    if (!normalized || normalized.length > 240 || segments.some((part) =>
      !part || part === '.' || part === '..' || /[\x00-\x1f\x7f]/.test(part)
    )) throw new Error('Invalid project path.');
    return normalized;
  }

  function ensureParentFolders(files, path) {
    const segments = path.split('/');
    segments.pop();
    let parent = '';
    for (const segment of segments) {
      parent = parent ? parent + '/' + segment : segment;
      if (!files.some((file) => file.path === parent)) {
        files.push({ path: parent, kind: 'folder', content: '', updatedAt: model.nowIso() });
      }
    }
  }

  async function getWorkspaceProject(id) {
    const project = await getProject(id);
    if (!project) throw new Error('Project not found.');
    project.metadata = project.metadata && typeof project.metadata === 'object' ? project.metadata : {};
    project.metadata.workspace = project.metadata.workspace && typeof project.metadata.workspace === 'object'
      ? project.metadata.workspace : { files: [], tasks: [] };
    project.metadata.workspace.files = Array.isArray(project.metadata.workspace.files)
      ? project.metadata.workspace.files : [];
    project.metadata.workspace.tasks = Array.isArray(project.metadata.workspace.tasks)
      ? project.metadata.workspace.tasks : [];
    project.metadata.workspace.activity = Array.isArray(project.metadata.workspace.activity)
      ? project.metadata.workspace.activity : [];
    return project;
  }

  async function persistWorkspace(project, type, detail) {
    project.updatedAt = model.nowIso();
    const workspace = project.metadata.workspace;
    const label = detail.path || detail.to || detail.from || detail.taskId || 'Project';
    const action = {
      'workspace-file-created': 'File created',
      'workspace-file-saved': 'File updated',
      'workspace-file-renamed': 'Path moved',
      'workspace-file-deleted': 'Path deleted',
      'workspace-task-created': 'Task queued',
      'workspace-task-deleted': 'Task removed'
    }[type] || 'Workspace updated';
    workspace.activity.unshift({
      id: model.generateId('activity'),
      action,
      target: label,
      createdAt: project.updatedAt
    });
    workspace.activity = workspace.activity.slice(0, 50);
    await db.put(db.STORES.PROJECTS, project);
    emit(type || 'workspace-updated', { projectId: project.id, ...detail });
    return workspace;
  }

  async function listFiles(projectId) {
    const project = await getWorkspaceProject(projectId);
    return project.metadata.workspace.files.slice().sort((a, b) =>
      a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' })
    );
  }

  async function createFile(projectId, path, kind) {
    const safePath = normalizePath(path);
    const type = kind === 'folder' ? 'folder' : 'file';
    const project = await getWorkspaceProject(projectId);
    const files = project.metadata.workspace.files;
    if (files.some((file) => file.path === safePath || file.path.startsWith(safePath + '/'))) {
      throw new Error('That path already exists.');
    }
    if (files.some((file) => file.kind === 'file' && safePath.startsWith(file.path + '/'))) {
      throw new Error('A file already occupies part of that path.');
    }
    ensureParentFolders(files, safePath);
    const entry = { path: safePath, kind: type, content: '', updatedAt: model.nowIso() };
    files.push(entry);
    await persistWorkspace(project, 'workspace-file-created', { path: safePath, kind: type });
    return entry;
  }

  async function saveFile(projectId, path, content) {
    const safePath = normalizePath(path);
    if (typeof content !== 'string') throw new Error('File content must be text.');
    if (content.length > 1024 * 1024) throw new Error('Files are limited to 1 MB in browser storage.');
    const project = await getWorkspaceProject(projectId);
    const file = project.metadata.workspace.files.find((item) => item.path === safePath && item.kind === 'file');
    if (!file) throw new Error('File not found.');
    file.content = content;
    file.updatedAt = model.nowIso();
    await persistWorkspace(project, 'workspace-file-saved', { path: safePath });
    return file;
  }

  async function renameFile(projectId, oldPath, newPath) {
    const from = normalizePath(oldPath);
    const to = normalizePath(newPath);
    const project = await getWorkspaceProject(projectId);
    const files = project.metadata.workspace.files;
    const target = files.find((item) => item.path === from);
    if (!target) throw new Error('File or folder not found.');
    if (to.startsWith(from + '/')) throw new Error('A folder cannot be moved inside itself.');
    if (files.some((item) => item.path === to || item.path.startsWith(to + '/'))) {
      throw new Error('The destination already exists.');
    }
    if (files.some((item) => item.kind === 'file' && to.startsWith(item.path + '/'))) {
      throw new Error('A file already occupies part of that path.');
    }
    ensureParentFolders(files, to);
    for (const item of files) {
      if (item.path === from || item.path.startsWith(from + '/')) {
        item.path = to + item.path.slice(from.length);
        item.updatedAt = model.nowIso();
      }
    }
    await persistWorkspace(project, 'workspace-file-renamed', { from, to });
  }

  async function duplicateFile(projectId, path, newPath) {
    const from = normalizePath(path);
    const to = normalizePath(newPath);
    const project = await getWorkspaceProject(projectId);
    const files = project.metadata.workspace.files;
    const source = files.filter((item) => item.path === from || item.path.startsWith(from + '/'));
    if (!source.length) throw new Error('File or folder not found.');
    if (files.some((item) => item.path === to || item.path.startsWith(to + '/') ||
        (item.kind === 'file' && to.startsWith(item.path + '/')))) {
      throw new Error('The destination already exists or conflicts with another path.');
    }
    if (source[0].kind === 'file' && source.length !== 1) throw new Error('Invalid project file structure.');
    ensureParentFolders(files, to);
    const copies = source.map((item) => ({
      ...item,
      path: to + item.path.slice(from.length),
      updatedAt: model.nowIso()
    }));
    files.push(...copies);
    await persistWorkspace(project, 'workspace-file-created', { path: to, kind: source[0].kind });
    return copies;
  }

  async function deleteFile(projectId, path) {
    const safePath = normalizePath(path);
    const project = await getWorkspaceProject(projectId);
    const files = project.metadata.workspace.files;
    const kept = files.filter((item) => item.path !== safePath && !item.path.startsWith(safePath + '/'));
    if (kept.length === files.length) throw new Error('File or folder not found.');
    project.metadata.workspace.files = kept;
    await persistWorkspace(project, 'workspace-file-deleted', { path: safePath });
  }

  async function listTasks(projectId) {
    const project = await getWorkspaceProject(projectId);
    return project.metadata.workspace.tasks.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function listWorkspaceActivity(projectId) {
    const project = await getWorkspaceProject(projectId);
    return project.metadata.workspace.activity.slice();
  }

  async function createTask(projectId, title, instruction, agentRole) {
    const taskTitle = typeof title === 'string' ? title.trim() : '';
    const taskInstruction = typeof instruction === 'string' ? instruction.trim() : '';
    if (!taskTitle || taskTitle.length > 120) throw new Error('Enter a task title (up to 120 characters).');
    if (!taskInstruction || taskInstruction.length > 4000) throw new Error('Enter task instructions (up to 4,000 characters).');
    if (agentRole != null && (typeof agentRole !== 'string' || agentRole.length > 80)) {
      throw new Error('Invalid agent role.');
    }
    const project = await getWorkspaceProject(projectId);
    const task = {
      id: model.generateId('task'),
      title: taskTitle,
      instruction: taskInstruction,
      assignedAgent: agentRole || '',
      status: 'queued',
      runtime: 'unavailable',
      createdAt: model.nowIso()
    };
    project.metadata.workspace.tasks.push(task);
    await persistWorkspace(project, 'workspace-task-created', { taskId: task.id });
    return task;
  }

  async function deleteTask(projectId, taskId) {
    const project = await getWorkspaceProject(projectId);
    const tasks = project.metadata.workspace.tasks;
    const remaining = tasks.filter((task) => task.id !== taskId);
    if (remaining.length === tasks.length) throw new Error('Task not found.');
    project.metadata.workspace.tasks = remaining;
    await persistWorkspace(project, 'workspace-task-deleted', { taskId });
  }
  
  const API = {
    subscribe,
    listProjects,
    listArchived,
    getProject,
    createProject,
    renameProject,
    updateCover,
    duplicateProject,
    archiveProject,
    restoreProject,
    deleteProject,
    updateStatus,
    listFiles,
    createFile,
    saveFile,
    renameFile,
    duplicateFile,
    deleteFile,
    listTasks,
    listWorkspaceActivity,
    createTask,
    deleteTask
  };
  
  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeService = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
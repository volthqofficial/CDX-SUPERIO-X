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
  
  async function touchProject(id) {
    const existing = await getProject(id);
    if (!existing) return null;
    const updated = { ...existing, updatedAt: model.nowIso() };
    await db.put(db.STORES.PROJECTS, updated);
    emit('project-updated', updated);
    return updated;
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
    touchProject,
    updateStatus
  };
  
  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeService = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
/**
 * code-model.js — CODE data language for SUPERIO-X / CDX.
 *
 * Defines the canonical Project model, cover metadata, statuses, name
 * validation, and ID generation. Pure, dependency-free, usable from
 * Home now and Workspace / Editor / Agent later.
 */
(function(global) {
  'use strict';
  
  const SCHEMA_VERSION = 1;
  const PROJECT_STATUSES = Object.freeze(['active', 'draft', 'completed']);
  const COVER_SOURCES = Object.freeze(['automatic', 'manual', 'custom']);
  const DEFAULT_STATUS = 'draft';
  const NAME_MIN = 1;
  const NAME_MAX = 120;
  const COVER_MAX_BYTES = 5 * 1024 * 1024;
  const ALLOWED_COVER_TYPES = Object.freeze([
    'image/png', 'image/jpeg', 'image/webp', 'image/gif'
  ]);
  
  function nowIso() {
    return new Date().toISOString();
  }
  
  function generateId(prefix) {
    prefix = prefix || 'prj';
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return prefix + '_' + crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let hex = '';
    for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
    return prefix + '_' + hex;
  }
  
  function validateName(name) {
    if (typeof name !== 'string') return { ok: false, reason: 'Project name must be text.' };
    const trimmed = name.trim();
    if (trimmed.length < NAME_MIN) return { ok: false, reason: 'Project name cannot be empty.' };
    if (trimmed.length > NAME_MAX) return { ok: false, reason: 'Project name is too long (max ' + NAME_MAX + ' characters).' };
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(trimmed)) {
      return { ok: false, reason: 'Project name contains invalid characters.' };
    }
    return { ok: true, normalized: trimmed };
  }
  
  function validateCoverPayload(payload) {
    if (!payload) return { ok: true };
    if (typeof payload.source !== 'string' || COVER_SOURCES.indexOf(payload.source) === -1) {
      return { ok: false, reason: 'Invalid cover source.' };
    }
    if (payload.source === 'custom') {
      if (!payload.data) return { ok: false, reason: 'Custom cover requires image data.' };
      if (payload.size && payload.size > COVER_MAX_BYTES) {
        return { ok: false, reason: 'Cover image exceeds the 5 MB limit.' };
      }
      if (payload.mime && ALLOWED_COVER_TYPES.indexOf(payload.mime) === -1) {
        return { ok: false, reason: 'Unsupported cover image type.' };
      }
    }
    return { ok: true };
  }
  
  function normalizeStatus(status) {
    return PROJECT_STATUSES.indexOf(status) !== -1 ? status : DEFAULT_STATUS;
  }
  
  function createProject(input) {
    input = input || {};
    const nameCheck = validateName(input.name || '');
    if (!nameCheck.ok) {
      const err = new Error(nameCheck.reason);
      err.code = 'INVALID_NAME';
      throw err;
    }
    const ts = nowIso();
    return {
      schemaVersion: SCHEMA_VERSION,
      id: generateId('prj'),
      name: nameCheck.normalized,
      type: typeof input.type === 'string' ? input.type : 'blank',
      status: normalizeStatus(input.status),
      archived: false,
      createdAt: ts,
      updatedAt: ts,
      cover: {
        source: 'automatic',
        data: null,
        mime: null,
        updatedAt: null
      },
      metadata: (input.metadata && typeof input.metadata === 'object') ? { ...input.metadata } : {}
    };
  }
  
  function validateProject(project) {
    if (!project || typeof project !== 'object') return { ok: false, reason: 'Project must be an object.' };
    if (typeof project.id !== 'string' || !project.id) return { ok: false, reason: 'Project is missing an id.' };
    if (typeof project.name !== 'string') return { ok: false, reason: 'Project is missing a name.' };
    if (PROJECT_STATUSES.indexOf(project.status) === -1) return { ok: false, reason: 'Project has an invalid status.' };
    if (!project.cover || typeof project.cover !== 'object') return { ok: false, reason: 'Project is missing cover metadata.' };
    if (COVER_SOURCES.indexOf(project.cover.source) === -1) return { ok: false, reason: 'Project has an invalid cover source.' };
    if (typeof project.createdAt !== 'string' || typeof project.updatedAt !== 'string') {
      return { ok: false, reason: 'Project has invalid timestamps.' };
    }
    return { ok: true };
  }
  
  const API = {
    SCHEMA_VERSION,
    PROJECT_STATUSES,
    COVER_SOURCES,
    DEFAULT_STATUS,
    NAME_MIN,
    NAME_MAX,
    COVER_MAX_BYTES,
    ALLOWED_COVER_TYPES,
    nowIso,
    generateId,
    validateName,
    validateCoverPayload,
    normalizeStatus,
    createProject,
    validateProject
  };
  
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else {
    global.SuperioX = global.SuperioX || {};
    global.SuperioX.codeModel = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
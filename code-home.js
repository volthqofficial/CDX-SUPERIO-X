/**
 * code-home.js — CODE Home view controller for SUPERIO-X / CDX.
 */
(function (global) {
  'use strict';

  const model = global.SuperioX.codeModel;
  const service = global.SuperioX.codeService;
  const CodeMasonry = global.SuperioX.CodeMasonry;
  const CodeMenu = global.SuperioX.CodeMenu;

  const state = {
    mounted: false,
    rootEl: null,
    masonry: null,
    projects: [],
    unsubService: null,
    longPressTimer: null,
    longPressFired: false,
    toastTimer: null,
    searchQuery: '',
    workspaceHost: null
  };

  // ---------- helpers ----------
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  }

  function formatRelative(iso) {
    if (!iso) return '';
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return '';
    const diff = Date.now() - t;
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'Just now';
    if (min < 60) return min + ' min ago';
    const hrs = Math.floor(min / 60);
    if (hrs < 24) return hrs + ' h ago';
    const days = Math.floor(hrs / 24);
    if (days < 7) return days + ' d ago';
    try { return new Date(t).toLocaleDateString(); } catch (_e) { return ''; }
  }

  function getGreeting() {
    const hour = new Date().getHours();
    const lang = navigator.language || 'en';
    let greeting = 'GOOD EVENING';
    
    if (hour < 12) greeting = 'GOOD MORNING';
    else if (hour < 18) greeting = 'GOOD AFTERNOON';

    if (lang.startsWith('es')) {
      if (hour < 12) greeting = 'BUENOS DÍAS';
      else if (hour < 18) greeting = 'BUENAS TARDES';
      else greeting = 'BUENAS NOCHES';
      return greeting + ' ¿QUÉ VAMOS A CONSTRUIR HOY?';
    }
    
    return greeting + ' WHAT ARE WE BUILDING TODAY?';
  }

  function toast(message) {
    if (!state.rootEl) return;
    let el = state.rootEl.querySelector('.code-toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'code-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      state.rootEl.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('code-toast--visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.classList.remove('code-toast--visible');
    }, 2400);
  }

  // ---------- DOM construction ----------
  function buildShell() {
    const root = document.createElement('div');
    root.className = 'code-home';

    root.innerHTML = [
      '<header class="code-home__header">',
        '<div class="code-home__heading">',
          '<h1 class="code-home__title">' + esc(getGreeting()) + '</h1>',
        '</div>',
      '</header>',
      '<div class="code-home__search-wrapper">',
        '<div class="code-home__search">',
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
            '<circle cx="11" cy="11" r="7"/><line x1="16.65" y1="16.65" x2="21" y2="21"/>',
          '</svg>',
          '<input type="search" class="code-home__search-input" placeholder="SEARCH CODES, AI, AGENTS ETC" aria-label="Search codes, AI, agents" autocomplete="off" spellcheck="false">',
        '</div>',
      '</div>',
      '<section class="code-home__grid" aria-label="Project collection" role="region" tabindex="-1"></section>',
      /* NUEVO FAB (Oculto por defecto, se muestra cuando hay proyectos) */
      '<button type="button" class="code-fab" data-action="create" aria-label="Create project" style="display: none;">',
        '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
      '</button>',
      '<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden data-role="cover-input">'
    ].join('');

    state.rootEl = root;
    return root;
  }

  function buildCard(project) {
    const card = document.createElement('article');
    card.className = 'code-card';
    card.dataset.projectId = project.id;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', 'Open project ' + project.name);

    const hasCustom = project.cover && project.cover.source === 'custom' && project.cover.data;
    const coverClass = 'code-card__cover' + (hasCustom ? ' code-card__cover--custom' : ' code-card__cover--placeholder');

    let coverInner;
    if (hasCustom) {
      coverInner = '<img class="code-card__cover-img" src="' + esc(project.cover.data) + '" alt="" loading="lazy" decoding="async">';
    } else {
      const initial = (project.name || '?').trim().charAt(0).toUpperCase() || '?';
      coverInner = '<div class="code-card__cover-placeholder"><span aria-hidden="true">' + esc(initial) + '</span></div>';
    }

    const status = project.status || 'draft';
    const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);

    card.innerHTML = [
      '<div class="' + coverClass + '">' + coverInner + '</div>',
      '<div class="code-card__body">',
        '<div class="code-card__row">',
          '<h3 class="code-card__name" title="' + esc(project.name) + '">' + esc(project.name) + '</h3>',
          '<button type="button" class="code-card__menu-btn" data-action="menu" aria-label="Project actions" aria-haspopup="menu">',
            '<span aria-hidden="true">\u2022\u2022\u2022</span>',
          '</button>',
        '</div>',
        '<div class="code-card__meta">',
          '<span class="code-badge code-badge--' + esc(status) + '">' + esc(statusLabel) + '</span>',
          '<span class="code-card__updated">' + esc(formatRelative(project.updatedAt)) + '</span>',
        '</div>',
      '</div>'
    ].join('');

    const img = card.querySelector('.code-card__cover-img');
    if (img) {
      img.addEventListener('error', () => {
        img.parentElement.classList.remove('code-card__cover--custom');
        img.parentElement.classList.add('code-card__cover--placeholder');
        img.parentElement.innerHTML = '<div class="code-card__cover-placeholder"><span aria-hidden="true">' +
          esc((project.name || '?').charAt(0).toUpperCase()) + '</span></div>';
      });
    }

    return card;
  }

  function renderProjects() {
    if (!state.rootEl) return;
    const grid = state.rootEl.querySelector('.code-home__grid');
    const fab = state.rootEl.querySelector('.code-fab');
    if (!grid) return;

    // Limpiar Masonry anterior si existe para evitar conflictos
    if (state.masonry) {
      state.masonry.destroy();
      state.masonry = null;
    }
    grid.innerHTML = '';

    let filteredProjects = state.projects;
    if (state.searchQuery) {
      const q = state.searchQuery.toLowerCase();
      filteredProjects = state.projects.filter(p => 
        (p.name || '').toLowerCase().includes(q)
      );
    }

    if (!filteredProjects.length) {
      renderEmptyState(grid);
      if (fab) fab.style.display = 'none'; // Ocultar FAB si no hay proyectos
      return;
    }

    // Mostrar FAB si hay proyectos
    if (fab) fab.style.display = 'flex';

    state.masonry = new CodeMasonry(grid);
    state.masonry.observeResize();

    const cards = filteredProjects.map(buildCard);
    
    // DOBLE requestAnimationFrame: Asegura que el DOM se pinte antes de que 
    // Masonry mida las alturas. Esto soluciona el problema de que las tarjetas "desaparezcan".
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (state.masonry) state.masonry.scheduleLayout(cards);
      });
    });
  }

  function renderEmptyState(grid) {
    grid.innerHTML = [
      '<div class="code-glass-card">',
        '<div class="code-home__empty">',
          '<svg viewBox="0 0 96 96" width="64" height="64" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
            '<rect x="12" y="24" width="72" height="56" rx="6"/>',
            '<path d="M12 40h72"/>',
            '<circle cx="20" cy="32" r="1.4"/>',
            '<circle cx="26" cy="32" r="1.4"/>',
            '<circle cx="32" cy="32" r="1.4"/>',
            '<path d="M32 58h32"/>',
            '<path d="M32 66h22"/>',
          '</svg>',
          '<h2 class="code-home__empty-title">No projects yet</h2>',
          '<p class="code-home__empty-text">Create your first project to start building.</p>',
          '<button type="button" class="code-home__btn code-home__btn--primary" data-action="create">Create a project</button>',
        '</div>',
      '</div>'
    ].join('');
  }

  // ---------- dialogs ----------
  function openCreateDialog() {
    const dlg = buildModal({
      title: 'New project',
      body: [
        '<label class="code-form-field">',
          '<span class="code-form-label">Project name</span>',
          '<input type="text" class="code-form-input" name="name" maxlength="' + model.NAME_MAX + '" autocomplete="off" spellcheck="false" placeholder="Untitled project">',
          '<span class="code-form-help">Visible on the project card.</span>',
        '</label>'
      ].join(''),
      actions: [
        { id: 'cancel', label: 'Cancel', variant: 'ghost' },
        { id: 'create', label: 'Create', variant: 'primary' }
      ]
    });
    const input = dlg.bodyEl.querySelector('input[name="name"]');
    const help = dlg.bodyEl.querySelector('.code-form-help');
    requestAnimationFrame(() => input.focus());

    function attemptCreate() {
      const name = input.value;
      const check = model.validateName(name);
      if (!check.ok) {
        help.textContent = check.reason;
        help.classList.add('code-form-help--error');
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      help.classList.remove('code-form-help--error');
      input.removeAttribute('aria-invalid');
      service.createProject({ name: check.normalized })
        .then(() => {
          dlg.close();
          toast('Project created');
        })
        .catch((err) => {
          help.textContent = err.message || 'Unable to create project.';
          help.classList.add('code-form-help--error');
        });
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); attemptCreate(); }
    });

    dlg.onAction('cancel', () => dlg.close());
    dlg.onAction('create', attemptCreate);
  }

  function openRenameDialog(projectId) {
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) return;
    const dlg = buildModal({
      title: 'Rename project',
      body: [
        '<label class="code-form-field">',
          '<span class="code-form-label">Project name</span>',
          '<input type="text" class="code-form-input" name="name" maxlength="' + model.NAME_MAX + '" autocomplete="off" spellcheck="false">',
          '<span class="code-form-help"></span>',
        '</label>'
      ].join(''),
      actions: [
        { id: 'cancel', label: 'Cancel', variant: 'ghost' },
        { id: 'save', label: 'Save', variant: 'primary' }
      ]
    });
    const input = dlg.bodyEl.querySelector('input[name="name"]');
    const help = dlg.bodyEl.querySelector('.code-form-help');
    input.value = project.name;
    requestAnimationFrame(() => { input.focus(); input.select(); });

    function attemptSave() {
      const check = model.validateName(input.value);
      if (!check.ok) {
        help.textContent = check.reason;
        help.classList.add('code-form-help--error');
        input.focus();
        return;
      }
      service.renameProject(project.id, check.normalized)
        .then(() => { dlg.close(); toast('Project renamed'); })
        .catch((err) => {
          help.textContent = err.message || 'Unable to rename project.';
          help.classList.add('code-form-help--error');
        });
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); attemptSave(); }
    });
    dlg.onAction('cancel', () => dlg.close());
    dlg.onAction('save', attemptSave);
  }

  function openDeleteDialog(projectId) {
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) return;
    const dlg = buildModal({
      title: 'Delete project',
      body: [
        '<p class="code-dialog__message">Delete <strong>' + esc(project.name) + '</strong>?</p>',
        '<p class="code-dialog__hint">This is permanent. The project and its saved cover will be removed. This cannot be undone.</p>'
      ].join(''),
      actions: [
        { id: 'cancel', label: 'Cancel', variant: 'ghost' },
        { id: 'delete', label: 'Delete', variant: 'danger' }
      ]
    });
    dlg.onAction('cancel', () => dlg.close());
    dlg.onAction('delete', () => {
      service.deleteProject(project.id)
        .then(() => { dlg.close(); toast('Project deleted'); })
        .catch((err) => { dlg.close(); toast(err.message || 'Unable to delete project.'); });
    });
  }

  function openContextMenu(anchorEl, projectId) {
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) return;
    CodeMenu.open({
      anchor: anchorEl,
      items: [
        { id: 'open', label: 'Open' },
        { id: 'rename', label: 'Rename' },
        { id: 'duplicate', label: 'Duplicate' },
        { id: 'cover', label: 'Change cover' },
        { id: 'archive', label: 'Archive' },
        { id: 'delete', label: 'Delete', danger: true }
      ],
      onSelect: (action) => handleProjectAction(action, projectId, anchorEl)
    });
  }

  function handleProjectAction(action, projectId, anchorEl) {
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) return;
    switch (action) {
      case 'open':
        openProject(projectId);
        break;
      case 'rename':
        openRenameDialog(projectId);
        break;
      case 'duplicate':
        service.duplicateProject(projectId)
          .then(() => toast('Project duplicated'))
          .catch((err) => toast(err.message || 'Unable to duplicate project.'));
        break;
      case 'cover':
        openCoverPicker(projectId);
        break;
      case 'archive':
        service.archiveProject(projectId)
          .then(() => toast('Project archived'))
          .catch((err) => toast(err.message || 'Unable to archive project.'));
        break;
      case 'delete':
        openDeleteDialog(projectId);
        break;
      default:
        break;
    }
  }

  async function openProject(projectId) {
    const workspace = global.SuperioX && global.SuperioX.codeWorkspace;
    if (!workspace || typeof workspace.mount !== 'function') {
      toast('Project workspace failed to load. Reload the page and try again.');
      return;
    }
    try {
      const project = await service.getProject(projectId);
      if (!project) throw new Error('Project not found.');
      if (!state.rootEl || !state.rootEl.parentNode) return;
      const motion = global.SuperioMotion;
      const animate = !!(motion && typeof motion.enabled === 'function' && motion.enabled());
      document.body.classList.add('is-code-workspace');
      state.workspaceHost = document.createElement('div');
      state.workspaceHost.className = 'cdx-workspace-host';
      state.rootEl.parentNode.appendChild(state.workspaceHost);
      if (animate && typeof motion.playScreen === 'function') {
        motion.playScreen(state.workspaceHost, 'fwd');
        if (typeof motion.dismissScreen === 'function') motion.dismissScreen(state.rootEl, 'fwd');
        global.setTimeout(() => {
          if (state.rootEl && state.workspaceHost) state.rootEl.hidden = true;
        }, (motion.durationMs ? motion.durationMs('--cdx-duration-screen', 480) : 480) + 40);
      } else {
        state.rootEl.hidden = true;
      }
      await workspace.mount(state.workspaceHost, project.id, () => {
        const host = state.workspaceHost;
        const finishClose = () => {
          workspace.unmount();
          if (host && host.parentNode) host.parentNode.removeChild(host);
          if (state.workspaceHost === host) state.workspaceHost = null;
          document.body.classList.remove('is-code-workspace');
          if (state.rootEl) {
            state.rootEl.hidden = false;
            if (animate && motion && typeof motion.playScreen === 'function') motion.playScreen(state.rootEl, 'back');
          }
        };
        if (state.rootEl) state.rootEl.hidden = false;
        if (animate && host && motion && typeof motion.dismissScreen === 'function') {
          motion.dismissScreen(host, 'back', finishClose);
        } else {
          finishClose();
        }
      });
    } catch (err) {
      if (state.workspaceHost && state.workspaceHost.parentNode) {
        state.workspaceHost.parentNode.removeChild(state.workspaceHost);
      }
      state.workspaceHost = null;
      document.body.classList.remove('is-code-workspace');
      if (state.rootEl) state.rootEl.hidden = false;
      toast(err.message || 'Unable to open project.');
    }
  }

  function openCoverPicker(projectId) {
    if (!state.rootEl) return;
    const input = state.rootEl.querySelector('[data-role="cover-input"]');
    if (!input) return;
    input.value = '';
    const onPick = () => {
      const file = input.files && input.files[0];
      input.removeEventListener('change', onPick);
      if (!file) return;
      if (model.ALLOWED_COVER_TYPES.indexOf(file.type) === -1) {
        toast('Unsupported image type.');
        return;
      }
      if (file.size > model.COVER_MAX_BYTES) {
        toast('Cover exceeds the 5 MB limit.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (!dataUrl.startsWith('data:image/')) {
          toast('Unable to read the image.');
          return;
        }
        service.updateCover(projectId, {
          source: 'custom',
          data: dataUrl,
          mime: file.type,
          size: file.size
        })
          .then(() => toast('Cover updated'))
          .catch((err) => toast(err.message || 'Unable to update cover.'));
      };
      reader.onerror = () => toast('Unable to read the image.');
      reader.readAsDataURL(file);
    };
    input.addEventListener('change', onPick);
    input.click();
  }

  function buildModal(spec) {
    const overlay = document.createElement('div');
    overlay.className = 'code-modal-overlay';
    overlay.setAttribute('role', 'presentation');

    const modal = document.createElement('div');
    modal.className = 'code-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    const titleId = 'code-modal-title-' + Math.random().toString(36).slice(2, 8);
    modal.innerHTML = [
      '<div class="code-modal__header">',
        '<h2 class="code-modal__title" id="' + titleId + '">' + esc(spec.title) + '</h2>',
        '<button type="button" class="code-modal__close" aria-label="Close" data-modal-action="__close__">',
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        '</button>',
      '</div>',
      '<div class="code-modal__body"></div>',
      '<div class="code-modal__actions"></div>'
    ].join('');
    modal.setAttribute('aria-labelledby', titleId);

    const bodyEl = modal.querySelector('.code-modal__body');
    bodyEl.innerHTML = spec.body;

    const actionsEl = modal.querySelector('.code-modal__actions');
    const buttonMap = new Map();
    for (const a of spec.actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-btn code-btn--' + (a.variant || 'ghost');
      btn.textContent = a.label;
      btn.dataset.modalAction = a.id;
      actionsEl.appendChild(btn);
      buttonMap.set(a.id, btn);
    }

    overlay.classList.add('cdx-pop-backdrop');
    modal.classList.add('cdx-pop');
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    if (global.SuperioMotion && typeof global.SuperioMotion.sheetEnter === 'function') {
      global.SuperioMotion.sheetEnter(overlay);
    }

    const previousFocus = document.activeElement;
    let closed = false;

    const close = () => {
      if (closed) return;
      closed = true;
      overlay.classList.remove('code-modal-overlay--open', 'is-in');
      overlay.classList.add('is-leaving');
      modal.classList.remove('is-in');
      modal.classList.add('is-leaving');
      const remove = () => {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      };
      if (global.SuperioMotion && typeof global.SuperioMotion.sheetLeave === 'function' && global.SuperioMotion.enabled()) {
        global.SuperioMotion.sheetLeave(overlay, remove);
      } else {
        setTimeout(remove, 40);
      }
      document.removeEventListener('keydown', onKey);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus({ preventScroll: true }); } catch (_e) { /* noop */ }
      }
    };

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') {
        const focusable = Array.from(modal.querySelectorAll(
          'button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])'
        )).filter((el) => !el.disabled && el.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault(); first.focus();
        }
      }
    }

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    modal.querySelector('[data-modal-action="__close__"]').addEventListener('click', close);
    document.addEventListener('keydown', onKey);

    const armModal = () => {
      overlay.classList.add('code-modal-overlay--open', 'is-in');
      modal.classList.add('is-in');
    };
    if (global.SuperioMotion && typeof global.SuperioMotion.afterPaint === 'function') {
      global.SuperioMotion.afterPaint(armModal);
    } else {
      requestAnimationFrame(() => requestAnimationFrame(armModal));
    }
    requestAnimationFrame(() => {
      const firstInput = modal.querySelector('input, select, textarea');
      if (firstInput) firstInput.focus({ preventScroll: true });
      else if (buttonMap.size) {
        const firstPrimary = buttonMap.get(spec.actions.find((a) => a.variant === 'primary')?.id) || buttonMap.values().next().value;
        if (firstPrimary) firstPrimary.focus();
      }
    });

    return {
      overlay,
      modal,
      bodyEl,
      close,
      onAction(id, fn) {
        const btn = buttonMap.get(id);
        if (btn) btn.addEventListener('click', fn);
      }
    };
  }

  async function refreshProjects() {
    if (!service) return;
    try {
      const list = await service.listProjects();
      state.projects = list;
      renderProjects();
    } catch (err) {
      if (global.console) console.error('[code-home] listProjects failed', err);
      const grid = state.rootEl && state.rootEl.querySelector('.code-home__grid');
      if (grid) {
        grid.innerHTML = `<div class="code-home__error"><h2 class="code-home__error-title">Something went wrong</h2><p class="code-home__error-text">${esc(err.message || 'Unable to load projects.')}</p></div>`;
      }
    }
  }

  function bindEvents(root) {
    const searchInput = root.querySelector('.code-home__search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        renderProjects();
      });
    }

    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || !root.contains(btn)) return;
      const action = btn.getAttribute('data-action');
      if (action === 'create') { openCreateDialog(); return; }
    });

    const grid = root.querySelector('.code-home__grid');

    function onCardTap(e) {
      if (state.longPressFired) {
        state.longPressFired = false;
        e.preventDefault();
        return;
      }
      const card = e.target.closest('.code-card');
      if (!card || !grid.contains(card)) return;
      if (e.target.closest('[data-action="menu"]')) return;
      openProject(card.dataset.projectId);
    }

    function onCardKey(e) {
      const card = e.target.closest('.code-card');
      if (!card || e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openProject(card.dataset.projectId);
      } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const anchor = card.querySelector('[data-action="menu"]') || card;
        openContextMenu(anchor, card.dataset.projectId);
      }
    }

    function onMenuClick(e) {
      const btn = e.target.closest('[data-action="menu"]');
      if (!btn) return;
      e.stopPropagation();
      const card = btn.closest('.code-card');
      if (!card) return;
      openContextMenu(btn, card.dataset.projectId);
    }

    function startLongPress(e) {
      const card = e.target.closest('.code-card');
      if (!card) return;
      if (e.target.closest('[data-action="menu"]')) return;
      state.longPressFired = false;
      if (state.longPressTimer) clearTimeout(state.longPressTimer);
      const startX = e.clientX, startY = e.clientY;
      state.longPressTimer = setTimeout(() => {
        state.longPressTimer = null;
        state.longPressFired = true;
        const anchor = card.querySelector('[data-action="menu"]') || card;
        openContextMenu(anchor, card.dataset.projectId);
        if (navigator.vibrate) navigator.vibrate(8);
      }, 500);
      const cancel = (ev) => {
        if (ev.type === 'pointermove') {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          if (dx * dx + dy * dy < 100) return;
        }
        if (state.longPressTimer) {
          clearTimeout(state.longPressTimer);
          state.longPressTimer = null;
        }
        card.removeEventListener('pointerup', cancel);
        card.removeEventListener('pointercancel', cancel);
        card.removeEventListener('pointerleave', cancel);
        card.removeEventListener('pointermove', cancel);
      };
      card.addEventListener('pointerup', cancel);
      card.addEventListener('pointercancel', cancel);
      card.addEventListener('pointerleave', cancel);
      card.addEventListener('pointermove', cancel);
    }

    grid.addEventListener('click', onCardTap);
    grid.addEventListener('keydown', onCardKey);
    grid.addEventListener('click', onMenuClick);
    grid.addEventListener('pointerdown', startLongPress);
    grid.addEventListener('contextmenu', (e) => {
      const card = e.target.closest('.code-card');
      if (!card) return;
      e.preventDefault();
      const anchor = card.querySelector('[data-action="menu"]') || card;
      openContextMenu(anchor, card.dataset.projectId);
    });
  }

  function mount(container) {
    if (!container) return;
    if (state.mounted && state.rootEl && container.contains(state.rootEl)) return;
    if (state.mounted) unmount();

    container.innerHTML = '';
    const root = buildShell();
    container.appendChild(root);

    bindEvents(root);

    state.unsubService = service.subscribe((type, detail) => {
      if (type === 'project-created') {
        const exists = state.projects.some((p) => p.id === detail.id);
        if (!exists) state.projects = [detail, ...state.projects];
        renderProjects();
      } else if (type === 'project-updated') {
        const idx = state.projects.findIndex((p) => p.id === detail.id);
        if (idx >= 0) {
          if (detail.archived) {
            state.projects.splice(idx, 1);
          } else {
            state.projects[idx] = detail;
            state.projects.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
          }
          renderProjects();
        } else if (!detail.archived) {
          state.projects.unshift(detail);
          renderProjects();
        }
      } else if (type === 'project-archived') {
        state.projects = state.projects.filter((p) => p.id !== detail.id);
        renderProjects();
      } else if (type === 'project-restored') {
        const exists = state.projects.some((p) => p.id === detail.id);
        if (!exists) state.projects.unshift(detail);
        renderProjects();
      } else if (type === 'project-deleted') {
        state.projects = state.projects.filter((p) => p.id !== detail.id);
        renderProjects();
      }
    });

    state.mounted = true;
    refreshProjects();
  }

  function unmount() {
    if (state.workspaceHost) {
      const workspace = global.SuperioX && global.SuperioX.codeWorkspace;
      if (workspace) {
        void workspace.flush();
        workspace.unmount();
      }
      if (state.workspaceHost.parentNode) state.workspaceHost.parentNode.removeChild(state.workspaceHost);
      state.workspaceHost = null;
      document.body.classList.remove('is-code-workspace');
      if (state.rootEl) state.rootEl.hidden = false;
    }
    if (state.unsubService) { state.unsubService(); state.unsubService = null; }
    if (state.masonry) { state.masonry.destroy(); state.masonry = null; }
    if (state.longPressTimer) { clearTimeout(state.longPressTimer); state.longPressTimer = null; }
    if (state.toastTimer) { clearTimeout(state.toastTimer); state.toastTimer = null; }
    if (state.rootEl && state.rootEl.parentNode) state.rootEl.parentNode.removeChild(state.rootEl);
    state.rootEl = null;
    state.projects = [];
    state.searchQuery = '';
    state.mounted = false;
    if (global.SuperioX.CodeMenu) global.SuperioX.CodeMenu.close();
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeHome = { mount, unmount, openProject };
})(typeof window !== 'undefined' ? window : globalThis);
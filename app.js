/**
 * SUPERIO-X-BENCHMARK — Application Entry Point
 */
'use strict';

(() => {
  const NS = (window.SuperioXBench = window.SuperioXBench || {});
  if (NS.app) return;

  // ──────────────────────────────────────────────────────────────────
  // MÓDULOS ESM — solo archivos que existen y exportan algo usable.
  //
  // NO cargamos `dashboard.js` aquí porque ya se incluye como
  // <script> clásico en index.html y su IIFE se ejecutaría dos veces.
  // Lo mismo aplica a experiments / comparisons / suggestions /
  // validation / account: no existen o los gestiona otro controlador
  // (code-shell.js, etc.).
  // ──────────────────────────────────────────────────────────────────
  const MODULES = {
    navigation: './navigation.js',
    charts:     './charts.js',
    overview:   './overview.js',
  };

  // ──────────────────────────────────────────────────────────────────
  // SECCIONES gestionadas por `app.js`.
  //
  // Quitamos `account` porque en el HTML no existe (#account ni
  // #view-account). `profile.js` crea `#view-you` dinámicamente y no
  // debe ser gobernada desde aquí.
  //
  // `experiments` se mantiene para que `showSection` (API programática)
  // y `assertRequiredDom` puedan operar; su visibilidad en el boot la
  // controla navigation.js (ver fix abajo).
  // ──────────────────────────────────────────────────────────────────
  const SECTIONS = [
    { id: 'overview',    label: 'Overview',    module: 'overview'    },
    { id: 'experiments', label: 'Experiments', module: 'experiments' },
  ];
  const REQUIRED_SECTION_IDS = SECTIONS.map(s => s.id);

  const TAG = '[superio-x-bench]';
  const log = {
    info:  (...a) => console.info(TAG, ...a),
    warn:  (...a) => console.warn(TAG, ...a),
    error: (...a) => console.error(TAG, ...a),
  };

  const bus = (() => {
    const map = new Map();
    function on(type, handler) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(handler);
      return () => map.get(type)?.delete(handler);
    }
    function emit(type, detail) {
      const set = map.get(type);
      if (!set) return;
      for (const fn of set) {
        try { fn(detail); }
        catch (err) { log.error(`event "${type}" listener threw`, err); }
      }
    }
    return { on, emit };
  })();

  const app = {
    version: '0.1.0',
    booted: false,
    modules: Object.create(null),
    mounts:  Object.create(null),
    sectionRoots: Object.create(null),
    errors: [],
    startedAt: 0,
  };

  function waitForDom() {
    if (document.readyState === 'loading') {
      return new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    }
    return Promise.resolve();
  }

  // ──────────────────────────────────────────────────────────────────
  // Resuelve el contenedor de una sección tolerando las dos convenciones
  // históricas del proyecto:
  //   • #<id>         → #overview, #experiments
  //   • #view-<id>    → #view-overview, #view-experiments
  // ──────────────────────────────────────────────────────────────────
  function getSectionRoot(id) {
    return document.getElementById(id) || document.getElementById('view-' + id);
  }

  function assertRequiredDom() {
    const missing = REQUIRED_SECTION_IDS.filter(id => !getSectionRoot(id));
    if (missing.length) {
      throw new Error(
        `Missing required section root(s): ${missing.join(', ')} (tried #<id> and #view-<id>)`
      );
    }
    for (const { id } of SECTIONS) {
      app.sectionRoots[id] = getSectionRoot(id);
    }
  }

  async function loadModule(name) {
    const path = MODULES[name];
    if (!path) return { name, module: null, error: new Error(`no path for "${name}"`) };
    try {
      const mod = await import(path);
      const api = (mod && mod.default) || mod;
      if (!api || typeof api !== 'object') throw new Error(`module "${name}" did not export an object`);
      app.modules[name] = api;
      return { name, module: api, error: null };
    } catch (err) {
      app.errors.push({ name, err });
      log.error(`Failed to load module: ${name}`, err);
      return { name, module: null, error: err };
    }
  }

  function renderSectionError(root, err) {
    if (!root || root.querySelector(':scope > .superio-section-error')) return;
    const banner = document.createElement('div');
    banner.className = 'superio-section-error';
    banner.setAttribute('role', 'alert');
    banner.style.cssText = 'padding: 20px; background: #2a0000; color: #ff4444; font-family: monospace; border: 1px solid red; margin: 20px; border-radius: 8px;';
    banner.textContent = `Section failed to load: ${(err && err.message) || 'unknown error'}. Check the console (F12) for details.`;
    root.prepend(banner);
  }

  async function mountSection({ id, module: moduleName }, ctx) {
    const root = app.sectionRoots[id];
    const mod  = app.modules[moduleName];
    if (!root) return;
    if (!mod || typeof mod.init !== 'function') {
      // `experiments` se monta por un script clásico enlazado a
      // `superio:view-change` (code-shell.js). Que no exporte `init`
      // es esperado — sólo avisamos, no rompemos.
      log.warn(`section "${id}": module "${moduleName}" has no init(); skipping (handled by classic controller).`);
      return;
    }
    try {
      const handle = await mod.init({ root, ...ctx });
      app.mounts[id] = handle || {};
    } catch (err) {
      app.errors.push({ name: moduleName, err });
      log.error(`section "${id}" failed to initialize`, err);
      renderSectionError(root, err);
    }
  }

  async function initNavigation(ctx) {
    const nav = app.modules.navigation;
    const islandRoot = document.getElementById('nav-island');
    if (!nav || typeof nav.init !== 'function') {
      log.warn('navigation module unavailable — falling back to static section links');
      return installFallbackNavigation(ctx);
    }
    try {
      const handle = await nav.init({
        ...ctx,
        sections: SECTIONS.map(({ id, label }) => ({ id, label })),
        islandRoot,
        onNavigate: (id, meta) => {
          if (!SECTIONS.some(s => s.id === id)) return;
          bus.emit('section:change', { id, meta });
        },
      });
      app.mounts.navigation = handle || {};
      return handle;
    } catch (err) {
      app.errors.push({ name: 'navigation', err });
      log.error('navigation init failed', err);
      return installFallbackNavigation(ctx);
    }
  }

  function installFallbackNavigation(ctx) {
    const navRoot = document.querySelector('[data-nav]');
    if (!navRoot) return null;
    navRoot.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-section]');
      if (!trigger) return;
      const id = trigger.getAttribute('data-section');
      if (!SECTIONS.some(s => s.id === id)) return;
      event.preventDefault();
      bus.emit('section:change', { id, meta: { source: 'fallback' } });
    }, { signal: ctx.signal });
    return { destroy() {} };
  }

  // NOTA: `applySectionVisibility` permanece porque `showSection` (API
  // programática en `NS.app`) lo usa. Ya NO se invoca durante el boot:
  // la visibilidad inicial (incluida la restauración desde localStorage)
  // la aplica navigation.js dentro de su propio `init()` a través de
  // `applyViewVisibility()`. Reaplicarla desde aquí pisaba ese estado y
  // producía el bug "Global Bar correcta / contenido en Overview".
  function applySectionVisibility(activeId) {
    for (const { id } of SECTIONS) {
      const root = app.sectionRoots[id];
      if (!root) continue;
      const isActive = id === activeId;
      root.hidden = !isActive;
      root.classList.toggle('is-active', isActive);
      if (!isActive) root.classList.add('is-cached');
      root.classList.remove('is-view-leaving', 'is-view-entering');
      root.style.transition = '';
      root.style.transform = '';
      root.style.opacity = '';
      root.style.removeProperty('background-color');
      root.style.removeProperty('z-index');
      root.style.removeProperty('isolation');
      root.setAttribute('aria-hidden', isActive ? 'false' : 'true');
    }
  }

  async function initCharts(ctx) {
    const charts = app.modules.charts;
    if (!charts || typeof charts.init !== 'function') return;
    try {
      app.mounts.charts = (await charts.init(ctx)) || {};
    } catch (err) {
      app.errors.push({ name: 'charts', err });
      log.error('charts init failed', err);
    }
  }

  function getValidator() {
    const v = app.modules.validation;
    return {
      validateExperiment: (cfg) => typeof v?.validateExperiment === 'function' ? v.validateExperiment(cfg) : { ok: true, errors: [] },
      validateResult: (res) => typeof v?.validateResult === 'function' ? v.validateResult(res) : { ok: true, errors: [] },
    };
  }

  async function boot() {
    if (app.booted) return app;
    app.startedAt = performance.now();

    try {
      await waitForDom();
      assertRequiredDom();
    } catch (err) {
      log.error('DOM precondition failed; dashboard will not initialize', err);
      app.errors.push({ name: 'dom', err });
      return app;
    }

    await Promise.allSettled(Object.keys(MODULES).map(loadModule));
    if (!app.modules.navigation) log.warn('dynamic island navigation unavailable');

    const controller = new AbortController();
    app._abort = controller;
    const sharedCtx = {
      state: NS.state || null,
      events: bus,
      signal: controller.signal,
      app,
    };

    // `initNavigation` importa/ejecuta navigation.js (side-effect: su IIFE
    // corre `init()` y aplica `setView(resolveInitialView())` con el valor
    // persistido en localStorage). Aquí NO registramos
    // `section:change → applySectionVisibility`: ese listener, disparado
    // por el emit de "initial" más abajo, es justo lo que antes reseteaba
    // a Overview la vista ya restaurada. La visibilidad de secciones es
    // propiedad exclusiva de navigation.js.
    await initNavigation(sharedCtx);

    await initCharts(sharedCtx);

    await Promise.allSettled(
      SECTIONS.map(section => mountSection(section, {
        ...sharedCtx,
        validator: getValidator(),
        charts: app.mounts.charts || null,
      }))
    );

    // Emit informativo (consumidores externos pueden escuchar vía
    // `NS.events`). Leemos la vista REAL desde la fuente autoritativa
    // `SuperioNav.getView()`, que navigation.js ya fijó con el valor
    // persistido. NO derivamos de `navHandle.getActive()`: initNavigation
    // devuelve `null` cuando navigation.js no expone `init` (caso
    // actual: IIFE sin exports ES → namespace vacío), y caer a
    // 'overview' en ese caso era la otra mitad del bug.
    let currentViewId = 'overview';
    try {
      if (window.SuperioNav && typeof window.SuperioNav.getView === 'function') {
        const v = window.SuperioNav.getView();
        if (v) currentViewId = v;
      }
    } catch (err) {
      log.warn('SuperioNav.getView() failed; emitting with default', err);
    }
    bus.emit('section:change', { id: currentViewId, meta: { source: 'initial' } });

    window.addEventListener('error', (event) => log.error('window error', event.error || event.message));
    window.addEventListener('unhandledrejection', (event) => {
      log.error('unhandled rejection', event.reason);
      if (typeof event.preventDefault === 'function') event.preventDefault();
    });

    app.booted = true;
    log.info(`initialized in ${(performance.now() - app.startedAt).toFixed(1)}ms`, { modules: Object.keys(app.modules), errors: app.errors.length });
    bus.emit('app:ready', { app });
    return app;
  }

  NS.events = bus;
  NS.app = Object.assign(app, {
    boot,
    getModule: (name) => app.modules[name] || null,
    getMount:  (id)   => app.mounts[id]   || null,
    showSection(id) {
      if (!SECTIONS.some(s => s.id === id)) return false;
      /* navigation.js owns section visibility. Toggling only
         overview/experiments here left search/marketplace/you
         visible underneath, which is another ghost path. */
      if (window.SuperioNav && typeof window.SuperioNav.setView === 'function') {
        try {
          window.SuperioNav.setView(id);
          return true;
        } catch (err) {
          log.error('SuperioNav.setView() failed', err);
        }
      }
      const nav = app.mounts.navigation;
      if (nav && typeof nav.show === 'function') {
        try { nav.show(id); } catch (err) { log.error('navigation.show() failed', err); }
      }
      applySectionVisibility(id);
      return true;
    },
    get errors() { return app.errors; },
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { void boot(); }, { once: true });
  } else {
    queueMicrotask(() => { void boot(); });
  }
})();
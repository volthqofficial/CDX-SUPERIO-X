/**
 * navigation.js
 * ---------------------------------------------------------------------------
 * SUPERIO-X-BENCHMARK — Dynamic Island–style bottom navigation controller.
 *
 * Responsibilities:
 *   • Locate #bottom-nav, .bottom-nav-pill, .bottom-nav-item (one shared nav).
 *   • Guarantee exactly one .nav-indicator inside the pill.
 *   • Position the indicator from live getBoundingClientRect() geometry so it
 *     stays correct through font loading, resizing, and layout shifts.
 *   • Animate the indicator with bounded transitions, honouring
 *     prefers-reduced-motion.
 *   • Synchronise the active class, aria-current, and icon appearance.
 *   • Force the visible label to UPPERCASE (OVERVIEW, CODE, SEARCH, YOU)
 *     regardless of how the HTML marks it up, via VIEW_LABELS.
 *   • Support click, keyboard, initial load, resize, and delayed fonts.
 *   • Persist the selected view only if persistence is enabled and the stored
 *     value is one of the known views.
 *   • Never reimplement view-rendering logic — instead coordinate with app.js
 *     via an optional window.SuperioApp.renderView(view) hook and a
 *     `superio:view-change` CustomEvent on document.
 *   • Integrate with profile.js via window.AppProfile.show()/hide().
 *   • Expose a small public API at window.SuperioNav.
 *
 * Integration contract with app.js (choose either or both):
 *   1) Define  window.SuperioApp = { renderView(view) { ... } }  — invoked
 *      synchronously when the active view changes (initial load included).
 *   2) Listen for  document.addEventListener('superio:view-change', e => {
 *        e.detail = { view, previous, source };
 *      })
 *   Both paths receive the same view identifier:
 *     'overview' | 'experiments' | 'search' | 'you'
 *
 * This module intentionally does NOT reload the page — all navigation happens
 * within the single-page shell.
 * ---------------------------------------------------------------------------
 */

(function () {
  'use strict';

  // -------------------------------------------------------------------------
  // Constants
  // -------------------------------------------------------------------------

  var VIEWS = ['overview', 'experiments', 'search', 'marketplace', 'you'];
  var DEFAULT_VIEW = 'overview';

  /**
   * Visible label for each view — always applied (overwrites whatever
   * the HTML currently shows). This guarantees UPPERCASE and the specific
   * mapping: "Experiments" → "CODE", "Settings" → "YOU", etc., without
   * requiring markup changes. CSS also applies text-transform: uppercase
   * as belt-and-braces.
   */
  var VIEW_LABELS = {
    overview:    'OVERVIEW',
    experiments: 'CODE',
    search:      'SEARCH',
    marketplace: 'MARKETPLACE',
    you:         'YOU'
  };

  // Title-case accessible names (screen readers read “Overview”, not
  // “O-V-E-R-V-I-E-W”).
  var VIEW_ARIA_LABELS = {
    overview:    'Overview',
    experiments: 'Code',
    search:      'Search',
    marketplace: 'Marketplace',
    you:         'You'
  };

  // Persistence — set to false if the application policy disables it.
  var PERSISTENCE_ENABLED = true;
  var STORAGE_KEY = 'superio-x-benchmark:view';

  var INDICATOR_CLASS = 'nav-indicator';
  var ACTIVE_CLASS = 'active';

  // NOTA: la duración y curva de la animación del indicador ahora viven
  // únicamente en components.css (`.nav-indicator { transition: ... }`).
  // Si cambias una, cambia la otra para mantener coherencia. Las constantes
  // se mantienen documentadas aquí como referencia (no se usan inline).
  // var TRANSITION_MS = 400;
  // var TRANSITION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

  var EVENT_NAME = 'superio:view-change';

  // -------------------------------------------------------------------------
  // Module state
  // -------------------------------------------------------------------------

  var initialized = false;
  var navEl = null;
  var pillEl = null;
  var indicatorEl = null;
  var items = [];
  var currentView = null;

  var resizeObserver = null;
  var resizeRaf = 0;
  var reducedMotionQuery = null;
  var indicatorSpringX = { value: 0, velocity: 0, target: 0, frame: 0 };
  var indicatorSpringW = { value: 0, velocity: 0, target: 0, frame: 0 };
  var indicatorSpringH = { value: 0, velocity: 0, target: 0, frame: 0 };
  var indicatorY = 0;
  var viewToken = 0;
  var visitedViews = {};
  var viewScroll = {};
  var notifyToken = 0;
  var VIEW_INDEX = { overview: 0, experiments: 1, search: 2, marketplace: 3, you: 4 };

  function readViewScroll(name) {
    var node = viewNode(name);
    if (node && typeof node.scrollTop === 'number' && (node.scrollHeight > node.clientHeight + 1 || node.scrollTop > 0)) {
      return node.scrollTop;
    }
    return window.scrollY || window.pageYOffset || 0;
  }

  function writeViewScroll(name, y) {
    var node = viewNode(name);
    var top = Math.max(0, y || 0);
    if (node) {
      try { node.scrollTop = top; } catch (_e) {}
    }
    if ((window.scrollY || 0) !== 0) {
      try { window.scrollTo(0, 0); } catch (_e2) {}
    }
  }

  function saveViewScroll(name) {
    if (!name) return;
    viewScroll[name] = readViewScroll(name);
  }

  function restoreViewScroll(name) {
    if (!name) return;
    var y = Object.prototype.hasOwnProperty.call(viewScroll, name) ? viewScroll[name] : 0;
    writeViewScroll(name, y);
  }

  // -------------------------------------------------------------------------
  // Small utilities
  // -------------------------------------------------------------------------

  function isValidView(value) {
    return typeof value === 'string' && VIEWS.indexOf(value) !== -1;
  }

  function prefersReducedMotion() {
    if (document.documentElement && document.documentElement.getAttribute('data-motion') === 'off') {
      return true;
    }
    if (window.SuperioMotion && typeof window.SuperioMotion.enabled === 'function') {
      return !window.SuperioMotion.enabled();
    }
    return !!(reducedMotionQuery && reducedMotionQuery.matches);
  }

  // Settings section motion lives in settings-transitions.js.
  // Leaving YOU cancels it before profile.js hide() → AppSettings.close().
  // A live reduced-motion change snaps an in-flight section change.
  function cancelSettingsTransitions() {
    var tx = window.SuperioSettingsTransitions;
    if (!tx || typeof tx.cancel !== 'function') return;
    try { tx.cancel(); } catch (_e) {}
  }

  function syncSettingsMotion() {
    var motion = window.SuperioMotion;
    if (!motion || typeof motion.sync !== 'function') return;
    try { motion.sync(); } catch (_e) {}
  }

  function safeStorageGet(key) {
    if (!PERSISTENCE_ENABLED) return null;
    try {
      return window.localStorage.getItem(key);
    } catch (_e) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    if (!PERSISTENCE_ENABLED) return;
    try {
      window.localStorage.setItem(key, value);
    } catch (_e) {}
  }

  function warn(msg) {
    if (window.console && typeof window.console.warn === 'function') {
      window.console.warn('[navigation] ' + msg);
    }
  }

  function error(msg, err) {
    if (window.console && typeof window.console.error === 'function') {
      window.console.error('[navigation] ' + msg, err || '');
    }
  }

  // -------------------------------------------------------------------------
  // DOM discovery
  // -------------------------------------------------------------------------

  function findElements() {
    navEl = document.getElementById('bottom-nav');
    if (!navEl) {
      return false;
    }

    pillEl = navEl.querySelector('.bottom-nav-pill') || navEl;

    var candidates = Array.prototype.slice.call(
      navEl.querySelectorAll('.bottom-nav-item')
    );

    items = [];
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      var view = el.getAttribute('data-view') || el.getAttribute('data-target');

      if (!view) {
        var href = el.getAttribute('href') || '';
        if (href.charAt(0) === '#') {
          view = href.slice(1);
        }
      }
      if (!view) {
        view = VIEWS[i] || null;
      }

      if (view && isValidView(view)) {
        el.setAttribute('data-view', view);
        items.push({ el: el, view: view });

        // Force the visible label to the required UPPERCASE form
        // (OVERVIEW, CODE, SEARCH, YOU) and set a title-case
        // aria-label so assistive tech reads the word, not its letters.
        var labelEl = el.querySelector('.nav-label');
        if (labelEl && VIEW_LABELS[view]) {
          labelEl.textContent = VIEW_LABELS[view];
        }
        if (VIEW_ARIA_LABELS[view]) {
          el.setAttribute('aria-label', VIEW_ARIA_LABELS[view]);
        }
      }
    }

    return items.length > 0;
  }

  function ensurePillPositioned() {
    if (!pillEl) return;
    var style = window.getComputedStyle(pillEl);
    if (style.position === 'static') {
      pillEl.style.position = 'relative';
    }
  }

  function ensureIndicator() {
    if (!pillEl) return null;

    var found = pillEl.querySelectorAll('.' + INDICATOR_CLASS);

    for (var i = 1; i < found.length; i++) {
      if (found[i].parentNode) found[i].parentNode.removeChild(found[i]);
    }

    if (found.length >= 1) {
      indicatorEl = found[0];
    } else {
      indicatorEl = document.createElement('span');
      indicatorEl.className = INDICATOR_CLASS;
      indicatorEl.setAttribute('aria-hidden', 'true');
      pillEl.insertBefore(indicatorEl, pillEl.firstChild);
    }

    indicatorEl.style.pointerEvents = 'none';
    indicatorEl.style.position = 'absolute';
    indicatorEl.style.left = '0';
    indicatorEl.style.top = '0';
    if (!indicatorEl.style.willChange) {
      indicatorEl.style.willChange = 'transform';
    }

    return indicatorEl;
  }

  // -------------------------------------------------------------------------
  // Geometry
  // -------------------------------------------------------------------------

  /**
   * Aplica la geometría al indicador deslizante.
   *
   * @param {HTMLElement} targetEl — el .bottom-nav-item destino
   * @param {boolean} animate     — true en click/teclado/api,
   *                                false en init/resize/fonts.ready
   *
   * Estrategia:
   *   • animated  → limpiar cualquier inline 'none' residual, dejar que
   *                 la regla CSS del .nav-indicator dispare la transición
   *                 de 400ms (fuente única de verdad).
   *   • instant   → 'none', fijar la posición, forzar reflow
   *                 (void offsetWidth), y restaurar '' en el siguiente
   *                 frame para que la próxima llamada animada funcione.
   */
  function applyIndicatorGeometry(targetEl, animate) {
    if (!indicatorEl || !pillEl || !targetEl) return;

    var pillRect = pillEl.getBoundingClientRect();
    var itemRect = targetEl.getBoundingClientRect();

    var cs = window.getComputedStyle(pillEl);
    var borderLeft = parseFloat(cs.borderLeftWidth) || 0;
    var borderTop = parseFloat(cs.borderTopWidth) || 0;

    var x = itemRect.left - pillRect.left - borderLeft;
    var y = itemRect.top - pillRect.top - borderTop;
    var w = itemRect.width;
    var h = itemRect.height;

    var maxW = Math.max(0, pillRect.width - borderLeft * 2);
    if (w > maxW) w = maxW;
    if (x < 0) x = 0;
    if (y < 0) y = 0;

    indicatorEl.style.opacity = '1';
    indicatorY = y;

    function paint() {
      if (!indicatorEl) return;
      indicatorEl.style.transform = 'translate3d(' + indicatorSpringX.value + 'px,' + indicatorY + 'px,0)';
      indicatorEl.style.width = indicatorSpringW.value + 'px';
      indicatorEl.style.height = indicatorSpringH.value + 'px';
    }

    var motion = window.SuperioMotion;
    var useMotion = animate && !prefersReducedMotion();

    if (!useMotion) {
      indicatorEl.style.transition = 'none';
      indicatorSpringX.value = x;
      indicatorSpringW.value = w;
      indicatorSpringH.value = h;
      indicatorSpringX.velocity = 0;
      indicatorSpringW.velocity = 0;
      indicatorSpringH.velocity = 0;
      if (indicatorSpringX.frame) cancelAnimationFrame(indicatorSpringX.frame);
      if (indicatorSpringW.frame) cancelAnimationFrame(indicatorSpringW.frame);
      if (indicatorSpringH.frame) cancelAnimationFrame(indicatorSpringH.frame);
      indicatorSpringX.frame = 0;
      indicatorSpringW.frame = 0;
      indicatorSpringH.frame = 0;
      paint();
      return;
    }

    if (!indicatorSpringW.value) {
      indicatorEl.style.transition = 'none';
      indicatorSpringX.value = x;
      indicatorSpringW.value = w;
      indicatorSpringH.value = h;
      paint();
    }

    /* GPU-friendly glide: transform interpolates; width/height follow on the
     * same curve so the pill stays locked to the active tab. */
    var glide = 'transform 525ms cubic-bezier(0.32, 0.72, 0, 1), width 525ms cubic-bezier(0.32, 0.72, 0, 1), height 525ms cubic-bezier(0.32, 0.72, 0, 1)';
    indicatorEl.style.transition = glide;
    indicatorSpringX.value = x;
    indicatorSpringW.value = w;
    indicatorSpringH.value = h;
    paint();
  }

  function getActiveItemEl() {
    for (var i = 0; i < items.length; i++) {
      if (items[i].view === currentView) return items[i].el;
    }
    return null;
  }

  function positionIndicatorForActive(animate) {
    var el = getActiveItemEl();
    if (el) {
      applyIndicatorGeometry(el, animate);
    } else if (indicatorEl) {
      indicatorEl.style.opacity = '0';
    }
  }

  // -------------------------------------------------------------------------
  // View state
  // -------------------------------------------------------------------------

  function applyActiveState(view) {
    for (var i = 0; i < items.length; i++) {
      var entry = items[i];
      var isActive = entry.view === view;
      entry.el.classList.toggle(ACTIVE_CLASS, isActive);

      if (isActive) {
        entry.el.setAttribute('aria-current', 'page');
      } else {
        entry.el.removeAttribute('aria-current');
      }
    }
  }

  /**
   * Toggles visibility of static sections declared in index.html via
   * [data-view-section], and delegates to the profile view (when present)
   * for the dynamic 'you' view.
   *
   * The profile section (#view-you) is created dynamically by profile.js
   * and does NOT carry a [data-view-section] attribute, so it is never
   * touched by the static loop — its lifecycle is fully owned by
   * window.AppProfile.show()/hide().
   */
  function viewNode(name) {
    if (name === 'you') return document.getElementById('view-you');
    return document.querySelector('[data-view-section="' + name + '"]');
  }

  function markViewCached(node, active) {
    if (!node) return;
    if (active || node.classList.contains('is-cached') || node.childNodes.length) {
      node.classList.add('is-cached');
    }
    node.classList.toggle('is-active', !!active);
    node.hidden = !active;
    node.setAttribute('aria-hidden', active ? 'false' : 'true');
    try { node.inert = !active; } catch (_e) {}
    node.classList.remove('is-view-leaving', 'is-view-entering');
    node.style.transition = '';
    node.style.transform = '';
    node.style.opacity = '';
    node.style.removeProperty('background-color');
    node.style.removeProperty('z-index');
    node.style.removeProperty('isolation');
    if (active) {
      node.style.removeProperty('opacity');
      node.style.removeProperty('visibility');
      node.style.removeProperty('pointer-events');
    } else {
      node.style.setProperty('opacity', '0', 'important');
      node.style.setProperty('visibility', 'hidden', 'important');
      node.style.setProperty('pointer-events', 'none', 'important');
    }
  }

  function captureViewMotion(node) {
    if (!node) return null;
    if (!node.classList.contains('is-view-entering') &&
        !node.classList.contains('is-view-leaving')) return null;
    var cs = window.getComputedStyle(node);
    return {
      opacity: cs.opacity,
      transform: cs.transform === 'none' ? '' : cs.transform
    };
  }

  function restoreViewMotion(node, state) {
    if (!node || !state) return;
    node.style.transition = 'none';
    if (state.opacity) node.style.opacity = state.opacity;
    if (state.transform) node.style.transform = state.transform;
  }

  function settleViews(view) {
    var sections = document.querySelectorAll('[data-view-section]');
    for (var i = 0; i < sections.length; i++) {
      var s = sections[i];
      markViewCached(s, s.getAttribute('data-view-section') === view);
    }
    if (document.body) document.body.setAttribute('data-view', view);
    if (window.AppProfile) {
      if (view === 'you') window.AppProfile.show();
      else window.AppProfile.hide();
    }
    var you = document.getElementById('view-you');
    if (you) markViewCached(you, view === 'you');
  }

  function applyViewVisibility(view, previous, animate) {
    var motion = window.SuperioMotion;
    var canAnimate = animate && previous && previous !== view &&
      !prefersReducedMotion() &&
      motion && typeof motion.transitionViews === 'function';

    if (!canAnimate) {
      if (motion && typeof motion.cancelViewTransition === 'function') {
        motion.cancelViewTransition();
      }
      if (previous) saveViewScroll(previous);
      settleViews(view);
      restoreViewScroll(view);
      return;
    }

    viewToken += 1;
    var token = viewToken;

    /* Capture before cancel/settle clears inline motion, so a rapid
       tap does not snap the interrupted section back to full opacity. */
    var incomingMotion = captureViewMotion(viewNode(view));
    var outgoingMotion = captureViewMotion(viewNode(previous));

    if (typeof motion.cancelViewTransition === 'function') {
      motion.cancelViewTransition();
    }
    if (previous) saveViewScroll(previous);
    settleViews(previous);

    if (view === 'you' && window.AppProfile) window.AppProfile.show();
    if (previous === 'you' && view !== 'you') {
      var youKeep = document.getElementById('view-you');
      if (youKeep) {
        youKeep.hidden = false;
        youKeep.classList.add('is-active');
      }
    }

    var incoming = viewNode(view);
    var outgoing = viewNode(previous);
    if (incoming) {
      incoming.hidden = false;
      incoming.classList.add('is-active', 'is-cached');
      incoming.setAttribute('aria-hidden', 'false');
      try { incoming.inert = false; } catch (_e) {}
      restoreViewScroll(view);
    }
    if (outgoing) {
      outgoing.hidden = false;
      outgoing.classList.add('is-active', 'is-cached');
      outgoing.setAttribute('aria-hidden', 'true');
      try { outgoing.inert = true; } catch (_e) {}
    }
    restoreViewMotion(outgoing, outgoingMotion);
    restoreViewMotion(incoming, incomingMotion);
    if (document.body) document.body.setAttribute('data-view', view);

    var fromIndex = VIEW_INDEX[previous];
    var toIndex = VIEW_INDEX[view];
    var dir = (toIndex >= fromIndex) ? 1 : -1;

    motion.transitionViews(outgoing, incoming, dir, function () {
      if (token !== viewToken) return;
      settleViews(view);
      restoreViewScroll(view);
    });
  }

  function notifyApp(view, previous, source) {
    var detail = { view: view, previous: previous, source: source };

    try {
      var app = window.SuperioApp;
      if (app && typeof app.renderView === 'function') {
        app.renderView(view);
      }
    } catch (e) {
      error('SuperioApp.renderView failed for view "' + view + '"', e);
    }

    try {
      document.dispatchEvent(
        new CustomEvent(EVENT_NAME, { detail: detail })
      );
    } catch (_e) {
      try {
        var legacy = document.createEvent('CustomEvent');
        legacy.initCustomEvent(EVENT_NAME, true, false, detail);
        document.dispatchEvent(legacy);
      } catch (_e2) {}
    }
  }

  function setView(view, options) {
    options = options || {};

    var source = options.source || 'api';
    var animate = options.animate !== false;
    var persist = options.persist !== false;
    var notify = options.notify !== false;
    var forceNotify = options.forceNotify === true;

    if (!isValidView(view)) view = DEFAULT_VIEW;

    var previous = currentView;
    var changed = previous !== view;
    currentView = view;

    applyActiveState(view);
    if (previous === 'you' && view !== 'you') cancelSettingsTransitions();
    if (persist) {
      safeStorageSet(STORAGE_KEY, view);
    }
    if (window.SuperioState && typeof window.SuperioState.setView === 'function') {
      try { window.SuperioState.setView(view); } catch (_e) {}
    }

    /* Swap first, notify two frames later. The section is visible
       when its controller renders/measures it, and a heavy render
       can no longer freeze the old section on screen while the
       nav indicator already moved. */
    var shouldNotify = notify && (changed || forceNotify);
    var motion = window.SuperioMotion;
    var deferNotify = shouldNotify && animate && changed && previous &&
      !prefersReducedMotion() &&
      motion && typeof motion.transitionViews === 'function';

    if (changed || forceNotify) notifyToken += 1;
    var token = notifyToken;

    if (shouldNotify && !deferNotify) {
      notifyApp(view, previous, source);
      visitedViews[view] = true;
    }

    applyViewVisibility(view, previous, animate && changed);
    positionIndicatorForActive(animate);

    if (deferNotify) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          setTimeout(function () {
            if (token !== notifyToken || currentView !== view) return;
            notifyApp(view, previous, source);
            visitedViews[view] = true;
          }, 0);
        });
      });
    }

    return view;
  }

  // -------------------------------------------------------------------------
  // Event handlers
  // -------------------------------------------------------------------------

  function onItemClick(evt) {
    var el = evt.currentTarget;
    if (!el) return;

    var view = el.getAttribute('data-view');
    if (!isValidView(view)) return;

    evt.preventDefault();

    if (view === currentView) return;

    setView(view, { source: 'click' });
  }

  function onItemKeyDown(evt) {
    var key = evt.key;
    var idx = -1;
    for (var i = 0; i < items.length; i++) {
      if (items[i].el === evt.currentTarget) { idx = i; break; }
    }
    if (idx === -1) return;

    if (key === 'Enter' || key === ' ' || key === 'Spacebar') return;

    var next = -1;
    if (key === 'ArrowRight' || key === 'ArrowDown') {
      next = (idx + 1) % items.length;
    } else if (key === 'ArrowLeft' || key === 'ArrowUp') {
      next = (idx - 1 + items.length) % items.length;
    } else if (key === 'Home') {
      next = 0;
    } else if (key === 'End') {
      next = items.length - 1;
    }

    if (next !== -1) {
      evt.preventDefault();
      items[next].el.focus();
      setView(items[next].view, { source: 'keyboard' });
    }
  }

  function scheduleReposition(animate) {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(function () {
      resizeRaf = 0;
      positionIndicatorForActive(animate !== false);
    });
  }

  function onWindowResize() {
    scheduleReposition(false);
  }

  function onReducedMotionChange() {
    positionIndicatorForActive(false);
    syncSettingsMotion();
  }

  // -------------------------------------------------------------------------
  // Event wiring
  // -------------------------------------------------------------------------

  function bindEvents() {
    for (var i = 0; i < items.length; i++) {
      items[i].el.addEventListener('click', onItemClick);
      items[i].el.addEventListener('keydown', onItemKeyDown);
    }

    window.addEventListener('resize', onWindowResize, { passive: true });

    if (typeof ResizeObserver === 'function' && pillEl) {
      resizeObserver = new ResizeObserver(function () {
        scheduleReposition(false);
      });
      try {
        resizeObserver.observe(pillEl);
      } catch (_e) {}
    }

    if (typeof window.matchMedia === 'function') {
      reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', onReducedMotionChange);
      } else if (typeof reducedMotionQuery.addListener === 'function') {
        reducedMotionQuery.addListener(onReducedMotionChange);
      }
    } else {
      reducedMotionQuery = { matches: false };
    }

    if (
      document.fonts &&
      document.fonts.ready &&
      typeof document.fonts.ready.then === 'function'
    ) {
      document.fonts.ready.then(function () {
        scheduleReposition(false);
      }).catch(function () {});
    }

    window.addEventListener('load', function () {
      scheduleReposition(false);
    }, { once: true });
  }

  // -------------------------------------------------------------------------
  // Initial view resolution
  // -------------------------------------------------------------------------

  function resolveInitialView() {
    var stored = safeStorageGet(STORAGE_KEY);
    if (stored && isValidView(stored)) return stored;

    for (var i = 0; i < items.length; i++) {
      var el = items[i].el;
      if (
        el.classList.contains(ACTIVE_CLASS) ||
        el.getAttribute('aria-current') === 'page'
      ) {
        return items[i].view;
      }
    }

    return DEFAULT_VIEW;
  }

  // -------------------------------------------------------------------------
  // Initialization
  // -------------------------------------------------------------------------

  function init() {
    if (initialized) return;

    if (!findElements()) {
      warn('#bottom-nav with .bottom-nav-item elements not found — skipping init.');
      return;
    }

    initialized = true;

    ensurePillPositioned();
    ensureIndicator();
    bindEvents();

    var initial = resolveInitialView();

    currentView = null;
    setView(initial, {
      source: 'initial',
      animate: false,
      persist: false,
      notify: true,
      forceNotify: true
    });

    requestAnimationFrame(function () {
      positionIndicatorForActive(false);
    });
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  function exposeApi() {
    var api = {
      VIEWS: VIEWS.slice(),
      DEFAULT_VIEW: DEFAULT_VIEW,

      getView: function () {
        return currentView;
      },

      setView: function (view) {
        return setView(view, { source: 'api' });
      },

      refresh: function () {
        positionIndicatorForActive(false);
      }
    };

    if (!window.SuperioNav) {
      window.SuperioNav = api;
      return;
    }

    for (var key in api) {
      if (
        Object.prototype.hasOwnProperty.call(api, key) &&
        !Object.prototype.hasOwnProperty.call(window.SuperioNav, key)
      ) {
        window.SuperioNav[key] = api[key];
      }
    }
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------

  function boot() {
    // index.html loads this file as a classic script, and app.js imports it
    // again as a module. Each evaluation has its own `initialized` flag, so a
    // second boot used to bind a second set of listeners and emit another
    // initial view-change. If the first copy already started, stop here.
    // If it failed to find the nav, this copy may still try once.
    if (window.__superioNavReady) return;

    exposeApi();
    window.__superioNavBooted = true;
    init();
    if (initialized) window.__superioNavReady = true;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
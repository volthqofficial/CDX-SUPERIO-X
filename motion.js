/* motion.js — CDX spring physics, pop surfaces, and view-stage helpers.
 * SuperioMotion.enabled() is the live gate: html[data-motion="off"] and
 * prefers-reduced-motion both snap to the end state.
 */
(function (global) {
  'use strict';
  if (global.SuperioMotion && global.SuperioMotion.springTo) return;

  var reducedQuery = null;
  try {
    reducedQuery = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
  } catch (e) { reducedQuery = null; }

  function motionEnabled() {
    var root = global.document && global.document.documentElement;
    if (root && root.getAttribute('data-motion') === 'off') return false;
    try {
      if (reducedQuery && reducedQuery.matches) return false;
      if (!reducedQuery && global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    } catch (e) { /* matchMedia can throw */ }
    return true;
  }

  function readToken(name, fallback) {
    try {
      var raw = global.getComputedStyle(global.document.documentElement).getPropertyValue(name);
      var n = parseFloat(raw);
      return isFinite(n) ? n : fallback;
    } catch (e) {
      return fallback;
    }
  }

  var springs = [];

  function springTo(state, target, options) {
    options = options || {};
    var stiffness = options.stiffness != null ? options.stiffness : readToken('--cdx-motion-camera-stiffness', 210);
    var damping = options.damping != null ? options.damping : readToken('--cdx-motion-camera-damping', 30);
    var onUpdate = options.onUpdate;
    var onSettle = options.onSettle;
    var restDelta = options.restDelta != null ? options.restDelta : 0.35;
    var restSpeed = options.restSpeed != null ? options.restSpeed : 8;

    if (state.frame) {
      global.cancelAnimationFrame(state.frame);
      state.frame = 0;
    }

    if (!motionEnabled()) {
      state.value = target;
      state.velocity = 0;
      if (onUpdate) onUpdate(state.value);
      if (onSettle) onSettle();
      return state;
    }

    state.target = target;
    var last = 0;

    function step(now) {
      if (!motionEnabled()) {
        state.value = state.target;
        state.velocity = 0;
        state.frame = 0;
        if (onUpdate) onUpdate(state.value);
        if (onSettle) onSettle();
        return;
      }
      var dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
      last = now;
      var accel = (-stiffness * (state.value - state.target) - damping * state.velocity);
      state.velocity += accel * dt;
      state.value += state.velocity * dt;
      if (onUpdate) onUpdate(state.value);
      if (Math.abs(state.value - state.target) < restDelta && Math.abs(state.velocity) < restSpeed) {
        state.value = state.target;
        state.velocity = 0;
        state.frame = 0;
        if (onUpdate) onUpdate(state.value);
        if (onSettle) onSettle();
        return;
      }
      state.frame = global.requestAnimationFrame(step);
    }

    state.frame = global.requestAnimationFrame(step);
    if (springs.indexOf(state) === -1) springs.push(state);
    return state;
  }

  function snapSprings() {
    for (var i = 0; i < springs.length; i++) {
      var state = springs[i];
      if (state.frame) {
        global.cancelAnimationFrame(state.frame);
        state.frame = 0;
      }
      if (state.target != null) {
        state.value = state.target;
        state.velocity = 0;
        if (typeof state.onSnap === 'function') state.onSnap();
      }
    }
  }

  function popEnter(el) {
    if (!el) return;
    if (el._cdxHide) {
      global.clearTimeout(el._cdxHide.timer);
      el.removeEventListener('transitionend', el._cdxHide.onEnd);
      el._cdxHide = null;
    }
    el.hidden = false;
    el.classList.add('cdx-pop');
    el.classList.remove('is-leaving');
    if (!motionEnabled()) {
      el.classList.add('is-in');
      return;
    }
    if (el.classList.contains('is-in')) return;
    el.classList.remove('is-in');
    void el.offsetWidth;
    var stamp = (el._cdxEnter || 0) + 1;
    el._cdxEnter = stamp;
    global.requestAnimationFrame(function () {
      if (el._cdxEnter !== stamp) return;
      void el.offsetWidth;
      global.requestAnimationFrame(function () {
        if (el._cdxEnter !== stamp) return;
        el.classList.add('is-in');
      });
    });
  }

  function popLeave(el, done) {
    if (!el) {
      if (done) done();
      return;
    }
    el._cdxEnter = (el._cdxEnter || 0) + 1;
    if (el._cdxHide) {
      global.clearTimeout(el._cdxHide.timer);
      el.removeEventListener('transitionend', el._cdxHide.onEnd);
    }
    el.classList.remove('is-in');
    el.classList.add('is-leaving');
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (el._cdxHide) global.clearTimeout(el._cdxHide.timer);
      el.removeEventListener('transitionend', onEnd);
      el.classList.remove('is-leaving');
      el._cdxHide = null;
      if (done) done();
    }
    function onEnd(event) {
      if (event.target !== el) return;
      if (event.propertyName !== 'opacity' && event.propertyName !== 'transform') return;
      finish();
    }
    if (!motionEnabled()) {
      finish();
      return;
    }
    el.addEventListener('transitionend', onEnd);
    var timer = global.setTimeout(finish, 360);
    el._cdxHide = { timer: timer, onEnd: onEnd };
  }

  function sheetEnter(backdrop) {
    if (!backdrop) return;
    if (backdrop._cdxSheetLeave) {
      global.clearTimeout(backdrop._cdxSheetLeave.timer);
      backdrop.removeEventListener('transitionend', backdrop._cdxSheetLeave.onEnd);
      backdrop._cdxSheetLeave = null;
    }
    backdrop.hidden = false;
    backdrop.classList.remove('is-leaving');
    if (!motionEnabled()) {
      backdrop.classList.add('is-in');
      return;
    }
    backdrop.classList.remove('is-in');
    void backdrop.offsetWidth;
    var stamp = (backdrop._cdxSheetEnter || 0) + 1;
    backdrop._cdxSheetEnter = stamp;
    global.requestAnimationFrame(function () {
      if (backdrop._cdxSheetEnter !== stamp) return;
      void backdrop.offsetWidth;
      global.requestAnimationFrame(function () {
        if (backdrop._cdxSheetEnter !== stamp) return;
        backdrop.classList.add('is-in');
      });
    });
  }

  function sheetLeave(backdrop, done) {
    if (!backdrop || backdrop.hidden) {
      if (done) done();
      return;
    }
    backdrop._cdxSheetEnter = (backdrop._cdxSheetEnter || 0) + 1;
    if (backdrop._cdxSheetLeave) {
      global.clearTimeout(backdrop._cdxSheetLeave.timer);
      backdrop.removeEventListener('transitionend', backdrop._cdxSheetLeave.onEnd);
    }
    backdrop.classList.remove('is-in');
    backdrop.classList.add('is-leaving');
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (backdrop._cdxSheetLeave) global.clearTimeout(backdrop._cdxSheetLeave.timer);
      backdrop.removeEventListener('transitionend', onEnd);
      backdrop.classList.remove('is-leaving');
      backdrop.hidden = true;
      backdrop._cdxSheetLeave = null;
      if (done) done();
    }
    function onEnd(event) {
      if (event.target !== backdrop && !(event.target && event.target.classList && (event.target.classList.contains('mp-sheet') || event.target.classList.contains('mp-drawer')))) return;
      if (event.propertyName !== 'opacity' && event.propertyName !== 'transform') return;
      finish();
    }
    if (!motionEnabled()) {
      finish();
      return;
    }
    backdrop.addEventListener('transitionend', onEnd);
    var timer = global.setTimeout(finish, 400);
    backdrop._cdxSheetLeave = { timer: timer, onEnd: onEnd };
  }

  function clearViewMotion(node) {
    if (!node) return;
    node.classList.remove('is-view-leaving', 'is-view-entering', 'is-stagger-in');
    node.style.transition = '';
    node.style.transform = '';
    node.style.opacity = '';
  }

  var viewToken = 0;

  function transitionViews(fromEl, toEl, dir, done) {
    var main = global.document.getElementById('main');
    viewToken += 1;
    var token = viewToken;

    function finish() {
      if (token !== viewToken) return;
      if (main) main.classList.remove('is-view-transitioning');
      clearViewMotion(fromEl);
      clearViewMotion(toEl);
      if (toEl) toEl.classList.add('is-stagger-in');
      if (done) done();
      if (toEl) {
        global.setTimeout(function () {
          if (toEl) toEl.classList.remove('is-stagger-in');
        }, 420);
      }
    }

    if (!toEl) {
      finish();
      return;
    }

    if (!motionEnabled() || !fromEl || fromEl === toEl) {
      if (fromEl && fromEl !== toEl) {
        fromEl.hidden = true;
        fromEl.classList.remove('is-active');
        clearViewMotion(fromEl);
      }
      toEl.hidden = false;
      toEl.classList.add('is-active');
      clearViewMotion(toEl);
      finish();
      return;
    }

    if (main) main.classList.add('is-view-transitioning');
    fromEl.hidden = false;
    toEl.hidden = false;
    fromEl.classList.add('is-active', 'is-view-leaving');
    toEl.classList.add('is-active', 'is-view-entering');

    var fromX = dir >= 0 ? 28 : -28;
    toEl.style.transition = 'none';
    toEl.style.transform = 'translate3d(' + fromX + 'px,0,0)';
    toEl.style.opacity = '0';
    fromEl.style.transition = 'none';
    fromEl.style.transform = 'translate3d(0,0,0)';
    fromEl.style.opacity = '1';
    void toEl.offsetWidth;

    global.requestAnimationFrame(function () {
      if (token !== viewToken) return;
      void toEl.offsetWidth;
      global.requestAnimationFrame(function () {
        if (token !== viewToken) return;
        var timing = 'transform calc(var(--cdx-duration-view) * var(--cdx-motion-duration-scale)) var(--cdx-ease-glide), opacity calc(var(--cdx-duration-view) * var(--cdx-motion-duration-scale)) var(--cdx-ease-glide)';
        toEl.style.transition = timing;
        toEl.style.transform = 'translate3d(0,0,0)';
        toEl.style.opacity = '1';
        fromEl.style.transition = timing;
        fromEl.style.transform = 'translate3d(' + (-fromX) + 'px,0,0)';
        fromEl.style.opacity = '0';
      });
    });

    function onEnd(event) {
      if (token !== viewToken) return;
      if (event.target !== fromEl && event.target !== toEl) return;
      if (event.propertyName !== 'opacity' && event.propertyName !== 'transform') return;
      fromEl.removeEventListener('transitionend', onEnd);
      toEl.removeEventListener('transitionend', onEnd);
      finish();
    }
    fromEl.addEventListener('transitionend', onEnd);
    toEl.addEventListener('transitionend', onEnd);
    global.setTimeout(function () {
      if (token !== viewToken) return;
      finish();
    }, 460);
  }

  function cancelViewTransition() {
    viewToken += 1;
    var main = global.document.getElementById('main');
    if (main) main.classList.remove('is-view-transitioning');
    var views = global.document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) clearViewMotion(views[i]);
  }

  var existing = global.SuperioMotion || {};
  existing.enabled = motionEnabled;
  existing.springTo = springTo;
  existing.popEnter = popEnter;
  existing.popLeave = popLeave;
  existing.sheetEnter = sheetEnter;
  existing.sheetLeave = sheetLeave;
  existing.transitionViews = transitionViews;
  existing.cancelViewTransition = cancelViewTransition;
  existing.snapSprings = snapSprings;
  existing.tokens = {
    sheet: { stiffness: 460, damping: 38 },
    camera: { stiffness: 210, damping: 30 },
    press: { stiffness: 720, damping: 52 }
  };
  global.SuperioMotion = existing;

  function onMotionChange() {
    if (!motionEnabled()) {
      snapSprings();
      cancelViewTransition();
    }
  }
  if (reducedQuery) {
    if (reducedQuery.addEventListener) reducedQuery.addEventListener('change', onMotionChange);
    else if (reducedQuery.addListener) reducedQuery.addListener(onMotionChange);
  }
  if (global.MutationObserver && global.document && global.document.documentElement) {
    try {
      var observer = new global.MutationObserver(onMotionChange);
      observer.observe(global.document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    } catch (e) { /* ignore */ }
  }
})(window);

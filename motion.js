/* motion.js — CDX spring physics, pop surfaces, and view-stage helpers.
 * SuperioMotion.enabled() is the live gate: html[data-motion="off"] and
 * prefers-reduced-motion both snap to the end state.
 *
 * Enter/exit always keep the node in the DOM until the transition finishes.
 * Never set [hidden] or display:none before the exit interpolation completes.
 */
(function (global) {
  'use strict';
  if (global.SuperioMotion && global.SuperioMotion.springTo && global.SuperioMotion.playScreen) return;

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

  function durationMs(name, fallback) {
    var n = readToken(name, fallback);
    var scale = readToken('--cdx-motion-duration-scale', 1);
    if (!motionEnabled()) return 0;
    return Math.max(0, Math.round(n * (isFinite(scale) ? scale : 1)));
  }

  function afterPaint(fn) {
    global.requestAnimationFrame(function () {
      try { void global.document.body.offsetWidth; } catch (e) { /* ignore */ }
      global.requestAnimationFrame(fn);
    });
  }

  function showNode(el) {
    if (!el) return;
    el.hidden = false;
    if (el.removeAttribute) el.removeAttribute('hidden');
    el.style.removeProperty('display');
  }

  function hideNode(el) {
    if (!el) return;
    el.hidden = true;
  }

  var springs = [];

  function springTo(state, target, options) {
    options = options || {};
    var stiffness = options.stiffness != null ? options.stiffness : readToken('--cdx-motion-camera-stiffness', 170);
    var damping = options.damping != null ? options.damping : readToken('--cdx-motion-camera-damping', 26);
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

  function clearTimerBag(el, key) {
    if (!el || !el[key]) return;
    if (el[key].timer) global.clearTimeout(el[key].timer);
    if (el[key].onEnd) el.removeEventListener('transitionend', el[key].onEnd);
    el[key] = null;
  }

  function popEnter(el) {
    if (!el) return;
    clearTimerBag(el, '_cdxHide');
    showNode(el);
    el.classList.add('cdx-pop');
    el.classList.remove('is-leaving');
    if (!motionEnabled()) {
      el.classList.add('is-in');
      return;
    }
    el.classList.remove('is-in');
    void el.offsetWidth;
    var stamp = (el._cdxEnter || 0) + 1;
    el._cdxEnter = stamp;
    afterPaint(function () {
      if (el._cdxEnter !== stamp) return;
      el.classList.add('is-in');
    });
  }

  function popLeave(el, done) {
    if (!el) {
      if (done) done();
      return;
    }
    el._cdxEnter = (el._cdxEnter || 0) + 1;
    clearTimerBag(el, '_cdxHide');
    el.classList.remove('is-in');
    el.classList.add('is-leaving');
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      clearTimerBag(el, '_cdxHide');
      el.classList.remove('is-leaving');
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
    var timer = global.setTimeout(finish, durationMs('--cdx-duration-pop', 380) + 80);
    el._cdxHide = { timer: timer, onEnd: onEnd };
  }

  function sheetEnter(backdrop) {
    if (!backdrop) return;
    clearTimerBag(backdrop, '_cdxSheetLeave');
    showNode(backdrop);
    backdrop.classList.remove('is-leaving');
    if (!motionEnabled()) {
      backdrop.classList.add('is-in');
      return;
    }
    backdrop.classList.remove('is-in');
    void backdrop.offsetWidth;
    var stamp = (backdrop._cdxSheetEnter || 0) + 1;
    backdrop._cdxSheetEnter = stamp;
    afterPaint(function () {
      if (backdrop._cdxSheetEnter !== stamp) return;
      backdrop.classList.add('is-in');
    });
  }

  function sheetLeave(backdrop, done) {
    if (!backdrop) {
      if (done) done();
      return;
    }
    if (backdrop.hidden && !backdrop.classList.contains('is-in') && !backdrop.classList.contains('is-leaving')) {
      if (done) done();
      return;
    }
    backdrop._cdxSheetEnter = (backdrop._cdxSheetEnter || 0) + 1;
    clearTimerBag(backdrop, '_cdxSheetLeave');
    showNode(backdrop);
    backdrop.classList.remove('is-in');
    backdrop.classList.add('is-leaving');
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      clearTimerBag(backdrop, '_cdxSheetLeave');
      backdrop.classList.remove('is-leaving');
      hideNode(backdrop);
      backdrop._cdxSheetLeave = null;
      if (done) done();
    }
    function onEnd(event) {
      if (!event || !event.target) return;
      if (event.target !== backdrop && !(event.target.classList && (event.target.classList.contains('mp-sheet') || event.target.classList.contains('mp-drawer') || event.target.classList.contains('cdx-ws__sheet') || event.target.classList.contains('cdx-ws__explorer')))) return;
      if (event.propertyName !== 'opacity' && event.propertyName !== 'transform') return;
      finish();
    }
    if (!motionEnabled()) {
      finish();
      return;
    }
    backdrop.addEventListener('transitionend', onEnd);
    var timer = global.setTimeout(finish, durationMs('--cdx-duration-sheet', 480) + 90);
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
    var duration = durationMs('--cdx-duration-view', 460);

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
        }, 520);
      }
    }

    if (!toEl) {
      finish();
      return;
    }

    if (!motionEnabled() || !fromEl || fromEl === toEl) {
      if (fromEl && fromEl !== toEl) {
        hideNode(fromEl);
        fromEl.classList.remove('is-active');
        clearViewMotion(fromEl);
      }
      showNode(toEl);
      toEl.classList.add('is-active');
      clearViewMotion(toEl);
      finish();
      return;
    }

    if (main) main.classList.add('is-view-transitioning');
    showNode(fromEl);
    showNode(toEl);
    fromEl.classList.add('is-active', 'is-view-leaving');
    toEl.classList.add('is-active', 'is-view-entering');

    var width = (main && main.clientWidth) || global.innerWidth || 390;
    var travel = Math.max(56, Math.round(width * 0.18));
    var fromX = dir >= 0 ? travel : -travel;
    toEl.style.transition = 'none';
    toEl.style.transform = 'translate3d(' + fromX + 'px,0,0) scale(0.985)';
    toEl.style.opacity = '0';
    fromEl.style.transition = 'none';
    fromEl.style.transform = 'translate3d(0,0,0) scale(1)';
    fromEl.style.opacity = '1';
    void toEl.offsetWidth;

    afterPaint(function () {
      if (token !== viewToken) return;
      var timing = 'transform ' + duration + 'ms var(--cdx-ease-glide), opacity ' + duration + 'ms var(--cdx-ease-glide)';
      toEl.style.transition = timing;
      toEl.style.transform = 'translate3d(0,0,0) scale(1)';
      toEl.style.opacity = '1';
      fromEl.style.transition = timing;
      fromEl.style.transform = 'translate3d(' + (-fromX) + 'px,0,0) scale(0.985)';
      fromEl.style.opacity = '0';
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
    }, duration + 90);
  }

  function cancelViewTransition() {
    viewToken += 1;
    var main = global.document.getElementById('main');
    if (main) main.classList.remove('is-view-transitioning');
    var views = global.document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) clearViewMotion(views[i]);
  }

  function playScreen(el, dir, done) {
    if (!el) {
      if (done) done();
      return;
    }
    el._cdxScreen = (el._cdxScreen || 0) + 1;
    var token = el._cdxScreen;
    showNode(el);
    el.classList.remove('is-screen-leaving');
    el.classList.add('is-screen-entering');
    if (!motionEnabled()) {
      el.classList.remove('is-screen-entering');
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      if (done) done();
      return;
    }
    var duration = durationMs('--cdx-duration-screen', 480);
    var fromX = dir === 'back' ? -Math.max(48, Math.round((global.innerWidth || 390) * 0.16)) : Math.max(56, Math.round((global.innerWidth || 390) * 0.22));
    el.style.transition = 'none';
    el.style.transform = 'translate3d(' + fromX + 'px,0,0) scale(0.982)';
    el.style.opacity = '0';
    void el.offsetWidth;
    afterPaint(function () {
      if (token !== el._cdxScreen) return;
      el.style.transition = 'transform ' + duration + 'ms var(--cdx-ease-glide), opacity ' + duration + 'ms var(--cdx-ease-glide)';
      el.style.transform = 'translate3d(0,0,0) scale(1)';
      el.style.opacity = '1';
    });
    global.setTimeout(function () {
      if (token !== el._cdxScreen) return;
      el.classList.remove('is-screen-entering');
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      if (done) done();
    }, duration + 80);
  }

  function dismissScreen(el, dir, done) {
    if (!el) {
      if (done) done();
      return;
    }
    el._cdxScreen = (el._cdxScreen || 0) + 1;
    var token = el._cdxScreen;
    el.classList.remove('is-screen-entering');
    el.classList.add('is-screen-leaving');
    if (!motionEnabled()) {
      el.classList.remove('is-screen-leaving');
      if (done) done();
      return;
    }
    var duration = durationMs('--cdx-duration-screen', 480);
    var toX = dir === 'back' ? Math.max(56, Math.round((global.innerWidth || 390) * 0.22)) : -Math.max(48, Math.round((global.innerWidth || 390) * 0.16));
    el.style.transition = 'transform ' + duration + 'ms var(--cdx-ease-glide), opacity ' + duration + 'ms var(--cdx-ease-glide)';
    el.style.transform = 'translate3d(' + toX + 'px,0,0) scale(0.982)';
    el.style.opacity = '0';
    global.setTimeout(function () {
      if (token !== el._cdxScreen) return;
      el.classList.remove('is-screen-leaving');
      if (done) done();
    }, duration + 80);
  }

  function leaveThen(el, className, ms, done) {
    if (!el) {
      if (done) done();
      return;
    }
    if (!motionEnabled()) {
      if (done) done();
      return;
    }
    el.classList.add(className || 'is-leaving');
    global.setTimeout(function () {
      if (done) done();
    }, (ms || durationMs('--cdx-duration-sheet', 480)) + 40);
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
  existing.playScreen = playScreen;
  existing.dismissScreen = dismissScreen;
  existing.leaveThen = leaveThen;
  existing.afterPaint = afterPaint;
  existing.durationMs = durationMs;
  existing.snapSprings = snapSprings;
  existing.tokens = {
    sheet: { stiffness: 280, damping: 32 },
    camera: { stiffness: 170, damping: 26 },
    press: { stiffness: 520, damping: 42 }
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

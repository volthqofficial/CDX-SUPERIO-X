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
    var stiffness = options.stiffness != null ? options.stiffness : readToken('--cdx-motion-camera-stiffness', 140);
    var damping = options.damping != null ? options.damping : readToken('--cdx-motion-camera-damping', 24);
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
    var timer = global.setTimeout(finish, durationMs('--cdx-duration-pop', 575) + 120);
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
    var timer = global.setTimeout(finish, durationMs('--cdx-duration-sheet', 750) + 130);
    backdrop._cdxSheetLeave = { timer: timer, onEnd: onEnd };
  }

  function clearViewMotion(node) {
    if (!node) return;
    node.classList.remove('is-view-leaving', 'is-view-entering', 'is-stagger-in');
    node.style.transition = '';
    node.style.transform = '';
    node.style.opacity = '';
    node.style.willChange = '';
    node.style.removeProperty('position');
    node.style.removeProperty('left');
    node.style.removeProperty('top');
    node.style.removeProperty('right');
    node.style.removeProperty('bottom');
    node.style.removeProperty('width');
    node.style.removeProperty('height');
    node.style.removeProperty('margin');
    node.style.removeProperty('overflow');
    node.style.removeProperty('box-sizing');
    node.style.removeProperty('pointer-events');
    node.style.removeProperty('background-color');
    node.style.removeProperty('z-index');
    node.style.removeProperty('isolation');
    node.style.removeProperty('visibility');
  }

  function appBackground() {
    try {
      var bg = global.getComputedStyle(global.document.body).backgroundColor;
      if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') return bg;
    } catch (e) { /* fall through */ }
    try {
      var token = global.getComputedStyle(global.document.documentElement).getPropertyValue('--bg');
      if (token && token.trim()) return token.trim();
    } catch (e2) { /* fall through */ }
    return '#000';
  }

  function setViewLayer(el, zIndex, opaque) {
    if (!el) return;
    /* Incoming layer stays opaque so Marketplace cannot bleed through
       Search (or any other pair). Outgoing stays painted underneath
       until the glide ends, then settleOutgoing hides it completely. */
    el.style.setProperty('z-index', String(zIndex), 'important');
    if (opaque) el.style.setProperty('background-color', appBackground(), 'important');
    else el.style.removeProperty('background-color');
    el.style.setProperty('isolation', 'isolate');
  }

  /* Lift the leaving section out of flow at its exact current
     rect, so the entering section can take its place in flow
     while both are visible. Without this the two sections stack
     vertically and the page height jumps. The node itself is
     never moved in the DOM, so video/banner state survives. */
  function parkOutgoing(el) {
    var rect = el.getBoundingClientRect();
    if (!rect || rect.width < 1 || rect.height < 1) return false;
    var parent = el.offsetParent;
    var left, top;
    if (parent) {
      var parentRect = parent.getBoundingClientRect();
      left = rect.left - parentRect.left - (parent.clientLeft || 0) + (parent.scrollLeft || 0);
      top = rect.top - parentRect.top - (parent.clientTop || 0) + (parent.scrollTop || 0);
    } else {
      left = rect.left + (global.pageXOffset || 0);
      top = rect.top + (global.pageYOffset || 0);
    }
    el.style.setProperty('position', 'absolute', 'important');
    el.style.setProperty('left', left + 'px', 'important');
    el.style.setProperty('top', top + 'px', 'important');
    el.style.setProperty('right', 'auto', 'important');
    el.style.setProperty('bottom', 'auto', 'important');
    el.style.setProperty('width', rect.width + 'px', 'important');
    el.style.setProperty('height', rect.height + 'px', 'important');
    el.style.setProperty('margin', '0', 'important');
    el.style.setProperty('overflow', 'visible', 'important');
    el.style.setProperty('box-sizing', 'border-box', 'important');
    return true;
  }

  /* A transform on a section re-anchors every position:fixed
     descendant to the section box instead of the viewport.
     That is the Code + button jumping to mid-screen: the
     section box is only as tall as its content. Pin those
     descendants back to their resting screen position with a
     constant counter-translate for the whole glide. The
     correction stays constant because the glide offset and
     the anchor offset cancel out. */
  function collectFixedDescendants(root) {
    var cached = root._cdxFixedEls;
    if (cached) {
      var valid = true;
      for (var i = 0; i < cached.length; i++) {
        if (!cached[i].isConnected || !root.contains(cached[i])) { valid = false; break; }
      }
      if (valid) return cached;
    }
    var found = [];
    /* Candidates only. Scanning every descendant with
       getComputedStyle at tap time blocked the main thread
       for ~90ms on Search/Marketplace: the pill moved, the
       section froze, then jumped in mid-fade. */
    var all = root.querySelectorAll ? root.querySelectorAll(
      '.code-fab, [class*="fab"], [class*="Fab"]') : [];
    for (var j = 0; j < all.length; j++) {
      var pos = '';
      try { pos = global.getComputedStyle(all[j]).position; } catch (e) { /* ignore */ }
      if (pos === 'fixed') found.push(all[j]);
    }
    root._cdxFixedEls = found;
    return found;
  }

  function pinFixedDescendants(root, finals, offsetX, store) {
    for (var i = 0; i < finals.length; i++) {
      var el = finals[i].el;
      var rect = el.getBoundingClientRect();
      var dx = finals[i].left + offsetX - rect.left;
      var dy = finals[i].top - rect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      var existing = null;
      for (var k = 0; k < store.length; k++) if (store[k].el === el) existing = store[k];
      if (!existing) {
        existing = { el: el, transform: el.style.transform, transition: el.style.transition, dx: 0, dy: 0 };
        store.push(existing);
      }
      existing.dx += dx;
      existing.dy += dy;
      el.style.transition = 'none';
      el.style.transform = 'translate3d(' + existing.dx + 'px,' + existing.dy + 'px,0)' +
        (existing.transform ? ' ' + existing.transform : '');
    }
  }

  function restorePinned(store) {
    if (!store) return;
    for (var i = 0; i < store.length; i++) {
      store[i].el.style.transform = store[i].transform;
      store[i].el.style.transition = store[i].transition;
    }
    store.length = 0;
  }

  function settleOutgoing(el) {
    if (!el) return;
    hideNode(el);
    el.classList.remove('is-active', 'is-view-entering', 'is-view-leaving');
    el.classList.add('is-cached');
    el.setAttribute('aria-hidden', 'true');
    try { el.inert = true; } catch (e) { /* ignore */ }
    clearViewMotion(el);
    el.style.setProperty('opacity', '0', 'important');
    el.style.setProperty('visibility', 'hidden', 'important');
    el.style.setProperty('pointer-events', 'none', 'important');
  }

  function hideInactiveViews(activeEl) {
    var views = global.document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) {
      if (views[i] !== activeEl) settleOutgoing(views[i]);
    }
  }

  var viewToken = 0;
  var currentViewAnimations = [];
  var activeViewTransition = null;

  function stopViewAnimation() {
    for (var i = 0; i < currentViewAnimations.length; i++) {
      try { currentViewAnimations[i].cancel(); } catch (e) { /* ignore */ }
    }
    currentViewAnimations = [];
    global.document.documentElement.classList.remove('is-view-transitioning');
  }

  /* Section switch matched to the reference video, measured
     frame by frame at 60fps:
       entering: ~72px directional travel, opacity full in
         ~130ms, settled by ~220ms, hard ease-out, no scale.
       leaving:  ~44px the opposite way, opacity drops to
         ~35% fast, then a long faint tail to ~350ms.
     Both layers are visible the whole time. Slowed right
     down from the reference timings and given a gentler
     easing: the expo curve did most of its travel in the
     first frames, and a heavy first render of the entering
     section ate exactly those frames, so it popped in.
     --cdx-duration-view is the entering duration; the
     leaving layer fades out a little sooner so dense
     sections do not ghost for the whole glide. */
  function transitionViews(fromEl, toEl, dir, done) {
    var main = global.document.getElementById('main');
    viewToken += 1;
    var token = viewToken;
    var duration = durationMs('--cdx-duration-view', 950);
    /* Leaving layer fades sooner than the glide so dense text
       does not ghost under the entering section. Slowed with
       the shared view duration so the crossfade stays even. */
    var exitDuration = Math.round(duration * (213 / 950)) || 0;
    var enterFade = Math.round(duration * (263 / 950)) || 0;
    if (!motionEnabled()) {
      exitDuration = 0;
      enterFade = 0;
    }

    /* Interrupt cleanly on rapid taps: kill the old animations
       and settle whichever layer the new switch does not reuse.
       Tapping back to the section that is still fading out
       reuses it as the entering layer instead of hiding it. */
    var prev = activeViewTransition;
    activeViewTransition = null;
    stopViewAnimation();
    if (prev) restorePinned(prev.pinned);
    if (prev) {
      if (prev.from && prev.from !== toEl && prev.from !== fromEl) settleOutgoing(prev.from);
      if (prev.to && prev.to !== toEl && prev.to !== fromEl) settleOutgoing(prev.to);
      if (prev.from === toEl || prev.to === toEl) clearViewMotion(toEl);
      if (prev.from === fromEl || prev.to === fromEl) clearViewMotion(fromEl);
    }

    var finished = false;
    function finish() {
      if (finished || token !== viewToken) return;
      finished = true;
      var pinned = activeViewTransition && activeViewTransition.pinned;
      activeViewTransition = null;
      stopViewAnimation();
      restorePinned(pinned);
      if (main) main.classList.remove('is-view-transitioning');
      if (fromEl && fromEl !== toEl) settleOutgoing(fromEl);
      if (toEl) {
        clearViewMotion(toEl);
        toEl.style.removeProperty('opacity');
        toEl.style.removeProperty('visibility');
        toEl.style.removeProperty('pointer-events');
      }
      hideInactiveViews(toEl);
      if (done) done();
    }

    if (!toEl) {
      finish();
      return;
    }

    var animate = motionEnabled() && fromEl && fromEl !== toEl && duration > 0;
    if (animate && main) main.classList.add('is-view-transitioning');
    if (animate && !parkOutgoing(fromEl)) {
      animate = false;
      if (main) main.classList.remove('is-view-transitioning');
    }

    showNode(toEl);
    toEl.classList.remove('is-view-leaving');
    toEl.classList.add('is-active', 'is-cached');
    if (animate) toEl.classList.add('is-view-entering');
    toEl.setAttribute('aria-hidden', 'false');
    try { toEl.inert = false; } catch (e) { /* ignore */ }
    toEl.style.transition = '';
    toEl.style.transform = '';
    toEl.style.removeProperty('opacity');
    toEl.style.removeProperty('visibility');
    toEl.style.removeProperty('pointer-events');
    toEl.style.opacity = '1';
    toEl.style.visibility = 'visible';
    setViewLayer(toEl, 2, true);

    if (fromEl && fromEl !== toEl) {
      fromEl.classList.remove('is-view-entering');
      if (animate) fromEl.classList.add('is-view-leaving');
      fromEl.setAttribute('aria-hidden', 'true');
      try { fromEl.inert = true; } catch (e) { /* ignore */ }
      setViewLayer(fromEl, 1, false);
    }

    var pinned = [];
    activeViewTransition = { from: fromEl, to: toEl, pinned: pinned };

    if (!animate) {
      finish();
      return;
    }

    /* No html-level class here anymore: toggling backdrop-filter
       off on every descendant forced a full style recalc and
       repaint at tap time and again at the end. That freeze,
       not the glide itself, was the unsmooth part. */

    var width = Math.max((main && main.clientWidth) || 0, global.innerWidth || 0, 390);
    /* Direction from DOM order, not the passed dir: in every
       recording, backward switches (Marketplace to Search,
       Code to Overview) entered from the right, so dir does
       not mean what this code assumed. Sections sit in nav
       order in the DOM, so document position is the truth. */
    var sign = 1;
    try {
      sign = (fromEl.compareDocumentPosition(toEl) & 4) ? 1 : -1;
    } catch (e) { sign = dir < 0 ? -1 : 1; }
    var enterX = sign * Math.max(44, Math.min(56, Math.round(width * 0.13)));

    toEl.style.willChange = 'transform';
    /* Incoming layer is opaque from the first frame and slides
       over the outgoing layer. Fading a transparent incoming
       view is what let Marketplace and Search paint together. */
    fromEl.style.willChange = 'opacity';
    fromEl.style.opacity = '1';

    /* Resting screen position of fixed descendants, measured
       before the glide transform re-anchors them. */
    toEl.style.transition = 'none';
    toEl.style.transform = '';
    toEl.style.opacity = '1';
    var fixedEls = collectFixedDescendants(toEl);
    var fixedFinals = [];
    for (var fi = 0; fi < fixedEls.length; fi++) {
      var fr = fixedEls[fi].getBoundingClientRect();
      fixedFinals.push({ el: fixedEls[fi], left: fr.left, top: fr.top });
    }

    /* Hold the start state inline and only start the clock
       on the next frame. If the entering section's first
       render blocks the main thread, the first painted frame
       is still the start of the glide instead of the middle
       of it. This is the pop-in fix. */
    toEl.style.transform = 'translate3d(' + enterX + 'px,0,0)';
    fromEl.style.transition = 'none';
    fromEl.style.transform = '';
    fromEl.style.opacity = '1';
    pinFixedDescendants(toEl, fixedFinals, enterX, pinned);
    void toEl.offsetWidth;

    afterPaint(function () {
      if (token !== viewToken) return;
      var ease = 'cubic-bezier(0.32, 0.72, 0, 1)';
      if (typeof toEl.animate === 'function' && typeof fromEl.animate === 'function') {
        var moveAnim = toEl.animate([
          { transform: 'translate3d(' + enterX + 'px, 0, 0)' },
          { transform: 'translate3d(0, 0, 0)' }
        ], { duration: duration, easing: ease, fill: 'both' });
        /* Incoming stays fully opaque. A fade from 0 made the
           incoming background transparent and ghosted the tab below. */
        var fadeAnim = toEl.animate([
          { opacity: 1 },
          { opacity: 1 }
        ], { duration: enterFade, easing: 'ease-out', fill: 'both' });
        var exitAnim = fromEl.animate([
          { opacity: 1 },
          { opacity: 1 }
        ], { duration: duration, easing: 'ease-out', fill: 'both' });
        currentViewAnimations = [moveAnim, fadeAnim, exitAnim];
        moveAnim.onfinish = function () { finish(); };
      } else {
        toEl.style.transition = 'transform ' + duration + 'ms ' + ease;
        toEl.style.transform = 'translate3d(0,0,0)';
        toEl.style.opacity = '1';
        fromEl.style.transition = 'none';
        fromEl.style.opacity = '1';
      }
    });

    global.setTimeout(function () { finish(); }, duration + 160);
  }

  function cancelViewTransition() {
    viewToken += 1;
    var active = activeViewTransition;
    activeViewTransition = null;
    stopViewAnimation();
    if (active) restorePinned(active.pinned);
    var main = global.document.getElementById('main');
    if (main) main.classList.remove('is-view-transitioning');
    if (active) {
      if (active.from && active.from !== active.to) settleOutgoing(active.from);
      if (active.to) {
        showNode(active.to);
        active.to.classList.add('is-active');
        clearViewMotion(active.to);
        active.to.style.removeProperty('opacity');
        active.to.style.removeProperty('visibility');
        active.to.style.removeProperty('pointer-events');
      }
      return;
    }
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
    var duration = durationMs('--cdx-duration-screen', 650);
    var fromX = dir === 'back' ? -Math.max(48, Math.round((global.innerWidth || 390) * 0.16)) : Math.max(56, Math.round((global.innerWidth || 390) * 0.22));
    el.style.transition = 'none';
    el.style.transform = 'translate3d(' + fromX + 'px,0,0) scale(0.982)';
    el.style.opacity = '0';
    void el.offsetWidth;
    afterPaint(function () {
      if (token !== el._cdxScreen) return;
      el.style.transition = 'transform ' + duration + 'ms var(--cdx-ease-glide), opacity ' + Math.round(duration * 0.42) + 'ms var(--cdx-ease-enter)';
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
    }, duration + 120);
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
    var duration = durationMs('--cdx-duration-screen', 650);
    var toX = dir === 'back' ? Math.max(56, Math.round((global.innerWidth || 390) * 0.22)) : -Math.max(48, Math.round((global.innerWidth || 390) * 0.16));
    el.style.transition = 'transform ' + duration + 'ms var(--cdx-ease-glide), opacity ' + Math.round(duration * 0.38) + 'ms var(--cdx-ease-leave)';
    el.style.transform = 'translate3d(' + toX + 'px,0,0) scale(0.982)';
    el.style.opacity = '0';
    global.setTimeout(function () {
      if (token !== el._cdxScreen) return;
      el.classList.remove('is-screen-leaving');
      if (done) done();
    }, duration + 120);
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
    }, (ms || durationMs('--cdx-duration-sheet', 750)) + 60);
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
    sheet: { stiffness: 230, damping: 30 },
    camera: { stiffness: 140, damping: 24 },
    press: { stiffness: 430, damping: 40 }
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

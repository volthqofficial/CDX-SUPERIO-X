/* settings-transitions.js — Settings section transitions.
 * SuperioMotion.enabled() is the live motion gate.
 * SuperioSettingsTransitions drives leave → one render → enter.
 * Never mounts two .settings-view nodes. No element.animate(), no rAF tweens.
 *
 * Wired from settings-view.js go()/close() and from navigation.js
 * (tab leave cancels; the reduced-motion listener calls SuperioMotion.sync()).
 */
(function (global) {
  'use strict';
  if (global.SuperioSettingsTransitions) return;

  var active = null;
  var generation = 0;

  function motionEnabled() {
    var root = global.document && global.document.documentElement;
    if (root && root.getAttribute('data-motion') === 'off') return false;
    try {
      if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    } catch (e) { /* matchMedia can throw in locked-down browsers */ }
    return true;
  }

  function depth(screen) {
    if (screen == null) return 0;
    if (screen === 'home') return 1;
    if (typeof screen === 'object') return 3;
    return 2;
  }

  function direction(from, to) {
    return depth(to) < depth(from) ? 'back' : 'fwd';
  }

  function sameScreen(a, b) {
    if (a === b) return true;
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      return a.url === b.url && a.titleKey === b.titleKey;
    }
    return false;
  }

  function viewOf(section) {
    if (!section || !section.querySelector) return null;
    return section.querySelector('.settings-view');
  }

  function strip(el) {
    if (!el || !el.classList) return;
    el.classList.remove('is-leave', 'is-enter-fwd', 'is-enter-back');
    if (el.removeAttribute) el.removeAttribute('data-settings-dir');
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') el.removeAttribute('aria-hidden');
    try { el.inert = false; } catch (e) { /* inert is optional */ }
  }

  function clearJob(job) {
    if (!job) return;
    if (job.timer) {
      global.clearTimeout(job.timer);
      job.timer = 0;
    }
    if (job.el && job.onEnd) {
      job.el.removeEventListener('animationend', job.onEnd);
      job.el.removeEventListener('transitionend', job.onEnd);
    }
    job.onEnd = null;
  }

  function readAnim(el) {
    var ms = 250;
    var plays = false;
    try {
      var cs = global.getComputedStyle(el);
      var name = (cs.animationName || '').split(',')[0].trim();
      plays = !!name && name !== 'none';
      var first = (cs.animationDuration || '').split(',')[0].trim();
      var n = parseFloat(first);
      if (first.indexOf('ms') !== -1) ms = n;
      else if (isFinite(n)) ms = n * 1000;
    } catch (e) { /* computed style unavailable */ }
    if (!isFinite(ms) || ms < 0) ms = 250;
    if (ms === 0) plays = false;
    return { ms: ms, plays: plays };
  }

  /* Drop listeners and classes. Does not render the pending screen. */
  function cancel() {
    generation += 1;
    if (!active) return;
    var job = active;
    active = null;
    clearJob(job);
    if (job.el && job.el.isConnected) strip(job.el);
  }

  /* Motion turned off mid-flight: jump to the screen the user already asked for. */
  function skipToFinal() {
    if (!active) return;
    var job = active;
    active = null;
    generation += 1;
    clearJob(job);
    if (job.phase === 'leave') {
      if (job.el && job.el.isConnected) strip(job.el);
      job.apply(job.to);
      job.afterSwap();
      return;
    }
    if (job.el && job.el.isConnected) strip(job.el);
  }

  /* A new go() landed while one was running: finish that layer, then let the caller start the next. */
  function finishPrevious() {
    if (!active) return;
    var job = active;
    active = null;
    generation += 1;
    clearJob(job);
    if (job.phase === 'leave') {
      if (job.el && job.el.isConnected) strip(job.el);
      job.apply(job.to);
      job.afterSwap();
      return;
    }
    if (job.el && job.el.isConnected) strip(job.el);
  }

  function watch(job, animName, done) {
    var token = job.token;

    function finish() {
      if (job.settled || token !== generation) return;
      job.settled = true;
      clearJob(job);
      if (active === job) active = null;
      done();
    }

    job.onEnd = function (e) {
      if (job.settled || token !== generation) return;
      if (!e || e.target !== job.el) return;
      if (e.type === 'animationend') {
        if (animName && e.animationName && e.animationName !== animName) return;
      } else if (e.type === 'transitionend') {
        if (e.propertyName !== 'transform' && e.propertyName !== 'opacity') return;
      } else {
        return;
      }
      finish();
    };

    job.el.addEventListener('animationend', job.onEnd);
    job.el.addEventListener('transitionend', job.onEnd);

    var info = readAnim(job.el);
    if (!info.plays) {
      finish();
      return;
    }
    job.timer = global.setTimeout(finish, info.ms + 80);
  }

  function begin(job, phase, className, animName, done) {
    job.phase = phase;
    job.token = generation;
    job.settled = false;
    job.timer = 0;
    active = job;
    job.el.classList.add(className);
    watch(job, animName, done);
  }

  function markLeaving(el, dir) {
    el.setAttribute('data-settings-dir', dir);
    el.setAttribute('aria-hidden', 'true');
    try { el.inert = true; } catch (e) { /* inert is optional */ }
  }

  function navigate(hooks) {
    if (!motionEnabled()) {
      cancel();
      hooks.apply(hooks.to);
      hooks.afterSwap();
      return;
    }

    if (active) finishPrevious();

    var from = hooks.getFrom();
    var to = hooks.to;
    var section = hooks.getSection();
    var el = viewOf(section);

    if (from == null || !el || sameScreen(from, to)) {
      cancel();
      hooks.apply(to);
      hooks.afterSwap();
      return;
    }

    var dir = direction(from, to);
    var job = {
      phase: 'leave',
      to: to,
      el: el,
      apply: hooks.apply,
      afterSwap: hooks.afterSwap,
      dir: dir
    };

    markLeaving(el, dir);
    begin(job, 'leave', 'is-leave', dir === 'back' ? 'settings-leave-back' : 'settings-leave-fwd', function () {
      if (!motionEnabled()) {
        hooks.apply(to);
        hooks.afterSwap();
        return;
      }
      hooks.apply(to);
      hooks.afterSwap();
      var nextEl = viewOf(hooks.getSection());
      if (!nextEl || !motionEnabled()) return;
      var enterJob = { phase: 'enter', to: to, el: nextEl, apply: hooks.apply, afterSwap: hooks.afterSwap, dir: dir };
      begin(
        enterJob,
        'enter',
        dir === 'back' ? 'is-enter-back' : 'is-enter-fwd',
        dir === 'back' ? 'settings-enter-back' : 'settings-enter-fwd',
        function () { strip(nextEl); }
      );
    });
  }

  function sync() {
    if (!motionEnabled()) skipToFinal();
  }

  global.SuperioMotion = {
    enabled: motionEnabled,
    sync: sync
  };

  global.SuperioSettingsTransitions = {
    navigate: navigate,
    cancel: cancel,
    skipToFinal: skipToFinal
  };

  function onMotionOff() {
    if (!motionEnabled()) skipToFinal();
  }

  if (global.matchMedia) {
    try {
      var mq = global.matchMedia('(prefers-reduced-motion: reduce)');
      if (mq.addEventListener) mq.addEventListener('change', onMotionOff);
      else if (mq.addListener) mq.addListener(onMotionOff);
    } catch (e) { /* ignore */ }
  }

  if (global.MutationObserver && global.document && global.document.documentElement) {
    try {
      var observer = new global.MutationObserver(onMotionOff);
      observer.observe(global.document.documentElement, {
        attributes: true,
        attributeFilter: ['data-motion']
      });
    } catch (e) { /* observing the root can fail in non-browser hosts */ }
  }

  if (global.SuperioSettings && typeof global.SuperioSettings.subscribe === 'function') {
    global.SuperioSettings.subscribe(function (path) {
      if (path === 'appearance.animations' || path === '*') onMotionOff();
    });
  }
})(window);

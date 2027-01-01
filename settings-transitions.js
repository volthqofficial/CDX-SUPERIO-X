/* settings-transitions.js — Settings section transitions.
 * SuperioMotion.enabled() is the live motion gate.
 * SuperioSettingsTransitions drives leave → one render → enter,
 * plus enter-on-open and exit-on-close.
 * Never mounts two .settings-view nodes. No element.animate(), no rAF tweens.
 */
(function(global) {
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
    el.classList.remove('is-leave', 'is-enter-fwd', 'is-enter-back', 'is-exit');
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
      void el.offsetWidth;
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

  function cancel() {
    generation += 1;
    if (!active) return;
    var job = active;
    active = null;
    clearJob(job);
    if (job.el && job.el.isConnected) strip(job.el);
    var host = job.el && job.el.parentNode;
    if (host) {
      removeGhosts(host);
      if (host.classList) host.classList.remove('is-settings-closing');
    }
  }

  function skipToFinal() {
    if (!active) return;
    var job = active;
    active = null;
    generation += 1;
    clearJob(job);
    if (job.phase === 'leave' || job.phase === 'exit') {
      if (job.el && job.el.isConnected) strip(job.el);
      if (job.afterLeave) job.afterLeave();
      else {
        job.apply(job.to);
        job.afterSwap();
      }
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

    job.onEnd = function(e) {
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
    try { void job.el.offsetWidth; } catch (e) { /* force style flush before watch */ }
    watch(job, animName, done);
  }

  function markLeaving(el, dir) {
    el.setAttribute('data-settings-dir', dir);
    el.setAttribute('aria-hidden', 'true');
    try { el.inert = true; } catch (e) { /* inert is optional */ }
  }

  function removeGhosts(section) {
    if (!section || !section.querySelectorAll) return;
    var ghosts = section.querySelectorAll('.settings-transition-ghost');
    for (var i = 0; i < ghosts.length; i++) {
      if (ghosts[i].parentNode) ghosts[i].parentNode.removeChild(ghosts[i]);
    }
  }

  function makeGhost(el) {
    if (!el || !el.cloneNode) return null;
    var ghost = el.cloneNode(true);
    ghost.classList.remove('settings-view', 'is-leave', 'is-enter-fwd', 'is-enter-back', 'is-exit', 'is-in');
    ghost.classList.add('settings-transition-ghost');
    ghost.removeAttribute('data-screen');
    ghost.setAttribute('aria-hidden', 'true');
    try { ghost.inert = true; } catch (e) { /* optional */ }
    return ghost;
  }

  function playEnter(section, dir, done) {
    var el = viewOf(section);
    if (!el || !motionEnabled()) {
      if (done) done();
      return;
    }
    var job = {
      phase: 'enter',
      to: null,
      el: el,
      apply: function () {},
      afterSwap: function () {},
      dir: dir
    };
    begin(
      job,
      'enter',
      dir === 'back' ? 'is-enter-back' : 'is-enter-fwd',
      dir === 'back' ? 'settings-enter-back' : 'settings-enter-fwd',
      function () { strip(el); if (done) done(); }
    );
  }

  function navigate(hooks) {
    if (!motionEnabled()) {
      cancel();
      removeGhosts(hooks.getSection());
      hooks.apply(hooks.to);
      hooks.afterSwap();
      return;
    }

    if (active) {
      var interruptedFrom = hooks.getFrom();
      cancel();
      removeGhosts(hooks.getSection());
      hooks.apply(hooks.to);
      hooks.afterSwap();
      playEnter(hooks.getSection(), direction(interruptedFrom, hooks.to));
      return;
    }

    var from = hooks.getFrom();
    var to = hooks.to;
    var section = hooks.getSection();
    var el = viewOf(section);

    if (from == null || !el || sameScreen(from, to)) {
      cancel();
      hooks.apply(to);
      hooks.afterSwap();
      if (from == null) playEnter(section, 'fwd');
      return;
    }

    var dir = direction(from, to);
    var ghost = makeGhost(el);
    if (ghost && section) {
      removeGhosts(section);
      section.appendChild(ghost);
      ghost.classList.add('is-leave');
      ghost.setAttribute('data-settings-dir', dir);
    }

    hooks.apply(to);
    hooks.afterSwap();
    var nextEl = viewOf(hooks.getSection());
    if (!nextEl) {
      removeGhosts(section);
      return;
    }

    var job = {
      phase: 'enter',
      to: to,
      el: nextEl,
      apply: hooks.apply,
      afterSwap: hooks.afterSwap,
      dir: dir
    };
    begin(
      job,
      'enter',
      dir === 'back' ? 'is-enter-back' : 'is-enter-fwd',
      dir === 'back' ? 'settings-enter-back' : 'settings-enter-fwd',
      function() {
        strip(nextEl);
        removeGhosts(hooks.getSection());
      }
    );
  }

  function exit(section, done) {
    var el = viewOf(section);
    if (!el || !motionEnabled()) {
      if (done) done();
      return;
    }
    if (active) cancel();
    var job = {
      phase: 'exit',
      to: null,
      el: el,
      apply: function () {},
      afterSwap: function () {},
      dir: 'back',
      afterLeave: done
    };
    markLeaving(el, 'back');
    if (section) section.classList.add('is-settings-closing');
    begin(job, 'exit', 'is-exit', 'settings-leave-back', function () {
      if (section) section.classList.remove('is-settings-closing');
      if (el.isConnected) strip(el);
      if (done) done();
    });
  }

  function sync() {
    if (!motionEnabled()) skipToFinal();
  }

  var motionApi = global.SuperioMotion || {};
  motionApi.enabled = motionEnabled;
  var previousSync = motionApi.sync;
  motionApi.sync = function () {
    if (typeof previousSync === 'function' && previousSync !== sync) previousSync();
    sync();
  };
  global.SuperioMotion = motionApi;

  global.SuperioSettingsTransitions = {
    navigate: navigate,
    cancel: cancel,
    skipToFinal: skipToFinal,
    exit: exit,
    playEnter: playEnter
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
    global.SuperioSettings.subscribe(function(path) {
      if (path === 'appearance.animations' || path === '*') onMotionOff();
    });
  }
})(window);

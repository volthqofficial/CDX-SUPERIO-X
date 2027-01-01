/* settings-view.js — SUPERIO-X · Settings screens inside the YOU view.
 * profile.js hands over its <section id="view-you"> while Settings is open.
 * Exposes window.AppSettings: open(section, categoryId), close(), isOpen(), render(section).
 */
(function (global) {
  'use strict';
  if (global.AppSettings) return;

  var section = null;
  var screen = null; // null = closed | 'home' | category id | { doc }
  var boundEl = null;
  var openerAction = null;
  var openedDirect = false; // category opened from the YOU list, not Settings home
  var youScroll = 0;
  var themePrev = null; // last appearance.theme, for the light<->dark eclipse flash
  var themeEclipseTimer = 0;
  /* Icons for the glass toggle. Sun / moon match the reference; the
   * eclipse ring is the System (centre) state. */
  var SUN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>';
  var MOON_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.6 15.2A9.2 9.2 0 0 1 8.8 3.4a.6.6 0 0 0-.7-.7 10.2 10.2 0 1 0 12.8 12.8.6.6 0 0 0-.3-.3z"/></svg>';
  var CHEV = '<svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>';
  var BACK = '<svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>';
  /* Decorative category glyphs. Order of categories stays the registry order. */
  var ICONS = {
    appearance: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    security: '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    notifications: '<svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 7h18s-3 0-3-7"/><path d="M13.7 21a2 2 0 01-3.4 0"/></svg>',
    account: '<svg viewBox="0 0 24 24"><path d="M20 21a8 8 0 10-16 0"/><circle cx="12" cy="8" r="4"/></svg>',
    integrations: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 007.5.5l2-2a5 5 0 00-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 00-7.5-.5l-2 2a5 5 0 007 7l1.2-1.2"/></svg>',
    connectors: '<svg viewBox="0 0 24 24"><path d="M8 8V4M16 8V4M7 8h10v4a5 5 0 01-10 0V8zM12 17v3"/></svg>',
    data: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>',
    billing: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>',
    developer: '<svg viewBox="0 0 24 24"><polyline points="8 8 4 12 8 16"/><polyline points="16 8 20 12 16 16"/><line x1="13" y1="6" x2="11" y2="18"/></svg>',
    about: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 8h.01"/></svg>'
  };
  var HOME_GROUPS = [
    ['appearance', 'security', 'notifications'],
    ['account', 'integrations', 'connectors'],
    ['data', 'billing'],
    ['developer', 'about']
  ];

  function t(key, vars) { return global.SuperioI18n ? global.SuperioI18n.t(key, vars) : key; }
  function reg() { return global.SuperioSettingsRegistry; }
  function store() { return global.SuperioSettings; }
  function dataApi() { return global.SuperioSettingsData; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    if (global.AppProfile && global.AppProfile.toast) global.AppProfile.toast(msg);
  }
  function itemKey(it) { return it.setting || it.id; }

  /* ---------------- rows ---------------- */
  function rowText(key, extra) {
    var desc = t('desc.' + key);
    return '<span class="settings-row-text"><span class="settings-row-label">' + esc(t('item.' + key)) + '</span>' +
      (desc !== 'desc.' + key ? '<span class="settings-row-desc">' + esc(desc) + '</span>' : '') +
      (extra || '') + '</span>';
  }

  /* Glass pill toggle. Writes appearance.theme via the same
   * data-setting / data-value attributes the old segmented control
   * used, so onClick() needs no change. The knob position, track
   * background and knob icon all come from data-active on .theme-toggle.
   * Order on screen is light | auto | dark. */
  function themeToggleHtml(it, cur) {
    var value = (cur === 'light' || cur === 'dark' || cur === 'auto') ? cur : 'auto';
    var hint = '';
    if (global.SuperioAppearance && !global.SuperioAppearance.manualThemeSupported()) {
      hint = '<span class="settings-row-desc settings-warn">' + esc(t('hint.themeFile')) + '</span>';
    }
    function hit(v, cls) {
      var on = v === value;
      return '<button type="button" role="radio" aria-checked="' + on + '" aria-label="' +
        esc(t('item.' + itemKey(it)) + ' — ' + t('val.' + v)) + '" class="theme-toggle__hit theme-toggle__hit--' + cls +
        (on ? ' is-on' : '') + '" data-setting="' + esc(it.setting) + '" data-value="' + esc(v) +
        '" data-fid="' + esc(it.setting + ':' + v) + '"></button>';
    }
    return '<div class="settings-row settings-row--stack settings-row--theme">' + rowText(itemKey(it), hint) +
      '<div class="theme-toggle" role="radiogroup" aria-label="' + esc(t('item.' + itemKey(it))) +
      '" data-active="' + esc(value) + '" data-fid="' + esc(it.setting) + '">' +
      '<span class="theme-toggle__bg theme-toggle__bg--light" aria-hidden="true"></span>' +
      '<span class="theme-toggle__bg theme-toggle__bg--dark" aria-hidden="true"></span>' +
      '<span class="theme-toggle__sheen" aria-hidden="true"></span>' +
      '<span class="theme-toggle__track-icon theme-toggle__track-icon--sun" aria-hidden="true">' + SUN_SVG + '</span>' +
      '<span class="theme-toggle__track-icon theme-toggle__track-icon--moon" aria-hidden="true">' + MOON_SVG + '</span>' +
      '<span class="theme-toggle__knob" aria-hidden="true">' +
      '<span class="theme-toggle__icon theme-toggle__icon--sun">' + SUN_SVG + '</span>' +
      '<span class="theme-toggle__icon theme-toggle__icon--moon">' + MOON_SVG + '</span>' +
      '<span class="theme-toggle__icon theme-toggle__icon--eclipse"></span>' +
      '</span>' +
      hit('light', 'light') + hit('auto', 'auto') + hit('dark', 'dark') +
      '</div>' +
      '<div class="theme-toggle__labels" aria-hidden="true">' +
      '<span' + (value === 'light' ? ' class="is-on"' : '') + '>' + esc(t('val.light')) + '</span>' +
      '<span' + (value === 'auto' ? ' class="is-on"' : '') + '>' + esc(t('val.auto')) +
      '<span class="theme-toggle__sys theme-toggle__sys--light">' + esc(t('val.light')) + '</span>' +
      '<span class="theme-toggle__sys theme-toggle__sys--dark">' + esc(t('val.dark')) + '</span></span>' +
      '<span' + (value === 'dark' ? ' class="is-on"' : '') + '>' + esc(t('val.dark')) + '</span>' +
      '</div></div>';
  }

  function rowHtml(it) {
    var key = itemKey(it);
    var s = store();
    if (it.type === 'theme') {
      return themeToggleHtml(it, s ? s.get(it.setting) : 'auto');
    }
    if (it.type === 'choice') {
      var cur = s ? s.get(it.setting) : null;
      var hint = '';
      if (it.setting === 'appearance.theme' && global.SuperioAppearance && !global.SuperioAppearance.manualThemeSupported()) {
        hint = '<span class="settings-row-desc settings-warn">' + esc(t('hint.themeFile')) + '</span>';
      }
      var activeIndex = it.options.indexOf(cur);
      if (activeIndex < 0) activeIndex = 0;
      var btns = it.options.map(function (v) {
        var on = v === cur;
        return '<button type="button" role="radio" aria-checked="' + on + '" class="settings-seg' + (on ? ' is-on' : '') +
          '" data-setting="' + esc(it.setting) + '" data-value="' + esc(v) + '" data-fid="' + esc(it.setting + ':' + v) + '">' +
          esc(t('val.' + v)) + '</button>';
      }).join('');
      return '<div class="settings-row settings-row--stack">' + rowText(key, hint) +
        '<div class="settings-segmented" role="radiogroup" aria-label="' + esc(t('item.' + key)) + '"' +
        ' style="--seg-count:' + it.options.length + '">' +
        '<span class="settings-segmented-indicator" aria-hidden="true"' +
        ' style="transform:translate3d(' + (activeIndex * 100) + '%,0,0)"></span>' +
        btns + '</div></div>';
    }
    if (it.type === 'toggle') {
      var val = !!(s && s.get(it.setting));
      return '<button type="button" class="settings-row" role="switch" aria-checked="' + val + '" data-toggle="' +
        esc(it.setting) + '" data-fid="' + esc(it.setting) + '">' + rowText(key) +
        '<span class="settings-switch' + (val ? ' is-on' : '') + '" aria-hidden="true"></span></button>';
    }
    if (it.type === 'action') {
      return '<button type="button" class="settings-row' + (it.danger ? ' settings-row--danger' : '') + '" data-action="' +
        esc(it.id) + '" data-fid="' + esc(it.id) + '">' + rowText(key) + '<span class="settings-chevron">' + CHEV + '</span></button>';
    }
    if (it.type === 'info') {
      return '<div class="settings-row">' + rowText(key) + '<span class="settings-value">' + esc(it.value(t)) + '</span></div>';
    }
    if (it.type === 'locked') {
      return '<div class="settings-row is-locked" aria-disabled="true">' + rowText(key) +
        '<span class="settings-badge settings-badge--' + esc(it.status) + '">' + esc(t('status.' + it.status)) + '</span></div>';
    }
    if (it.type === 'custom') {
      return '<div class="settings-row settings-row--stack" data-custom="' + esc(it.id) + '">' + it.render(ui) + '</div>';
    }
    return '';
  }

  /* ---------------- screens ---------------- */
  function header(titleKey, backTo) {
    return '<div class="settings-header"><button type="button" class="settings-back" data-nav="' + backTo + '" aria-label="' +
      esc(t('settings.back')) + '">' + BACK + '<span>' + esc(t('settings.back')) + '</span></button>' +
      '<h2 class="settings-title" tabindex="-1">' + esc(t(titleKey)) + '</h2></div>';
  }

  function navRow(c) {
    var hint = reg().allLocked(c) ? '<span class="settings-row-desc">' + esc(t('status.backend')) + '</span>' : '';
    var icon = ICONS[c.id] ? '<span class="settings-icon" aria-hidden="true">' + ICONS[c.id] + '</span>' : '';
    return '<button type="button" class="settings-row settings-row--nav" data-nav="' + esc(c.id) + '" data-fid="cat:' + esc(c.id) + '">' +
      icon +
      '<span class="settings-row-text"><span class="settings-row-label">' + esc(t('cat.' + c.id)) + '</span>' + hint +
      '</span><span class="settings-chevron" aria-hidden="true">' + CHEV + '</span></button>';
  }

  function homeHtml() {
    var byId = {};
    reg().categories.forEach(function (c) { byId[c.id] = c; });
    var used = {};
    var html = HOME_GROUPS.map(function (ids) {
      var rows = ids.map(function (id) {
        var c = byId[id];
        if (!c) return '';
        used[id] = true;
        return navRow(c);
      }).join('');
      return rows ? '<div class="settings-group"><div class="settings-list settings-list--nav">' + rows + '</div></div>' : '';
    }).join('');
    var extra = reg().categories.filter(function (c) { return !used[c.id]; }).map(navRow).join('');
    if (extra) html += '<div class="settings-group"><div class="settings-list settings-list--nav">' + extra + '</div></div>';
    return header('settings.title', 'profile') + html;
  }

  function groupMarkup(g, index) {
    return '<div class="settings-group" data-group="' + index + '"' +
      (g.when ? ' data-when="' + esc(g.when) + '"' : '') + '>' +
      (g.title ? '<h3 class="settings-group-title">' + esc(t(g.title)) + '</h3>' : '') +
      '<div class="settings-list">' + g.items.map(rowHtml).join('') + '</div>' +
      (g.note ? '<p class="settings-note">' + esc(t(g.note)) + '</p>' : '') +
      '</div>';
  }

  function categoryHtml(cat) {
    var s = store();
    var groups = cat.groups.map(function (g, i) {
      if (g.when && !(s && s.get(g.when))) return '';
      return groupMarkup(g, i);
    }).join('');
    return header('cat.' + cat.id, openedDirect ? 'profile' : 'home') + groups;
  }

  function docHtml(doc) {
    return header(doc.titleKey, doc.back) +
      (doc.draft ? '<p class="settings-note settings-warn">' + esc(t('doc.draftBanner')) + '</p>' : '') +
      '<pre class="settings-doc" id="settings-doc-body">' + esc(t('doc.loading')) + '</pre>';
  }

  function render(target) {
    if (target) section = target;
    ensureBound();
    if (!section || !screen) return;
    var focusId = document.activeElement && document.activeElement.getAttribute('data-fid');
    var html;
    if (screen === 'home') html = homeHtml();
    else if (typeof screen === 'object') html = docHtml(screen);
    else html = categoryHtml(reg().get(screen) || reg().categories[0]);
    var markup = '<div class="settings-view" data-screen="' + esc(typeof screen === 'object' ? 'doc' : screen) + '">' + html + '</div>';
    var existing = section.querySelector(':scope > .settings-view');
    if (existing) existing.outerHTML = markup;
    else section.insertAdjacentHTML('beforeend', markup);
    section.classList.add('is-settings-open');
    if (typeof screen === 'object') loadDoc(screen);
    themePrev = (store() && store().get('appearance.theme')) || 'auto';
    var again = focusId && section.querySelector('[data-fid="' + focusId.replace(/"/g, '') + '"]');
    if (again) again.focus();
  }

  /* Reset scroll only on the Settings scroller. Never jump the window
   * or the YOU tab underneath. */
  function scrollToTop() {
    var view = section && section.querySelector('.settings-view');
    if (view && view.scrollTop > 0) view.scrollTop = 0;
    if (section && section.classList.contains('you-settings-root') && section.scrollTop > 0) {
      section.scrollTop = 0;
    }
  }

  function focusTitle() {
    var title = section && section.querySelector('.settings-title');
    if (!title || !title.focus) return;
    try { title.focus({ preventScroll: true }); }
    catch (e) { title.focus(); }
  }

  function go(next) {
    var tx = global.SuperioSettingsTransitions;
    if (!tx || typeof tx.navigate !== 'function') {
      screen = next;
      render();
      scrollToTop();
      focusTitle();
      return;
    }
    tx.navigate({
      getFrom: function () { return screen; },
      to: next,
      getSection: function () { return section; },
      apply: function (dest) {
        screen = dest;
        render();
      },
      afterSwap: function () {
        focusTitle();
        scrollToTop();
      }
    });
  }

  /* ---------------- events ---------------- */
  function onClick(e) {
    if (!screen) return;
    var el = e.target.closest('[data-nav],[data-setting],[data-toggle],[data-action]');
    if (!el || !section.contains(el)) return;
    var s = store();
    if (el.hasAttribute('data-nav')) {
      var to = el.getAttribute('data-nav');
      if (to === 'profile') return close();
      if (to === 'home') openedDirect = false;
      return go(to);
    }
    // set() notifies subscribers. Toggles and segments patch in place; language and reset re-render.
    if (el.hasAttribute('data-setting') && s) return s.set(el.getAttribute('data-setting'), el.getAttribute('data-value'));
    if (el.hasAttribute('data-toggle') && s) {
      var path = el.getAttribute('data-toggle');
      return s.set(path, !s.get(path));
    }
    var cat = reg().get(screen);
    if (!cat) return;
    var id = el.getAttribute('data-action');
    cat.groups.forEach(function (g) {
      g.items.forEach(function (it) { if (it.type === 'action' && it.id === id) it.run(ui); });
    });
  }
  function onKeyDown(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    var hit = e.target && e.target.closest ? e.target.closest('.theme-toggle__hit') : null;
    if (!hit || !section.contains(hit)) return;
    var order = ['light', 'auto', 'dark'];
    var cur = order.indexOf(hit.getAttribute('data-value'));
    if (cur < 0) return;
    var next = e.key === 'ArrowLeft' ? Math.max(0, cur - 1) : Math.min(2, cur + 1);
    if (next === cur) return;
    e.preventDefault();
    var s = store();
    if (s) s.set('appearance.theme', order[next]);
    var btn = section.querySelector('.theme-toggle__hit--' + order[next]);
    if (btn && btn.focus) btn.focus();
  }
  function ensureBound() {
    if (!section || boundEl === section) return;
    if (boundEl) {
      boundEl.removeEventListener('click', onClick);
      boundEl.removeEventListener('keydown', onKeyDown);
    }
    boundEl = section;
    boundEl.addEventListener('click', onClick);
    boundEl.addEventListener('keydown', onKeyDown);
  }

  /* Toggles and segmented controls update in place so the switch knob and
   * the sliding indicator can transition. Language and reset ("*") still use
   * render(); import reloads. Never calls go() — that is the section-transition
   * boundary. */
  function cssAttr(value) {
    return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function patchControl(path) {
    var s = store();
    if (!s || !section) return false;
    var value = s.get(path);
    /* Theme toggle: update data-active (knob + track + icon all follow
     * from CSS), the hit aria-checked, and the labels. No full render,
     * so the knob can animate. Light <-> dark passes through the
     * eclipse: flash the ring while the knob travels. */
    if (path === 'appearance.theme') {
      var tg = section.querySelector('.theme-toggle');
      if (tg) {
        var prev = themePrev !== null ? themePrev : tg.getAttribute('data-active');
        var jumping = (prev === 'light' && value === 'dark') || (prev === 'dark' && value === 'light');
        if (jumping) {
          tg.classList.add('is-eclipsing');
          if (themeEclipseTimer) global.clearTimeout(themeEclipseTimer);
          themeEclipseTimer = global.setTimeout(function () { tg.classList.remove('is-eclipsing'); }, 500);
        }
        themePrev = value;
        tg.setAttribute('data-active', String(value));
        var hits = tg.querySelectorAll('.theme-toggle__hit');
        for (var h = 0; h < hits.length; h++) {
          var on = hits[h].getAttribute('data-value') === String(value);
          hits[h].classList.toggle('is-on', on);
          hits[h].setAttribute('aria-checked', on ? 'true' : 'false');
        }
        var labels = section.querySelectorAll('.theme-toggle__labels > span');
        var order2 = ['light', 'auto', 'dark'];
        for (var l = 0; l < labels.length; l++) labels[l].classList.toggle('is-on', order2[l] === String(value));
        return true;
      }
      themePrev = value;
      return true;
    }
    var toggle = section.querySelector('[data-toggle="' + cssAttr(path) + '"]');
    var choices = section.querySelectorAll('[data-setting="' + cssAttr(path) + '"]');
    if (!toggle && !choices.length) {
      return path === 'developer.mode' || path === 'developer.debugLogs' || path.indexOf('appearance.') === 0;
    }
    if (toggle) {
      var on = !!value;
      toggle.setAttribute('aria-checked', on ? 'true' : 'false');
      var knob = toggle.querySelector('.settings-switch');
      if (knob) knob.classList.toggle('is-on', on);
    }
    for (var i = 0; i < choices.length; i++) {
      var selected = choices[i].getAttribute('data-value') === String(value);
      choices[i].classList.toggle('is-on', selected);
      choices[i].setAttribute('aria-checked', selected ? 'true' : 'false');
    }
    /* Theme hits are not segmented controls — they have no indicator. */
    if (choices.length && choices[0].classList.contains('theme-toggle__hit')) return true;
    /* Move the sliding indicator to the active segment. */
    if (choices.length) {
      var container = choices[0].parentElement;
      var indicator = container && container.querySelector('.settings-segmented-indicator');
      if (indicator) {
        var idx = 0;
        for (var j = 0; j < choices.length; j++) {
          if (choices[j].classList.contains('is-on')) { idx = j; break; }
        }
        indicator.style.transform = 'translate3d(' + (idx * 100) + '%,0,0)';
      }
    }
    if (path === 'developer.mode') syncConditionalGroups();
    if (path === 'developer.debugLogs') refreshCustom('debugLog');
    return true;
  }

  function syncConditionalGroups() {
    if (!section || typeof screen !== 'string') return;
    var cat = reg().get(screen);
    var view = section.querySelector('.settings-view');
    if (!cat || !view || view.getAttribute('data-screen') !== screen) return;
    var s = store();
    cat.groups.forEach(function (g, i) {
      if (!g.when) return;
      var existing = view.querySelector('.settings-group[data-when="' + cssAttr(g.when) + '"]');
      var show = !!(s && s.get(g.when));
      if (show && !existing) {
        var holder = document.createElement('div');
        holder.innerHTML = groupMarkup(g, i);
        var node = holder.firstElementChild;
        if (!node) return;
        var groups = view.querySelectorAll('.settings-group');
        var before = null;
        for (var k = 0; k < groups.length; k++) {
          var idx = parseInt(groups[k].getAttribute('data-group'), 10);
          if (idx > i) { before = groups[k]; break; }
        }
        if (before) view.insertBefore(node, before);
        else view.appendChild(node);
      } else if (!show && existing) {
        existing.remove();
      }
    });
  }

  function refreshCustom(id) {
    if (!section || typeof screen !== 'string') return;
    var host = section.querySelector('[data-custom="' + cssAttr(id) + '"]');
    var cat = reg().get(screen);
    if (!host || !cat) return;
    cat.groups.forEach(function (g) {
      g.items.forEach(function (it) {
        if (it.type === 'custom' && it.id === id) host.innerHTML = it.render(ui);
      });
    });
  }

  if (store()) store().subscribe(function (path) {
    if (!screen) return;
    if (!path || path === '*' || path === 'appearance.language') {
      render();
      return;
    }
    if (!patchControl(path)) render();
  });

  /* ---------------- actions used by the registry ---------------- */
  var ui = {
    editDisplayName: function () {
      close();
      var input = document.getElementById('profile-name-input');
      if (input) { input.focus(); input.select(); }
    },
    exportData: function () {
      dataApi().exportAll().then(function (r) { toast(t('toast.exported', r)); })
        .catch(function () { toast(t('toast.exportFailed')); });
    },
    importData: function () {
      dataApi().pickFile().then(function (text) {
        if (text === null) return;
        var checked = dataApi().validateBackup(text);
        if (!checked.ok) return toast(t('toast.import.' + checked.error));
        if (!global.confirm(t('confirm.import', { keys: checked.keys.length, projects: checked.projects.length }))) return;
        return dataApi().applyBackup(checked).then(function () {
          toast(t('toast.imported'));
          setTimeout(function () { global.location.reload(); }, 900);
        });
      }).catch(function () { toast(t('toast.importFailed')); });
    },
    clearCache: function () {
      if (!global.confirm(t('confirm.clearCache'))) return;
      var removed = dataApi().clearCache();
      toast(t(removed.length ? 'toast.cacheCleared' : 'toast.cacheEmpty'));
      render();
    },
    resetPreferences: function () {
      if (!global.confirm(t('confirm.reset'))) return;
      dataApi().resetPreferences();
      toast(t('toast.reset'));
      render();
    },
    rowText: rowText,
    pre: function (text) { return '<pre class="settings-doc">' + esc(text) + '</pre>'; },
    esc: esc,
    t: t,
    showDoc: function (titleKey, url, draft) { go({ titleKey: titleKey, url: url, draft: draft, back: screen }); }
  };

  function loadDoc(doc) {
    var pending;
    try {
      pending = fetch(doc.url, { cache: 'no-cache' });
    } catch (e) {
      var missing = document.getElementById('settings-doc-body');
      if (missing && screen === doc) missing.textContent = t('doc.loadFailed', { file: doc.url });
      return;
    }
    pending.then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.text();
    }).then(function (text) {
      var el = document.getElementById('settings-doc-body');
      if (el && screen === doc) el.textContent = text;
    }).catch(function () {
      var el = document.getElementById('settings-doc-body');
      if (el && screen === doc) el.textContent = t('doc.loadFailed', { file: doc.url });
    });
  }

  /* ---------------- public API ---------------- */
  function rememberOpener() {
    var active = document.activeElement;
    if (!active || !active.closest) return;
    var row = active.closest('.profile-list-item');
    if (!row) return;
    var action = row.getAttribute('data-action');
    if (action) openerAction = action;
  }

  function restoreOpener(action) {
    if (!action || !/^[a-z0-9_-]+$/i.test(action)) return;
    if (!section || section.hidden) return;
    var row = section.querySelector('.profile-list-item[data-action="' + action + '"]');
    if (!row || !row.focus) return;
    try { row.focus({ preventScroll: true }); }
    catch (e) { row.focus(); }
  }

  function open(target, categoryId) {
    rememberOpener();
    section = target || section;
    if (section) youScroll = section.scrollTop || 0;
    openedDirect = !!(categoryId && reg().get(categoryId));
    ensureBound();
    go(categoryId && reg().get(categoryId) ? categoryId : 'home');
  }
  function close() {
    var tx = global.SuperioSettingsTransitions;
    if (!screen) return;
    var action = openerAction;
    var closingView = section && section.querySelector('.settings-view');
    var motionOn = !(tx && global.SuperioMotion && typeof global.SuperioMotion.enabled === 'function')
      || global.SuperioMotion.enabled();
    var keepScroll = youScroll;

    function finish() {
      screen = null;
      openerAction = null;
      openedDirect = false;
      if (closingView && closingView.parentNode) closingView.parentNode.removeChild(closingView);
      if (section) {
        section.classList.remove('is-settings-open');
        section.scrollTop = keepScroll;
      }
      restoreOpener(action);
    }

    if (!motionOn || !closingView || !tx || typeof tx.exit !== 'function') {
      if (tx && typeof tx.cancel === 'function') tx.cancel();
      finish();
      return;
    }

    if (typeof tx.cancel === 'function') tx.cancel();
    /* Keep the settings node mounted until the reverse slide finishes.
     * YOU stays in the DOM underneath so Back reveals the same page. */
    var settled = false;
    tx.exit(section, function () {
      if (settled) return;
      settled = true;
      finish();
    });
  }

  global.AppSettings = {
    open: open,
    close: close,
    isOpen: function () { return !!screen; },
    render: render
  };
})(window);
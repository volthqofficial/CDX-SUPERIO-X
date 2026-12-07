/* profile.js — SUPERIO-X-BENCHMARK · Profile view (self-contained)
 * ------------------------------------------------------------------
 * - Crea su propia <section id="view-you"> dentro de <main>.
 * - Expone window.AppProfile.show()/hide()/refresh() (lo que navigation.js espera).
 * - Persiste name + avatar en localStorage con SU PROPIA clave.
 * - Lee experiments desde window.SuperioX.state / SuperioXBench.state /
 *   SuperioState de forma defensiva (nunca lanza).
 * - No toca dashboard.js, state.js, navigation.js ni app.js.
 * ------------------------------------------------------------------ */
(function () {
  'use strict';

  // --- guard: idempotente ----------------------------------------------
  if (window.__superioXProfileLoaded) return;
  window.__superioXProfileLoaded = true;

  var STORAGE_KEY = 'superio-x-benchmark:profile-v1';

  var state = {
    name: 'You',
    avatar: null,
    createdAt: Date.now(),
  };

  var section = null;

  /* ================================================================
   * Storage
   * ================================================================ */
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return;
      if (typeof d.name === 'string' && d.name.trim()) state.name = d.name;
      if (typeof d.avatar === 'string' || d.avatar === null) state.avatar = d.avatar;
      if (typeof d.createdAt === 'number') state.createdAt = d.createdAt;
    } catch (e) { /* localStorage unavailable / corrupted → keep defaults */ }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { /* quota / private mode → silent */ }
  }

  /* ================================================================
   * Data source (defensive, read-only)
   * ================================================================ */
  function readExperiments() {
    var sources = [
      window.SuperioX && window.SuperioX.state,
      window.SuperioXBench && window.SuperioXBench.state,
      window.SuperioState,
    ];
    for (var i = 0; i < sources.length; i++) {
      var s = sources[i];
      if (s && Array.isArray(s.experiments)) return s.experiments;
    }
    return [];
  }

  /* ================================================================
   * Helpers
   * ================================================================ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function getStats() {
    var exps = readExperiments();
    var total = exps.length, completed = 0, failed = 0;
    var catSet = {};
    for (var i = 0; i < exps.length; i++) {
      var e = exps[i] || {};
      var st = String(e.status || '').toLowerCase();
      if (st === 'completed' || st === 'success' || st === 'done') completed++;
      else if (st === 'failed' || st === 'error') failed++;
      var cat = e.category || 'uncategorized';
      catSet[cat] = true;
    }
    return { total: total, completed: completed, failed: failed, categories: Object.keys(catSet).length };
  }

  function getWeeklyActivity() {
    var exps = readExperiments();
    var labels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    var days = [];
    var now = new Date(); now.setHours(0, 0, 0, 0);

    for (var i = 6; i >= 0; i--) {
      var d = new Date(now); d.setDate(d.getDate() - i);
      var start = d.getTime(), end = start + 86400000;
      var count = 0;
      for (var j = 0; j < exps.length; j++) {
        var e = exps[j] || {};
        var keys = ['completedAt', 'startedAt', 'createdAt'];
        for (var k = 0; k < keys.length; k++) {
          if (!e[keys[k]]) continue;
          var t = new Date(e[keys[k]]).getTime();
          if (!isNaN(t) && t >= start && t < end) { count++; break; }
        }
      }
      days.push({ label: labels[d.getDay()], count: count, isToday: i === 0 });
    }
    var max = 1, total = 0;
    days.forEach(function (d) { if (d.count > max) max = d.count; total += d.count; });
    return { days: days, max: max, total: total };
  }

  function getMemberSince() {
    try {
      return new Date(state.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    } catch (e) { return 'Unknown'; }
  }

  /* ================================================================
   * Render
   * ================================================================ */
  function tr(key, fallback) {
    return window.SuperioI18n ? window.SuperioI18n.t(key) : fallback;
  }

  function render() {
    if (!section) return;
    if (window.AppSettings && window.AppSettings.isOpen()) {
      window.AppSettings.render(section);
      return;
    }

    var stats = getStats();
    var activity = getWeeklyActivity();
    var initial = (state.name || 'You').trim().charAt(0).toUpperCase() || 'Y';
    var avatarInner = state.avatar
      ? '<img src="' + esc(state.avatar) + '" alt="Avatar">'
      : esc(initial);

    var chartHtml = activity.days.map(function (d) {
      var pct = d.count === 0 ? 4 : Math.max(14, (d.count / activity.max) * 100);
      var title = d.count + ' run' + (d.count !== 1 ? 's' : '');
      return '<div class="activity-bar-wrap" title="' + esc(title) + '">' +
        '<div class="activity-bar ' + (d.count === 0 ? 'empty' : '') +
          ' ' + (d.isToday ? 'today' : '') +
          '" style="height:' + pct + '%"></div>' +
        '<span class="activity-label">' + esc(d.label) + '</span>' +
      '</div>';
    }).join('');

    var iconCamera = '<svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>';
    var iconInf = '<svg viewBox="0 0 24 24"><path d="M6.5 8C3.5 8 2 10 2 12s1.5 4 4.5 4c4 0 5.5-8 11-8 3 0 4.5 2 4.5 4s-1.5 4-4.5 4c-5.5 0-7-8-11-8z"/></svg>';
    var iconChev = '<svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>';
    var iconNote = '<svg viewBox="0 0 24 24"><path d="M9.2 3h5.6"/><path d="M10.2 3v5.2L5 17.1a2.6 2.6 0 0 0 2.3 3.9h9.4a2.6 2.6 0 0 0 2.3-3.9l-5.2-8.9V3"/><path d="M7.5 14h9"/></svg>';
    var iconList = '<svg viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
    var iconCal = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
    var iconSpark = '<svg viewBox="0 0 24 24"><path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z"/></svg>';
    var iconPalette = '<svg viewBox="0 0 24 24"><path d="M12 22a10 10 0 110-20c5.5 0 10 4.5 10 10 0 1.7-1.3 3-3 3h-2.5a2 2 0 00-1.4 3.4c.3.3.4.7.4 1.1A2.5 2.5 0 0113 22z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16.5" cy="10.5" r="1"/></svg>';
    var iconShield = '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';
    var iconDown = '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    var iconUp = '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';
    var iconInfo = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';

    var themePref = (window.SuperioSettings && window.SuperioSettings.get('appearance.theme')) || 'auto';
    var themeLabel = tr('val.' + themePref, themePref.charAt(0).toUpperCase() + themePref.slice(1));
    var version = window.SuperioSettings ? window.SuperioSettings.APP_VERSION : '0.1.0';
    var versionLabel = 'v' + version.split('.').slice(0, 2).join('.');
    var iconGear = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>';

    section.innerHTML =
      '<div class="profile-header">' +
        '<button class="profile-avatar" id="profile-avatar-btn" type="button" aria-label="Change avatar">' +
          '<div class="profile-avatar-ring">' +
            '<div class="profile-avatar-inner">' + avatarInner + '</div>' +
          '</div>' +
          '<span class="profile-avatar-edit">' + iconCamera + '</span>' +
        '</button>' +
        '<input type="text" class="profile-name-input" id="profile-name-input" value="' + esc(state.name) + '" maxlength="40" placeholder="Your name" aria-label="Your name" autocomplete="off">' +
        '<p class="profile-meta">Member since ' + esc(getMemberSince()) + '</p>' +
      '</div>' +

      '<div class="profile-stats">' +
        '<div class="profile-stat"><span class="profile-stat-value">' + stats.total + '</span><span class="profile-stat-label">Experiments</span></div>' +
        '<div class="profile-stat"><span class="profile-stat-value">' + stats.categories + '</span><span class="profile-stat-label">Categories</span></div>' +
        '<div class="profile-stat"><span class="profile-stat-value">' + stats.completed + '</span><span class="profile-stat-label">Completed</span></div>' +
        '<div class="profile-stat"><span class="profile-stat-value">' + stats.failed + '</span><span class="profile-stat-label">Failed</span></div>' +
      '</div>' +

      '<div class="profile-section">' +
        '<div class="profile-section-header"><h3>This week</h3>' +
          '<span class="profile-section-sub">' + activity.total + ' run' + (activity.total !== 1 ? 's' : '') + '</span>' +
        '</div>' +
        '<div class="activity-chart">' + chartHtml + '</div>' +
      '</div>' +

      '<button class="account-center-card" id="account-center-btn" type="button">' +
        '<span class="account-center-icon">' + iconInf + '</span>' +
        '<span class="account-center-body">' +
          '<span class="account-center-title">Superior Account Center</span>' +
          '<span class="account-center-desc">Control your experience, security, and sync across all your apps.</span>' +
        '</span>' +
        '<span class="account-center-chevron">' + iconChev + '</span>' +
      '</button>' +

      '<div class="profile-section">' +
        '<div class="profile-section-header"><h3>More from Superior</h3></div>' +
        '<div class="ecosystem-grid">' +
          '<button class="ecosystem-app active" type="button"><span class="ecosystem-icon">' + iconNote + '</span><span class="ecosystem-name">Bench</span></button>' +
          '<button class="ecosystem-app" type="button"><span class="ecosystem-icon">' + iconList + '</span><span class="ecosystem-name">Tasks</span></button>' +
          '<button class="ecosystem-app" type="button"><span class="ecosystem-icon">' + iconCal + '</span><span class="ecosystem-name">Calendar</span></button>' +
          '<button class="ecosystem-app" type="button"><span class="ecosystem-icon">' + iconSpark + '</span><span class="ecosystem-name">Mind</span></button>' +
        '</div>' +
      '</div>' +

      '<div class="profile-section">' +
        '<div class="profile-section-header"><h3>' + esc(tr('settings.title', 'Settings')) + '</h3></div>' +
        '<div class="profile-list">' +
          '<button class="profile-list-item" type="button" data-action="appearance"><span class="profile-list-icon">' + iconPalette + '</span><span class="profile-list-label">' + esc(tr('cat.appearance', 'Appearance')) + '</span><span class="profile-list-value">' + esc(themeLabel) + '</span><span class="profile-list-chevron">' + iconChev + '</span></button>' +
          '<button class="profile-list-item" type="button" data-action="security"><span class="profile-list-icon">' + iconShield + '</span><span class="profile-list-label">' + esc(tr('profile.row.security', 'Security')) + '</span><span class="profile-list-chevron">' + iconChev + '</span></button>' +
          '<button class="profile-list-item" type="button" data-action="export"><span class="profile-list-icon">' + iconDown + '</span><span class="profile-list-label">' + esc(tr('item.export', 'Export data')) + '</span><span class="profile-list-chevron">' + iconChev + '</span></button>' +
          '<button class="profile-list-item" type="button" data-action="import"><span class="profile-list-icon">' + iconUp + '</span><span class="profile-list-label">' + esc(tr('item.import', 'Import data')) + '</span><span class="profile-list-chevron">' + iconChev + '</span></button>' +
          '<button class="profile-list-item" type="button" data-action="about"><span class="profile-list-icon">' + iconInfo + '</span><span class="profile-list-label">' + esc(tr('cat.about', 'About SUPERIO-X')) + '</span><span class="profile-list-value">' + esc(versionLabel) + '</span><span class="profile-list-chevron">' + iconChev + '</span></button>' +
          '<button class="profile-list-item" type="button" data-action="all"><span class="profile-list-icon">' + iconGear + '</span><span class="profile-list-label">' + esc(tr('settings.all', 'All settings')) + '</span><span class="profile-list-chevron">' + iconChev + '</span></button>' +
        '</div>' +
      '</div>' +

      '<div class="profile-footer">' +
        '<p>SUPERIO-X-BENCHMARK</p>' +
        '<p class="profile-footer-sub">Made with care.</p>' +
      '</div>';

    bindEvents();
  }

  function bindEvents() {
    var avatarBtn = section.querySelector('#profile-avatar-btn');
    if (avatarBtn) avatarBtn.addEventListener('click', pickAvatar);

    var nameInput = section.querySelector('#profile-name-input');
    if (nameInput) {
      nameInput.addEventListener('input', function () {
        state.name = nameInput.value.trim() || 'You';
        save();
        syncNavAvatar();
      });
      nameInput.addEventListener('blur', function () {
        if (!nameInput.value.trim()) {
          state.name = 'You';
          nameInput.value = 'You';
          save();
          syncNavAvatar();
        }
      });
      nameInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); nameInput.blur(); }
      });
    }

    section.querySelector('#account-center-btn') &&
      section.querySelector('#account-center-btn').addEventListener('click', function () {
        toast('Account Center coming soon');
      });

    section.querySelectorAll('.ecosystem-app').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.classList.contains('active')) return;
        toast('Coming soon');
      });
    });

    section.querySelectorAll('.profile-list-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.getAttribute('data-action');
        var target = { appearance: 'appearance', security: 'security', export: 'data', import: 'data', about: 'about', all: null }[action];
        if (target === undefined) return;
        if (window.AppSettings) window.AppSettings.open(section, target);
        else toast('Settings unavailable');
      });
    });
  }

  /* ================================================================
   * Avatar picker
   * ================================================================ */
  function pickAvatar() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);

    input.onchange = function () {
      var file = input.files && input.files[0];
      if (file) {
        if (file.size > 2 * 1024 * 1024) {
          toast('Image too large (max 2MB)');
        } else {
          var reader = new FileReader();
          reader.onload = function (ev) {
            state.avatar = ev.target.result;
            save();
            render();
            syncNavAvatar();
            toast('Avatar updated');
          };
          reader.readAsDataURL(file);
        }
      }
      setTimeout(function () { input.remove(); }, 100);
    };
    input.click();
  }

  /* ================================================================
   * Nav avatar sync + local toast
   * ================================================================ */
  function syncNavAvatar() {
    var circle = document.querySelector('#account-btn .avatar-circle');
    if (!circle) return;
    if (state.avatar) {
      circle.innerHTML = '<img src="' + esc(state.avatar) + '" alt="">';
      circle.classList.add('has-image');
    } else {
      circle.textContent = (state.name || 'You').trim().charAt(0).toUpperCase() || 'S';
      circle.classList.remove('has-image');
    }
  }

  function toast(msg) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText =
      'position:fixed;bottom:100px;left:50%;transform:translateX(-50%) translateY(16px);' +
      'background:rgba(20,20,20,0.94);color:#f5f5f7;padding:12px 24px;border-radius:999px;' +
      'font-size:14px;font-weight:600;z-index:9999;box-shadow:0 4px 24px rgba(0,0,0,0.35);' +
      'opacity:0;transition:opacity .28s ease,transform .28s ease;white-space:nowrap;pointer-events:none;';
    document.body.appendChild(t);
    requestAnimationFrame(function () {
      t.style.opacity = '1';
      t.style.transform = 'translateX(-50%) translateY(0)';
    });
    setTimeout(function () {
      t.style.opacity = '0';
      setTimeout(function () { t.remove(); }, 300);
    }, 2000);
  }

  /* ================================================================
   * Section lifecycle
   * ================================================================ */
  function createSection() {
    var existing = document.getElementById('view-you');
    if (existing) {
      section = existing;
      section.classList.add('view', 'profile-view');
      return;
    }
    section = document.createElement('section');
    section.id = 'view-you';
    section.className = 'view profile-view';
    section.hidden = true;
    section.setAttribute('aria-labelledby', 'view-you-title');
    var main = document.getElementById('main') || document.body;
    main.appendChild(section);
  }

  function show() {
    if (!section) return;
    section.hidden = false;
    section.classList.add('is-active');
    render();
    syncNavAvatar();
  }

  function hide() {
    if (!section) return;
    section.hidden = true;
    section.classList.remove('is-active');
    if (window.AppSettings) window.AppSettings.close();
  }

  function refresh() {
    if (section && !section.hidden) render();
  }

  function getCurrentView() {
    if (window.SuperioNav && typeof window.SuperioNav.getView === 'function') {
      return window.SuperioNav.getView();
    }
    if (window.SuperioState && window.SuperioState.currentView) {
      return window.SuperioState.currentView;
    }
    return null;
  }

  /* ================================================================
   * Public API (definido ANTES de DOMContentLoaded, para que
   * navigation.js lo vea incluso si llama show()/hide() primero)
   * ================================================================ */
  window.AppProfile = {
    show: show,
    hide: hide,
    refresh: refresh,
    toast: toast,
  };

  /* ================================================================
   * Init
   * ================================================================ */
  function init() {
    load();
    createSection();
    syncNavAvatar();
    if (getCurrentView() === 'you') show();
    if (window.SuperioSettings) {
      window.SuperioSettings.subscribe(function () {
        if (!(window.AppSettings && window.AppSettings.isOpen())) refresh();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
/* settings-view.js — SUPERIO-X · Settings screens inside the YOU view.
 * profile.js hands over its <section id="view-you"> while Settings is open.
 * Exposes window.AppSettings: open(section, categoryId), close(), isOpen(), render(section).
 */
(function (global) {
  'use strict';
  if (global.AppSettings) return;

  var section = null;
  var screen = null; // null = closed | 'home' | category id | { doc }
  var CHEV = '<svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>';
  var BACK = '<svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>';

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

  function rowHtml(it) {
    var key = itemKey(it);
    var s = store();
    if (it.type === 'choice') {
      var cur = s ? s.get(it.setting) : null;
      var hint = '';
      if (it.setting === 'appearance.theme' && global.SuperioAppearance && !global.SuperioAppearance.manualThemeSupported()) {
        hint = '<span class="settings-row-desc settings-warn">' + esc(t('hint.themeFile')) + '</span>';
      }
      var btns = it.options.map(function (v) {
        var on = v === cur;
        return '<button type="button" role="radio" aria-checked="' + on + '" class="settings-seg' + (on ? ' is-on' : '') +
          '" data-setting="' + esc(it.setting) + '" data-value="' + esc(v) + '" data-fid="' + esc(it.setting + ':' + v) + '">' +
          esc(t('val.' + v)) + '</button>';
      }).join('');
      return '<div class="settings-row settings-row--stack">' + rowText(key, hint) +
        '<div class="settings-segmented" role="radiogroup" aria-label="' + esc(t('item.' + key)) + '">' + btns + '</div></div>';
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
    if (it.type === 'custom') return '<div class="settings-row settings-row--stack">' + it.render(ui) + '</div>';
    return '';
  }

  /* ---------------- screens ---------------- */
  function header(titleKey, backTo) {
    return '<div class="settings-header"><button type="button" class="settings-back" data-nav="' + backTo + '" aria-label="' +
      esc(t('settings.back')) + '">' + BACK + '<span>' + esc(t('settings.back')) + '</span></button>' +
      '<h2 class="settings-title" tabindex="-1">' + esc(t(titleKey)) + '</h2></div>';
  }

  function homeHtml() {
    var rows = reg().categories.map(function (c) {
      var hint = reg().allLocked(c) ? '<span class="settings-row-desc">' + esc(t('status.backend')) + '</span>' : '';
      return '<button type="button" class="settings-row" data-nav="' + c.id + '" data-fid="cat:' + c.id + '">' +
        '<span class="settings-row-text"><span class="settings-row-label">' + esc(t('cat.' + c.id)) + '</span>' + hint +
        '</span><span class="settings-chevron">' + CHEV + '</span></button>';
    }).join('');
    return header('settings.title', 'profile') + '<div class="settings-group"><div class="settings-list">' + rows + '</div></div>';
  }

  function categoryHtml(cat) {
    var s = store();
    var groups = cat.groups.filter(function (g) { return !g.when || (s && s.get(g.when)); }).map(function (g) {
      return '<div class="settings-group">' +
        (g.title ? '<h3 class="settings-group-title">' + esc(t(g.title)) + '</h3>' : '') +
        (g.note ? '<p class="settings-note">' + esc(t(g.note)) + '</p>' : '') +
        '<div class="settings-list">' + g.items.map(rowHtml).join('') + '</div></div>';
    }).join('');
    return header('cat.' + cat.id, 'home') + groups;
  }

  function docHtml(doc) {
    return header(doc.titleKey, doc.back) +
      (doc.draft ? '<p class="settings-note settings-warn">' + esc(t('doc.draftBanner')) + '</p>' : '') +
      '<pre class="settings-doc" id="settings-doc-body">' + esc(t('doc.loading')) + '</pre>';
  }

  function render(target) {
    if (target) section = target;
    if (!section || !screen) return;
    var focusId = document.activeElement && document.activeElement.getAttribute('data-fid');
    var html;
    if (screen === 'home') html = homeHtml();
    else if (typeof screen === 'object') html = docHtml(screen);
    else html = categoryHtml(reg().get(screen) || reg().categories[0]);
    section.innerHTML = '<div class="settings-view" data-screen="' + esc(typeof screen === 'object' ? 'doc' : screen) + '">' + html + '</div>';
    if (typeof screen === 'object') loadDoc(screen);
    var again = focusId && section.querySelector('[data-fid="' + focusId.replace(/"/g, '') + '"]');
    if (again) again.focus();
  }

  function go(next) {
    screen = next;
    render();
    global.scrollTo(0, 0);
    var title = section && section.querySelector('.settings-title');
    if (title) title.focus({ preventScroll: true });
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
      return go(to);
    }
    // The store notifies subscribers, and the subscription below re-renders.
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
  document.addEventListener('click', onClick);
  if (store()) store().subscribe(function () { if (screen) render(); });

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
    fetch(doc.url, { cache: 'no-cache' }).then(function (r) {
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
  function open(target, categoryId) {
    section = target || section;
    go(categoryId && reg().get(categoryId) ? categoryId : 'home');
  }
  function close() {
    if (!screen) return;
    screen = null;
    if (global.AppProfile) global.AppProfile.refresh();
  }

  global.AppSettings = {
    open: open,
    close: close,
    isOpen: function () { return !!screen; },
    render: render
  };
})(window);

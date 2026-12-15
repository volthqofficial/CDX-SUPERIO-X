/* settings-registry.js — SUPERIO-X · what Settings contains.
 * Each category lists its rows; settings-view.js decides how they look.
 * Row types: choice | theme | toggle | action | info | locked | custom.
 * theme = the glass pill toggle (Light | System | Dark). It writes the same
 * 'appearance.theme' setting as the old segmented control did, so no
 * store / appearance logic changes.
 * Locked statuses: backend (needs a server), provider (server + outside
 * company), premium (needs billing), na (feature does not exist in the app),
 * planned (possible locally, not built yet).
 * Text lives in i18n.js / i18n-es.js under the keys used here.
 */
(function (global) {
  'use strict';
  if (global.SuperioSettingsRegistry) return;

  function lock(id, status) { return { type: 'locked', id: id, status: status }; }

  /* Developer Settings read-only panels (real data, nothing simulated). */
  function debugLogHtml(ui) {
    var s = global.SuperioSettings;
    if (!s || !s.get('developer.debugLogs')) {
      return ui.rowText('debugLog', '<span class="settings-row-desc">' + ui.esc(ui.t('debug.off')) + '</span>');
    }
    var lines = s.debugLog.map(function (l) { return new Date(l.time).toLocaleString() + ' [' + l.kind + '] ' + l.message; });
    return ui.rowText('debugLog') + ui.pre(lines.length ? lines.join('\n') : ui.t('debug.empty'));
  }

  function environmentHtml(ui) {
    var app = global.SuperioXBench && global.SuperioXBench.app;
    var s = global.SuperioSettings;
    return ui.rowText('environment') + ui.pre([
      'protocol: ' + global.location.protocol,
      'host: ' + (global.location.host || '(file)'),
      'online: ' + navigator.onLine,
      'viewport: ' + global.innerWidth + 'x' + global.innerHeight,
      'theme: ' + document.documentElement.getAttribute('data-theme-resolved'),
      'indexedDB: ' + (typeof indexedDB !== 'undefined'),
      'settings persisted: ' + (s ? s.isPersistent() : false),
      'boot errors: ' + (app && app.errors ? app.errors.length : 'n/a'),
      'userAgent: ' + navigator.userAgent
    ].join('\n'));
  }

  // Data & Storage: sizes are measured after the row is on screen.
  function storageUsageHtml(ui) {
    var d = global.SuperioSettingsData;
    setTimeout(function () {
      if (!d) return;
      d.usage().then(function (u) {
        var el = document.getElementById('settings-usage');
        if (!el) return;
        var f = d.formatBytes, t = ui.t;
        var parts = [
          t('usage.profile') + ': ' + f(u.groups.profile),
          t('usage.settings') + ': ' + f(u.groups.settings),
          t('usage.newsCache') + ': ' + f(u.groups.newsCache),
          t('usage.other') + ': ' + f(u.groups.other),
          t('usage.projects', { count: u.projects.count }) + ': ' + f(u.projects.bytes)
        ];
        if (u.estimate) parts.push(t('usage.browser') + ': ' + f(u.estimate.usage) + ' / ' + f(u.estimate.quota));
        el.textContent = parts.join(' · ');
      });
    }, 0);
    return ui.rowText('storageUsage', '<span class="settings-row-desc" id="settings-usage">' + ui.esc(ui.t('doc.loading')) + '</span>');
  }

  function localKeysHtml(ui) {
    var d = global.SuperioSettingsData;
    var lines = d ? d.localKeys().map(function (k) { return k.key + '  ' + d.formatBytes(k.bytes); }) : [];
    return ui.rowText('localStorage') + ui.pre(lines.join('\n') || '-');
  }

  var categories = [
    { id: 'appearance', groups: [
      { title: 'grp.system', items: [
        { type: 'theme', setting: 'appearance.theme', options: ['light', 'auto', 'dark'] },
        { type: 'choice', setting: 'appearance.density', options: ['comfortable', 'compact'] },
        { type: 'toggle', setting: 'appearance.animations' },
        { type: 'choice', setting: 'appearance.language', options: ['auto', 'en', 'es'] }
      ] },
      { title: 'grp.premium', note: 'note.premium', items: [
        lock('accent', 'premium'), lock('cover', 'premium'), lock('premiumThemes', 'premium'),
        lock('backgrounds', 'premium'), lock('visualStyles', 'premium')
      ] }
    ] },
    { id: 'security', groups: [
      { note: 'note.noAccounts', items: [
        lock('password', 'backend'), lock('twoFactor', 'backend'), lock('sessions', 'backend'),
        lock('signOutAll', 'backend'), lock('loginHistory', 'backend'),
        lock('connectedAccounts', 'provider'), lock('profileVisibility', 'na'), lock('blockedUsers', 'na')
      ] }
    ] },
    { id: 'notifications', groups: [
      { note: 'note.noNotifications', items: [
        lock('likes', 'na'), lock('followers', 'na'), lock('projectActivity', 'planned'),
        lock('aiUpdates', 'backend'), lock('collabInvites', 'na'), lock('announcements', 'planned'),
        lock('emailNotifications', 'provider'), lock('inAppNotifications', 'planned')
      ] }
    ] },
    { id: 'account', groups: [
      { items: [
        { type: 'action', id: 'displayName', run: function (ui) { ui.editDisplayName(); } },
        { type: 'info', id: 'accountType', value: function (t) { return t('val.localProfile'); } },
        lock('username', 'backend'), lock('email', 'backend'), lock('password', 'backend'),
        lock('connectedAccounts', 'provider'), lock('deleteAccount', 'backend')
      ] }
    ] },
    { id: 'integrations', groups: [
      { note: 'note.integrations', items: [
        lock('github', 'provider'), lock('apiKeys', 'backend'), lock('aiProviders', 'provider'),
        lock('thirdPartyApps', 'provider'), lock('permissions', 'backend')
      ] }
    ] },
    { id: 'connectors', groups: [
      { note: 'note.connectors', items: [
        lock('availableConnectors', 'backend'), lock('connectedProviders', 'provider'),
        lock('connectorConfig', 'backend'), lock('connectorPermissions', 'backend'),
        lock('connectorToggle', 'backend'), lock('connectorStatus', 'backend')
      ] }
    ] },
    { id: 'data', groups: [
      { items: [
        { type: 'action', id: 'export', run: function (ui) { ui.exportData(); } },
        { type: 'action', id: 'import', run: function (ui) { ui.importData(); } },
        { type: 'custom', id: 'storageUsage', render: storageUsageHtml },
        { type: 'action', id: 'clearCache', danger: true, run: function (ui) { ui.clearCache(); } },
        { type: 'action', id: 'resetPrefs', danger: true, run: function (ui) { ui.resetPreferences(); } }
      ] }
    ] },
    { id: 'billing', groups: [
      { note: 'note.billing', items: [
        { type: 'info', id: 'currentPlan', value: function (t) {
          var e = global.SuperioEntitlements;
          return t(e && e.isPremium() ? 'val.premium' : 'val.free');
        } },
        lock('upgrade', 'provider'), lock('paymentMethods', 'provider'), lock('billingHistory', 'backend'),
        lock('invoices', 'backend'), lock('usageLimits', 'backend'), lock('cancelSubscription', 'backend')
      ] }
    ] },
    { id: 'developer', groups: [
      { items: [{ type: 'toggle', setting: 'developer.mode' }] },
      { title: 'grp.devTools', when: 'developer.mode', items: [
        { type: 'toggle', setting: 'developer.debugLogs' },
        { type: 'custom', id: 'debugLog', render: debugLogHtml },
        { type: 'custom', id: 'environment', render: environmentHtml },
        { type: 'custom', id: 'localStorage', render: localKeysHtml },
        lock('apiConfig', 'backend'), lock('cdxConfig', 'planned')
      ] }
    ] },
    { id: 'about', groups: [
      { items: [
        { type: 'info', id: 'version', value: function () {
          var v = global.SuperioSettings ? global.SuperioSettings.APP_VERSION : '0.1.0';
          return 'V' + v.split('.').slice(0, 2).join('.') + ' (' + v + ')';
        } },
        { type: 'action', id: 'changelog', run: function (ui) { ui.showDoc('item.changelog', 'CHANGELOG.md', false); } },
        { type: 'action', id: 'terms', run: function (ui) { ui.showDoc('item.terms', 'TERMS.md', true); } },
        { type: 'action', id: 'privacy', run: function (ui) { ui.showDoc('item.privacy', 'PRIVACY.md', true); } },
        { type: 'info', id: 'licenses', value: function (t) { return t('val.noThirdParty'); } },
        lock('support', 'planned')
      ] }
    ] }
  ];

  global.SuperioSettingsRegistry = {
    categories: categories,
    get: function (id) {
      for (var i = 0; i < categories.length; i++) if (categories[i].id === id) return categories[i];
      return null;
    },
    // true when every row of a category is locked (used for the "needs backend" hint)
    allLocked: function (cat) {
      return cat.groups.every(function (g) {
        return g.items.every(function (it) { return it.type === 'locked' || it.type === 'info'; });
      });
    }
  };
})(window);

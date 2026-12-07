/* i18n.js — SUPERIO-X · small translation layer + English strings.
 * Other languages register themselves with SuperioI18n.add(code, strings)
 * from their own file (i18n-es.js). Missing keys fall back to English.
 * Scope today: Settings screens and the YOU tab Settings list only.
 */
(function (global) {
  'use strict';
  if (global.SuperioI18n) return;

  var dicts = {};
  var LOCALES = { en: 'en-US', es: 'es-ES' };

  function lang() {
    var pref = global.SuperioSettings ? global.SuperioSettings.get('appearance.language') : 'auto';
    if (pref && pref !== 'auto' && dicts[pref]) return pref;
    var nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    var code = String(nav).slice(0, 2).toLowerCase();
    return dicts[code] ? code : 'en';
  }

  function t(key, vars) {
    var d = dicts[lang()] || {};
    var s = d[key] !== undefined ? d[key] : (dicts.en && dicts.en[key] !== undefined ? dicts.en[key] : key);
    if (vars) s = s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] !== undefined ? vars[k] : m; });
    return s;
  }

  global.SuperioI18n = {
    t: t,
    lang: lang,
    locale: function () { return LOCALES[lang()] || 'en-US'; },
    add: function (code, strings) { dicts[code] = Object.assign(dicts[code] || {}, strings); }
  };

  global.SuperioI18n.add('en', {
    'settings.title': 'Settings', 'settings.back': 'Back', 'settings.all': 'All settings',
    'cat.appearance': 'Appearance', 'cat.security': 'Security & Privacy', 'cat.notifications': 'Notifications',
    'cat.account': 'Account', 'cat.integrations': 'Integrations', 'cat.connectors': 'Connectors',
    'cat.data': 'Data & Storage', 'cat.billing': 'Billing & Subscription', 'cat.developer': 'Developer Settings',
    'cat.about': 'About SUPERIO-X', 'profile.row.security': 'Security',
    'grp.system': 'System Appearance', 'grp.premium': 'Personalization · Premium', 'grp.devTools': 'Developer tools',
    'note.premium': 'Premium options unlock with a paid plan. Billing is not active yet, so these stay locked.',
    'note.noAccounts': 'SUPERIO-X has no user accounts yet. Everything is stored on this device only, so these options need a backend first.',
    'note.noNotifications': 'The app has no notification system yet. Options marked "Not in the app" refer to features that do not exist.',
    'note.integrations': 'Integrations link your accounts and keys (for example GitHub). They need a backend to store credentials safely.',
    'note.connectors': 'Connectors bring outside data sources into SUPERIO-X. None exist yet, and they need a backend.',
    'note.billing': 'There is no billing system yet. Everyone is on the Free plan.',
    'item.appearance.theme': 'Theme', 'item.appearance.density': 'Interface density',
    'item.appearance.animations': 'Animations', 'item.appearance.language': 'Language',
    'desc.appearance.density': 'Compact tightens spacing in Settings, the YOU tab and layout tokens. Most other tabs use fixed sizes.',
    'desc.appearance.animations': 'Off removes transitions and motion across the app.',
    'desc.appearance.language': 'Translates Settings and the YOU tab. Other screens are not translated yet.',
    'hint.themeFile': 'Light and Dark need the app to be served over http(s). Opened as a local file, the browser blocks it, so Auto is used.',
    'val.auto': 'Auto', 'val.light': 'Light', 'val.dark': 'Dark', 'val.comfortable': 'Comfortable', 'val.compact': 'Compact',
    'val.en': 'English', 'val.es': 'Español', 'val.localProfile': 'Local profile (no account)',
    'val.free': 'Free', 'val.premium': 'Premium', 'val.noThirdParty': 'No third-party libraries',
    'status.backend': 'Requires backend', 'status.provider': 'Backend + provider', 'status.premium': 'Premium',
    'status.na': 'Not in the app', 'status.planned': 'Not built yet',
    'item.accent': 'Custom accent colors', 'item.cover': 'Custom app cover / home screen', 'item.premiumThemes': 'Premium themes',
    'item.backgrounds': 'Custom backgrounds', 'item.visualStyles': 'Custom visual styles',
    'item.password': 'Password', 'item.twoFactor': 'Two-factor authentication (2FA)', 'item.sessions': 'Active sessions / Devices',
    'item.signOutAll': 'Sign out of all devices', 'item.loginHistory': 'Login history', 'item.connectedAccounts': 'Connected accounts',
    'item.profileVisibility': 'Profile visibility', 'item.blockedUsers': 'Blocked users',
    'desc.profileVisibility': 'There are no public profiles in the app.', 'desc.blockedUsers': 'There are no other users in the app.',
    'item.likes': 'Likes and comments', 'item.followers': 'New followers', 'item.projectActivity': 'Project activity',
    'item.aiUpdates': 'AI updates', 'item.collabInvites': 'Collaboration invitations', 'item.announcements': 'Product announcements',
    'item.emailNotifications': 'Email notifications', 'item.inAppNotifications': 'In-app notifications',
    'item.displayName': 'Display name', 'desc.displayName': 'Edit it at the top of the YOU tab.',
    'item.accountType': 'Account type', 'item.username': 'Username', 'item.email': 'Email',
    'item.deleteAccount': 'Delete account', 'desc.deleteAccount': 'To remove local data, use Data & Storage.',
    'item.github': 'GitHub connection', 'item.apiKeys': 'API keys', 'item.aiProviders': 'Connected AI providers',
    'item.thirdPartyApps': 'Third-party applications', 'item.permissions': 'Permissions management',
    'item.availableConnectors': 'Available connectors', 'item.connectedProviders': 'Connected providers',
    'item.connectorConfig': 'Connector configuration', 'item.connectorPermissions': 'Permissions',
    'item.connectorToggle': 'Enable / Disable connectors', 'item.connectorStatus': 'Connection status',
    'item.export': 'Export data', 'desc.export': 'Download a JSON backup of your profile, settings and CODE projects.',
    'item.import': 'Import data', 'desc.import': 'Restore a backup. Matching items are replaced; nothing else is deleted.',
    'item.storageUsage': 'Storage usage',
    'item.clearCache': 'Clear local cache', 'desc.clearCache': 'Removes cached NEWS articles. Keeps your profile, settings and projects.',
    'item.resetPrefs': 'Reset preferences', 'desc.resetPrefs': 'Returns Settings to defaults. Keeps your profile and projects.',
    'item.currentPlan': 'Current plan', 'item.upgrade': 'Upgrade / Downgrade', 'item.paymentMethods': 'Payment methods',
    'item.billingHistory': 'Billing history', 'item.invoices': 'Invoices', 'item.usageLimits': 'Usage and limits',
    'item.cancelSubscription': 'Cancel subscription',
    'item.developer.mode': 'Developer mode', 'desc.developer.mode': 'Shows diagnostics for this device.',
    'item.developer.debugLogs': 'Debug logs', 'desc.developer.debugLogs': 'Records runtime errors from now on (kept in memory, max 100).',
    'item.debugLog': 'Captured errors', 'item.environment': 'Environment', 'item.localStorage': 'Local storage / project data',
    'item.apiConfig': 'API configuration', 'item.cdxConfig': 'CDX-specific configuration',
    'desc.cdxConfig': 'No CDX configuration exists in the code yet.',
    'debug.off': 'Turn on Debug logs to start recording.', 'debug.empty': 'No errors recorded since Debug logs was turned on.',
    'item.version': 'Current version', 'item.changelog': "What's new / Changelog", 'item.terms': 'Terms of Service',
    'item.privacy': 'Privacy Policy', 'item.licenses': 'Open-source licenses', 'item.support': 'Contact / Support',
    'desc.support': 'No support contact has been set up yet.',
    'doc.draftBanner': 'DRAFT: not reviewed by a lawyer and not in effect.',
    'doc.loading': 'Loading…', 'doc.loadFailed': 'Could not open {file}. It needs the app to be served over http(s).',
    'toast.exported': 'Backup downloaded ({projects} projects)', 'toast.exportFailed': 'Export failed',
    'toast.import.invalidJson': 'That file is not valid JSON', 'toast.import.notBackup': 'That file is not a SUPERIO-X backup',
    'toast.import.version': 'Backup version not supported', 'toast.importFailed': 'Import failed',
    'confirm.import': 'Import {keys} saved items and {projects} CODE projects? Items with the same name will be replaced. The app will reload.',
    'toast.imported': 'Import complete. Reloading…',
    'confirm.clearCache': 'Clear cached NEWS articles? Your profile, settings and CODE projects are kept.',
    'toast.cacheCleared': 'Cache cleared', 'toast.cacheEmpty': 'Cache was already empty',
    'confirm.reset': 'Reset all Settings to defaults? Your profile and CODE projects are kept.',
    'toast.reset': 'Preferences reset',
    'usage.profile': 'Profile', 'usage.settings': 'Settings', 'usage.newsCache': 'NEWS cache', 'usage.other': 'Other',
    'usage.projects': 'CODE projects ({count})', 'usage.browser': 'Browser total'
  });
})(window);

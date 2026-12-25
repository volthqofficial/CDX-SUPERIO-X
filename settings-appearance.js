/* settings-appearance.js — SUPERIO-X · free System Appearance.
 * Applies theme, density, animations and language to <html> before first paint.
 * Must be loaded in <head> AFTER the stylesheets and settings-store.js.
 *
 * Theme strategy: the existing stylesheets use @media (prefers-color-scheme)
 * in about 10 files. Instead of duplicating every dark/light block, this file
 * flips those media rules through the CSSOM when the user forces Light or Dark,
 * and restores them for Auto. No existing CSS file has to change for theming.
 * Limitation: browsers block CSSOM access for pages opened as file:// (Chrome),
 * so manual Light/Dark needs the app served over http(s). Auto always works.
 */
(function (global) {
  'use strict';
  if (global.SuperioAppearance) return;

  var root = document.documentElement;
  var store = global.SuperioSettings;
  var osDark = global.matchMedia ? global.matchMedia('(prefers-color-scheme: dark)') : null;
  var SCHEME_RE = /\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi;

  var tracked = [];          // [{ rule, original }] — strong refs keep CSSOM objects stable
  var seen = new Set();
  var cssomBlocked = false;
  var lastResolved = '';
  var themeFadeTimer = 0;

  function setting(path, fallback) {
    var v = store ? store.get(path) : undefined;
    return v === undefined ? fallback : v;
  }

  function collect(rules) {
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      if (rule.media && rule.cssRules && !seen.has(rule)) {
        var text = rule.media.mediaText;
        if (/prefers-color-scheme/i.test(text)) {
          tracked.push({ rule: rule, original: text });
          seen.add(rule);
        }
      }
      if (rule.cssRules) collect(rule.cssRules);
    }
  }

  function scanStyleSheets() {
    var sheets = document.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var rules = null;
      try { rules = sheets[i].cssRules; } catch (e) { cssomBlocked = true; continue; }
      if (rules) collect(rules);
    }
  }

  // forced: 'light' | 'dark' | null (null = Auto, restore original queries)
  function rewriteMediaRules(forced) {
    for (var i = 0; i < tracked.length; i++) {
      var t = tracked[i];
      var next = t.original;
      if (forced) {
        var simple = t.original.replace(SCHEME_RE, '').trim() === '';
        if (simple) {
          next = t.original.toLowerCase().indexOf(forced) !== -1 ? 'all' : 'not all';
        } else {
          next = t.original.replace(SCHEME_RE, function (_m, v) {
            return v.toLowerCase() === forced ? '(min-width: 0px)' : '(max-width: -1px)';
          });
        }
      }
      if (t.rule.media.mediaText !== next) {
        try { t.rule.media.mediaText = next; } catch (e) { /* ignore a single bad rule */ }
      }
    }
  }

  function resolvedTheme() {
    var pref = setting('appearance.theme', 'auto');
    if (pref === 'light' || pref === 'dark') {
      // Manual theme only works when the CSSOM is readable.
      if (!cssomBlocked) return pref;
    }
    return osDark && osDark.matches ? 'dark' : 'light';
  }

  function resolvedLanguage() {
    if (global.SuperioI18n) return global.SuperioI18n.lang();
    var pref = setting('appearance.language', 'auto');
    return pref === 'auto' ? 'en' : pref;
  }

  function motionOn() {
    if (!setting('appearance.animations', true)) return false;
    try {
      if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    } catch (e) { /* matchMedia can throw */ }
    return true;
  }

  function writeChrome(theme, forced) {
    root.setAttribute('data-theme', forced || 'auto');
    root.setAttribute('data-theme-resolved', theme);
    root.style.colorScheme = forced ? forced : '';
    root.setAttribute('data-density', setting('appearance.density', 'comfortable'));
    if (setting('appearance.animations', true)) root.removeAttribute('data-motion');
    else root.setAttribute('data-motion', 'off');
    root.setAttribute('lang', resolvedLanguage());
    if (global.SuperioPersonalization) global.SuperioPersonalization.apply();
  }

  function apply() {
    scanStyleSheets();
    var pref = setting('appearance.theme', 'auto');
    var forced = (pref === 'light' || pref === 'dark') && !cssomBlocked ? pref : null;
    var theme = resolvedTheme();
    var changing = !!(lastResolved && lastResolved !== theme);

    function commit() {
      rewriteMediaRules(forced);
      writeChrome(theme, forced);
      lastResolved = theme;
    }

    if (!changing || !motionOn()) {
      if (themeFadeTimer) {
        global.clearTimeout(themeFadeTimer);
        themeFadeTimer = 0;
      }
      root.classList.remove('cdx-theme-fade');
      commit();
      return;
    }

    if (themeFadeTimer) global.clearTimeout(themeFadeTimer);
    root.classList.add('cdx-theme-fade');
    void root.offsetWidth;
    global.requestAnimationFrame(function () {
      commit();
      themeFadeTimer = global.setTimeout(function () {
        root.classList.remove('cdx-theme-fade');
        themeFadeTimer = 0;
      }, 680);
    });
  }

  global.SuperioAppearance = {
    apply: apply,
    resolvedTheme: resolvedTheme,
    // false when the page is opened as file:// in a browser that blocks the CSSOM
    manualThemeSupported: function () { return !cssomBlocked; }
  };

  apply();

  if (store) store.subscribe(function (path) {
    if (path === '*' || /^(appearance|personalization)\./.test(path)) apply();
  });
  if (osDark) {
    var onOsChange = function () { if (setting('appearance.theme', 'auto') === 'auto') apply(); };
    if (osDark.addEventListener) osDark.addEventListener('change', onOsChange);
    else if (osDark.addListener) osDark.addListener(onOsChange);
  }
  // Stylesheets added later (none today) are picked up on these passes.
  document.addEventListener('DOMContentLoaded', apply, { once: true });
  global.addEventListener('load', apply, { once: true });
})(window);

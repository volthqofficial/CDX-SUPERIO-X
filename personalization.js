/* personalization.js — SUPERIO-X · Premium Personalization (kept separate
 * from free System Appearance). Dormant until entitlements.js unlocks it.
 * Today only the accent colour has an implementation, because main.css
 * already exposes an --accent token. Cover, premium themes, backgrounds
 * and visual styles have no design spec yet, so they are not built.
 */
(function (global) {
  'use strict';
  if (global.SuperioPersonalization) return;

  function entitled(feature) {
    var e = global.SuperioEntitlements;
    return !!(e && e.has(feature));
  }

  function apply() {
    var root = document.documentElement;
    var store = global.SuperioSettings;
    var accent = store ? store.get('personalization.accent') : null;
    if (accent && entitled('personalization.accent')) {
      root.style.setProperty('--accent', accent);
      root.setAttribute('data-accent', 'custom');
    } else {
      root.style.removeProperty('--accent');
      root.removeAttribute('data-accent');
    }
  }

  global.SuperioPersonalization = {
    FEATURES: ['accent', 'cover', 'themes', 'backgrounds', 'styles'],
    BUILT: ['accent'],
    isAvailable: function (feature) { return entitled('personalization.' + feature); },
    apply: apply
  };
})(window);

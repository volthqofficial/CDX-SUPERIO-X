/* entitlements.js — SUPERIO-X · what the current user is allowed to use.
 * There is no billing backend yet, so every user is on the Free plan and
 * no premium feature is ever unlocked. When billing exists, replace the
 * body of plan() with the value verified by the server (never trust a
 * value the browser can edit, such as localStorage).
 */
(function (global) {
  'use strict';
  if (global.SuperioEntitlements) return;

  var PLAN = 'free';
  var PREMIUM_FEATURES = [
    'personalization.accent',
    'personalization.cover',
    'personalization.themes',
    'personalization.backgrounds',
    'personalization.styles'
  ];

  global.SuperioEntitlements = {
    plan: function () { return PLAN; },
    isPremium: function () { return PLAN !== 'free'; },
    has: function (feature) {
      if (PREMIUM_FEATURES.indexOf(feature) !== -1) return PLAN !== 'free';
      return true; // non-premium features are free
    },
    billingAvailable: function () { return false; }
  };
})(window);

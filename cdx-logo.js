/* cdx-logo.js - CDX logo, single source of truth.
   Vector traced from the supplied CDX logo artwork (hexagon + X blades).
   Load before code-workspace.js. Usage:
     SuperioX.cdxLogo.svg('my-class')  -> inline SVG string, fill: currentColor
     <span data-cdx-logo></span>       -> auto-filled on load
   Standalone files: cdx-logo.svg (white), cdx-logo-black.svg (black). */
(function (global) {
  'use strict';
  var PATH = 'M21.37 27.41L24.54 29.43L27.13 31.35L31.73 35.28L36.53 40.27L45.54 50.82L45.54 51.01L37.2 60.31L31.25 66.16L25.78 70.48L21.47 73.16L22.81 72.87L27.41 71.15L31.35 69.23L35.18 66.93L39.02 64.24L41.42 62.32L45.06 59.06L49.09 54.94L49.28 54.94L55.23 60.69L58.3 63.19L62.13 65.97L64.72 67.6L70.09 70.38L73.83 71.91L74.5 72.01L77.96 73.26L72.97 69.9L67.98 65.68L62.9 60.41L53.79 49.86L64.15 38.54L68.46 34.42L73.93 30.1L74.31 30L77.96 27.41L74.02 28.76L70.76 30.2L66.93 32.21L63.28 34.51L57.34 39.02L53.69 42.38L50.24 45.92L42.09 38.44L36.14 34.13L30 30.68L25.88 28.95ZM48.8 54.36L46.12 57.05L42.47 60.31L35.57 65.58L27.8 70.19L24.92 71.53L24.73 71.43L29.14 68.27L33.84 64.24L39.98 58.1L45.92 51.39ZM74.79 29.24L74.6 29.52L71.53 31.54L65.58 36.53L60.98 41.13L53.5 49.28L53.31 49.28L50.62 46.4L53.5 43.53L56.86 40.55L62.52 36.14L69.23 31.92L74.6 29.14ZM23.48 28.47L23.67 28.37L26.65 29.62L31.35 32.02L37.1 35.66L41.22 38.92L45.73 43.05L53.21 50.91L60.02 58.68L64.91 63.67L70.38 68.37L75.94 72.2L75.65 72.3L72.87 71.24L69.23 69.42L63 65.58L58.3 62.04L54.27 58.39L48.8 52.73L36.91 39.4L32.98 35.66L29.72 32.88L27.41 31.15L23.67 28.76ZM50.05 2L8.14 25.98L8.14 74.31L18.02 80.07L18.78 80.35L22.43 82.56L26.26 84.57L49.86 98L67.02 88.51L91.86 74.31L91.86 26.07ZM49.76 3.92L50.34 4.01L54.75 6.51L60.12 9.77L88.22 25.69L90.23 27.03L90.23 73.45L50.14 96.18L49.86 96.18L37.96 89.56L9.77 73.45L9.77 27.03L10.44 26.46L29.81 15.52Z';
  function svg(className) {
    return '<svg class="' + (className || 'cdx-logo') + '" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">' +
      '<path fill-rule="evenodd" d="' + PATH + '"/></svg>';
  }
  global.SuperioX = global.SuperioX || {};
  global.SuperioX.cdxLogo = { path: PATH, svg: svg };
  function fill() {
    document.querySelectorAll('[data-cdx-logo]').forEach(function (el) {
      el.innerHTML = svg(el.getAttribute('data-cdx-logo-class') || 'cdx-logo');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill);
  else fill();
})(window);

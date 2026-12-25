/**
 * explore-icons.js — SUPERIO-X-BENCHMARK / CDX CODE
 * Inline SVG icons for Explore sections, types and areas.
 * Load before explore.js. No dependencies.
 */
(function() {
  'use strict';
  
  function svg(body) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ' +
      'aria-hidden="true" focusable="false">' + body + '</svg>';
  }
  window.SuperioExploreIcons = {
    /* Top sections — SVG appears beside the selected name only, X style. */
    explore: svg('<circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5" fill="currentColor" stroke="none"/>'),
    trending: svg('<polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/>'),
    software: svg('<polyline points="8 7 3.5 12 8 17"/><polyline points="16 7 20.5 12 16 17"/><line x1="13.5" y1="5" x2="10.5" y2="19"/>'),
    ai: svg('<path d="M12 3l1.7 4.6L18 9.3l-4.3 1.7L12 15.6l-1.7-4.6L6 9.3l4.3-1.7z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>'),
    agent: svg('<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4.5"/><circle cx="12" cy="3.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="9.2" cy="13" r="1.15" fill="currentColor" stroke="none"/><circle cx="14.8" cy="13" r="1.15" fill="currentColor" stroke="none"/><path d="M9.5 16.4h5"/>'),
    accounts: svg('<circle cx="12" cy="8.2" r="3.8"/><path d="M4.8 20a7.4 7.4 0 0 1 14.4 0"/>'),
    you: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="9.6" r="3" fill="currentColor" stroke="none"/><path d="M6.2 18.4a6.4 6.4 0 0 1 11.6 0" fill="currentColor" stroke="none"/>'),
    live: svg('<circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6"/>'),
    launches: svg('<path d="M5 15c-1.2 1-2 3.4-2 5 1.6 0 4-.8 5-2"/><path d="M14.5 4.5c2.8-1.6 6-1.7 6-1.7s-.1 3.2-1.7 6c-2.2 3.9-6.3 7-9.3 7L6 12.3c0-3 3.1-7.1 8.5-7.8z"/><circle cx="14.8" cy="9.2" r="1.8"/>'),
    all: svg('<circle cx="5" cy="5" r="1.6"/><circle cx="12" cy="5" r="1.6"/><circle cx="19" cy="5" r="1.6"/><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/><circle cx="5" cy="19" r="1.6"/><circle cx="12" cy="19" r="1.6"/><circle cx="19" cy="19" r="1.6"/>'),
    /* Areas — what the software / AI / agent is for. */
    finance: svg('<path d="M4 19V6"/><path d="M4 19h16"/><polyline points="7 15 10.5 11 13.5 13.5 18 8"/><polyline points="14.5 8 18 8 18 11.5"/>'),
    dev: svg('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 9h18"/><polyline points="7 12.5 9.5 15 7 17.5"/><line x1="12" y1="17.5" x2="16.5" y2="17.5"/>'),
    productivity: svg('<rect x="4" y="4" width="16" height="16" rx="3"/><polyline points="8.5 12.5 11 15 15.5 9.5"/>'),
    design: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="8.6" cy="10" r="1.15" fill="currentColor" stroke="none"/><circle cx="12" cy="7.6" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.4" cy="10" r="1.15" fill="currentColor" stroke="none"/><path d="M12 20.5c-1.8 0-2.6-1.2-2.6-2.4 0-1.5 1.2-2.1 2.8-2.1H17a3.5 3.5 0 0 0 3.5-3.5"/>'),
    business: svg('<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M9 7.5V6a3 3 0 0 1 3-3 3 3 0 0 1 3 3v1.5"/><path d="M3.5 13h17"/>'),
    education: svg('<path d="M3 9.5L12 5l9 4.5-9 4.5z"/><path d="M6.5 11.5V16c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8v-4.5"/><path d="M21 9.5V15"/>'),
    health: svg('<path d="M12 20s-7-4.3-7-9.6A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 7 3.4C19 15.7 12 20 12 20z"/><polyline points="6.5 12 9.5 12 11 9.8 13 14 14.5 12 17.5 12"/>'),
    security: svg('<path d="M12 3l7 2.6v5.2c0 4.6-3 8-7 9.7-4-1.7-7-5.1-7-9.7V5.6z"/><polyline points="9 11.8 11.2 14 15 9.8"/>'),
    data: svg('<ellipse cx="12" cy="5.8" rx="7" ry="2.8"/><path d="M5 5.8v12.4c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V5.8"/><path d="M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8"/>'),
    creative: svg('<path d="M5 19l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18z"/><path d="M14.5 6.5l3 3"/>'),
    games: svg('<rect x="3" y="8" width="18" height="9" rx="4.5"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="15.8" cy="11.4" r="1" fill="currentColor" stroke="none"/><circle cx="18" cy="14" r="1" fill="currentColor" stroke="none"/>'),
    social: svg('<circle cx="8.5" cy="9" r="3.2"/><path d="M3 19a5.6 5.6 0 0 1 11 0"/><path d="M15.5 6.4a3.2 3.2 0 0 1 0 5.2M17.8 14.2A5.6 5.6 0 0 1 21 19"/>'),
    research: svg('<circle cx="10.8" cy="10.8" r="6.3"/><line x1="15.6" y1="15.6" x2="20.5" y2="20.5"/><path d="M8.2 13.2l1.8-2 1.6 1.4 2.2-2.8"/>'),
    utilities: svg('<path d="M14.7 6.3a4.2 4.2 0 0 1 5.6-4l-2.7 2.7 1.4 2.4 3-1a4.2 4.2 0 0 1-5.5 3.7L8 18.7a2 2 0 0 1-2.8-2.8l8.6-8.5a4.2 4.2 0 0 1 .9-1.1z"/>'),
    creator: svg('<circle cx="12" cy="8.2" r="3.8"/><path d="M4.8 20a7.4 7.4 0 0 1 14.4 0"/>'),
    developer: svg('<polyline points="8 7 3.5 12 8 17"/><polyline points="16 7 20.5 12 16 17"/>'),
    company: svg('<path d="M5 21V5.5A1.5 1.5 0 0 1 6.5 4h7A1.5 1.5 0 0 1 15 5.5V21"/><path d="M15 10h3.5A1.5 1.5 0 0 1 20 11.5V21"/><path d="M3.5 21h17"/><path d="M8 8h1.6M8 11.5h1.6M8 15h1.6M11.4 8H13M11.4 11.5H13M11.4 15H13"/>'),
    empty: svg('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 15.5a5 5 0 0 0 7 0"/><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/>')
  };
})();
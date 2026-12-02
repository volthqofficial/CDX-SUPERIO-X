/**
 * overview-utils.js — Funciones puras y helpers visuales.
 */

export function formatMetric(value, unit) {
  if (value == null) return '—';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'ms') return `${value.toFixed(0)} ms`;
  if (unit === '$') return `$${value.toFixed(3)}`;
  if (unit === 't/s') return `${value.toFixed(0)} t/s`;
  return value.toString();
}

export function getIntegrityLabel(sourceType) {
  const labels = {
    'cdx_measured': { text: 'CDX Verified', class: 'integrity-cdx' },
    'third_party': { text: 'Third-party', class: 'integrity-third' },
    'provider_reported': { text: 'Provider', class: 'integrity-provider' },
    'user_submitted': { text: 'User Data', class: 'integrity-user' }
  };
  return labels[sourceType] || labels['provider_reported'];
}

export function createIcon(name) {
  const icons = {
    accuracy: '<path d="M12 20v-6M6 20V10M18 20V4"/>', // Chart icon
    latency: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>', // Clock
    cost: '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>', // Dollar
    usage: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>' // Box
  };
  return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[name] || icons.accuracy}</svg>`;
}
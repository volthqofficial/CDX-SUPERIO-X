/**
 * overview-components.js — Generadores de HTML
 */
import { formatMetric, getIntegrityLabel } from './overview-utils.js';

export function createSegmentedControl(activeMode) {
  return `
    <div class="overview-segmented-control">
      <div class="overview-segmented-pill"></div>
      <button class="overview-segment ${activeMode === 'you' ? 'active' : ''}" data-mode="you">YOU</button>
      <button class="overview-segment ${activeMode === 'world' ? 'active' : ''}" data-mode="world">WORLD</button>
    </div>
  `;
}

/* HEADER INTERNO */
export function createInnerHeader(activeView) {
  const views = [
    { id: 'overview', label: 'Overview' },
    { id: 'performance', label: 'Performance' },
    { id: 'cost', label: 'Cost Analysis' },
    { id: 'models', label: 'Models' }
  ];
  
  return `
    <div class="overview-inner-header">
      <button class="overview-pill-btn">
        <span>Models</span>
        <div class="pill-icon-plus">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </div>
      </button>

      <select class="overview-view-selector" id="view-selector">
        ${views.map(v => `
          <option value="${v.id}" ${activeView === v.id ? 'selected' : ''}>
            ${v.label}
          </option>
        `).join('')}
      </select>
    </div>
  `;
}

export function createMetricItem(title, metric) {
  if (!metric) return '';
  const integrity = getIntegrityLabel(metric.sourceType);
  
  return `
    <div class="metric-block">
      <div class="metric-header">
        <span class="metric-title">${title}</span>
        <span class="integrity-badge ${integrity.class}">${integrity.text}</span>
      </div>
      <div class="metric-value">${formatMetric(metric.value, metric.unit)}</div>
      <div class="metric-context">vs last period</div>
    </div>
  `;
}

export function createDataTable(title, models) {
  if (!models || !models.length) return '';
  
  const rows = models.map(m => `
    <div class="overview-list-item">
      <div class="list-item-left">
        <div class="model-name">${m.name}</div>
        <div class="model-provider">${m.provider} • ${m.version}</div>
      </div>
      <div class="list-item-right">
        <span class="list-metric">${formatMetric(m.metrics.accuracy?.value, '%')}</span>
        <svg class="list-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="9 18 15 12 9 6"></polyline>
        </svg>
      </div>
    </div>
  `).join('');
  
  return `
    <div class="overview-list-container">
      <h3 class="overview-section-title" style="padding-left: 4px;">${title}</h3>
      <div class="overview-list">
        ${rows}
      </div>
    </div>
  `;
}

/* SKELETON SCREEN GENERATOR */
export function createSkeletonCard() {
  return `
    <div class="overview-view-content is-active">
      <div class="overview-unified-card skeleton-card">
        
        <!-- Header Skeleton -->
        <div class="overview-inner-header-wrapper" style="display:flex; justify-content:space-between;">
          <div class="skeleton-pill"></div>
          <div class="skeleton-pill" style="width: 120px;"></div>
        </div>

        <!-- Metrics Skeleton (2x2) -->
        <div class="skeleton-metric"></div>
        <div class="skeleton-metric"></div>
        <div class="skeleton-metric"></div>
        <div class="skeleton-metric"></div>

        <!-- Chart Skeleton -->
        <div class="overview-evolution-section-inner">
          <div class="skeleton-title"></div>
          <div class="skeleton-chart"></div>
        </div>

        <!-- List Skeleton -->
        <div class="overview-table-section-inner">
          <div class="skeleton-title"></div>
          <div class="skeleton-list-item"></div>
          <div class="skeleton-list-item"></div>
        </div>

      </div>
    </div>
  `;
}
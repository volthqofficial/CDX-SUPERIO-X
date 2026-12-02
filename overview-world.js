import { createMetricItem, createDataTable, createInnerHeader } from './overview-components.js';

export function renderWorldView(container, data, activeView = 'overview') {
  const topModel = data.models[0];
  let metricsHtml = '';
  
  if (activeView === 'overview') {
    metricsHtml = `
      ${createMetricItem('Top Accuracy', topModel.metrics.accuracy)}
      ${createMetricItem('Best Latency', topModel.metrics.latency)}
      ${createMetricItem('Lowest Cost', topModel.metrics.cost)}
    `;
  } else if (activeView === 'performance') {
    metricsHtml = `
      ${createMetricItem('Avg Accuracy', {value: 89.2, unit: '%', sourceType: 'third_party'})}
      ${createMetricItem('Avg Latency', {value: 310, unit: 'ms', sourceType: 'third_party'})}
      ${createMetricItem('Fastest Model', {value: 120, unit: 'ms', sourceType: 'third_party'})}
    `;
  } else if (activeView === 'cost') {
    metricsHtml = `
      ${createMetricItem('Market Avg Cost', {value: 0.008, unit: '$', sourceType: 'provider_reported'})}
      ${createMetricItem('Lowest Cost', topModel.metrics.cost)}
      ${createMetricItem('Price Drop YoY', {value: -15, unit: '%', sourceType: 'third_party'})}
    `;
  } else {
    metricsHtml = `
      ${createMetricItem('Total Models', {value: 12450, unit: '', sourceType: 'third_party'})}
      ${createMetricItem('New This Month', {value: 342, unit: '', sourceType: 'third_party'})}
    `;
  }
  
  const html = `
    <div class="overview-view-content is-active">
      
      <div class="overview-unified-card">
        
        <!-- HEADER INTERNO (Options / Overview) -->
        <div class="overview-inner-header-wrapper">
          ${createInnerHeader(activeView)}
        </div>

        ${metricsHtml}

        ${activeView === 'overview' || activeView === 'models' ? `
          <div class="overview-table-section-inner">
            ${createDataTable('Global Model Explorer', data.models)}
          </div>
        ` : ''}
      </div>

    </div>
  `;
  
  container.innerHTML = html;
}
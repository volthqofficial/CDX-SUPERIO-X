import { createMetricItem, createDataTable, createInnerHeader } from './overview-components.js';
import { renderOverviewChart } from './overview-charts.js';

export function renderYouView(container, data, activeView = 'overview') {
  const model = data.models[0];
  let metricsHtml = '';
  
  if (activeView === 'overview') {
    metricsHtml = `
      ${createMetricItem('Accuracy', model.metrics.accuracy)}
      ${createMetricItem('Latency', model.metrics.latency)}
      ${createMetricItem('Cost / Req', model.metrics.cost)}
      ${createMetricItem('Usage', model.metrics.usage)}
    `;
  } else if (activeView === 'performance') {
    metricsHtml = `
      ${createMetricItem('Accuracy (P50)', model.metrics.accuracy)}
      ${createMetricItem('Accuracy (P95)', model.metrics.accuracy)}
      ${createMetricItem('Latency P50', model.metrics.latency)}
      ${createMetricItem('Latency P99', model.metrics.latency)}
    `;
  } else if (activeView === 'cost') {
    metricsHtml = `
      ${createMetricItem('Total Cost', model.metrics.cost)}
      ${createMetricItem('Cost per 1k', model.metrics.cost)}
      ${createMetricItem('Growth', {value: 12.5, unit: '%', sourceType: 'user_submitted'})}
      ${createMetricItem('Efficiency', {value: 94, unit: '%', sourceType: 'cdx_measured'})}
    `;
  } else {
    metricsHtml = `
      ${createMetricItem('Total Models', {value: data.models.length, unit: ''})}
      ${createMetricItem('Active Models', {value: 1, unit: ''})}
    `;
  }
  
  const html = `
    <div class="overview-view-content is-active">
      
      <div class="overview-unified-card">
        
        <!-- HEADER INTERNO (Options / Overview) -->
        <div class="overview-inner-header-wrapper">
          ${createInnerHeader(activeView)}
        </div>

        <!-- Grid de Métricas -->
        ${metricsHtml}

        <!-- Gráfico -->
        ${activeView === 'overview' || activeView === 'performance' ? `
          <div class="overview-evolution-section-inner">
            <h3 class="overview-section-title">Performance Evolution</h3>
            <div class="overview-chart-wrapper">
              <div id="overview-evolution-chart" style="width: 100%; height: 220px;"></div>
            </div>
          </div>
        ` : ''}

        <!-- Tabla de Modelos -->
        ${activeView === 'overview' || activeView === 'models' ? `
          <div class="overview-table-section-inner">
            ${createDataTable('Your Models', data.models)}
          </div>
        ` : ''}

      </div>
    </div>
  `;
  
  container.innerHTML = html;
  
  if (activeView === 'overview' || activeView === 'performance') {
    const chartContainer = container.querySelector('#overview-evolution-chart');
    if (chartContainer) renderOverviewChart(chartContainer);
  }
}
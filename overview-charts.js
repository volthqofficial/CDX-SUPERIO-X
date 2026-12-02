/**
 * overview-charts.js — Adaptador que usa el motor global SuperioCharts.
 */
export function renderOverviewChart(container, data) {
  if (!window.SuperioCharts) {
    console.warn('[Overview] SuperioCharts engine not found.');
    return;
  }
  
  const chart = window.SuperioCharts.create(container, { height: 280, theme: 'auto' });
  
  chart.update({
    chartType: 'line',
    categories: ['v1.0', 'v1.1', 'v2.0'],
    series: [{
      id: 'accuracy-trend',
      label: 'Accuracy',
      status: 'measured',
      values: [78, 84, 91]
    }],
    yAxis: { label: 'Score', unit: '%', min: 50, max: 100 },
    xAxis: { label: 'Model Version' }
  });
}
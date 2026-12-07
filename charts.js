/**
 * SUPERIO-X-BENCHMARK charts.js
 * Lightweight, dependency-free chart renderer for benchmark performance
 * and experiment comparison data.
 *
 * Public API:
 *   const chart = SuperioCharts.create(container, options);
 *   chart.update(data);
 *   chart.destroy();
 *   SuperioCharts.getInstance(container);
 *
 * Data contract (see JSDoc below for the full schema):
 *   {
 *     chartType: 'bar' | 'groupedBar' | 'line' | 'scatter',
 *     categories: string[],
 *     series: [{
 *       id: string,
 *       label: string,
 *       status: 'measured' | 'simulated' | 'imported' | 'unavailable',
 *       color?: string,
 *       values?: (number|null)[],
 *       points?: { x: number, y: number }[]
 *     }],
 *     yAxis: { label: string, unit?: string, min?: number, max?: number },
 *     xAxis?: { label: string },
 *     selectedExperimentId?: string,
 *     annotations?: string[]
 *   }
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.SuperioCharts = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Constants & status styling
   * ------------------------------------------------------------------ */

  const STATUS_STYLES = {
    measured: {
      fill: 'rgba(56, 142, 60, 0.85)',
      stroke: '#2e7d32',
      dash: [],
      label: 'Measured',
    },
    simulated: {
      fill: 'rgba(25, 118, 210, 0.15)',
      stroke: '#1565c0',
      dash: [6, 4],
      label: 'Simulated demonstration',
    },
    imported: {
      fill: 'rgba(245, 124, 0, 0.15)',
      stroke: '#e65100',
      dash: [2, 3],
      label: 'Imported report',
    },
    unavailable: {
      fill: 'rgba(158, 158, 158, 0.2)',
      stroke: '#757575',
      dash: [1, 3],
      label: 'Unavailable',
    },
  };

  const THEME = {
    light: {
      background: '#ffffff',
      text: '#212121',
      mutedText: '#616161',
      grid: '#e0e0e0',
      axis: '#9e9e9e',
      annotation: '#d32f2f',
    },
    dark: {
      background: '#121212',
      text: '#f5f5f5',
      mutedText: '#bdbdbd',
      grid: '#2c2c2c',
      axis: '#757575',
      annotation: '#ef5350',
    },
  };

  const DEFAULT_HEIGHT = 320;
  const MOBILE_BREAKPOINT = 600;
  const PADDING = { top: 24, right: 16, bottom: 48, left: 56 };

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */

  let instanceCounter = 0;

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  /** Treat invalid numbers as missing rather than silently replacing with 0. */
  function normaliseValue(value) {
    return isFiniteNumber(value) ? value : null;
  }

  function hasUsableValues(series) {
    if (series.points) {
      return series.points.some(
        (p) => isFiniteNumber(p.x) && isFiniteNumber(p.y)
      );
    }
    return Array.isArray(series.values) && series.values.some(isFiniteNumber);
  }

  /** Compute a “nice” axis scale covering [min, max]. */
  function niceScale(min, max, maxTicks) {
    maxTicks = maxTicks || 6;
    if (!isFiniteNumber(min) || !isFiniteNumber(max) || min === max) {
      return { min: 0, max: 1, step: 0.2, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1] };
    }
    const range = max - min;
    const roughStep = range / (maxTicks - 1);
    const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const norm = roughStep / mag;
    let niceNorm;
    if (norm <= 1) niceNorm = 1;
    else if (norm <= 2) niceNorm = 2;
    else if (norm <= 5) niceNorm = 5;
    else niceNorm = 10;
    const step = niceNorm * mag;
    const niceMin = Math.floor(min / step) * step;
    const niceMax = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = niceMin; v <= niceMax + step * 0.5; v += step) {
      ticks.push(Number(v.toFixed(10)));
    }
    return { min: niceMin, max: niceMax, step, ticks };
  }

  function formatTick(value, unit) {
    if (!isFiniteNumber(value)) return '';
    let formatted;
    if (Math.abs(value) >= 1_000_000) {
      formatted = (value / 1_000_000).toFixed(1) + 'M';
    } else if (Math.abs(value) >= 10_000) {
      formatted = (value / 1_000).toFixed(1) + 'k';
    } else if (Number.isInteger(value)) {
      formatted = String(value);
    } else {
      formatted = value.toFixed(1);
    }
    return unit ? `${formatted} ${unit}` : formatted;
  }

  function truncateLabel(label, maxWidth, ctx) {
    if (!label) return '';
    if (ctx.measureText(label).width <= maxWidth) return label;
    let truncated = label;
    while (truncated.length > 1 && ctx.measureText(truncated + '…').width > maxWidth) {
      truncated = truncated.slice(0, -1);
    }
    return truncated + '…';
  }

  function getPreferredTheme() {
    // Settings > Appearance sets data-theme-resolved on <html> (light | dark).
    // A manual Light/Dark choice must win over the operating system preference.
    if (typeof document !== 'undefined' && document.documentElement) {
      var chosen = document.documentElement.getAttribute('data-theme-resolved');
      if (chosen === 'dark' || chosen === 'light') return chosen;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
    return 'light';
  }

  /* ------------------------------------------------------------------ *
   * Validation
   * ------------------------------------------------------------------ */

  /**
   * Validate and normalise an incoming data object.
   * Never invents data; missing or invalid numeric values become null.
   */
  function validateData(raw) {
    if (!raw || typeof raw !== 'object') {
      throw new Error('SuperioCharts: data must be an object.');
    }

    const chartType = ['bar', 'groupedBar', 'line', 'scatter'].includes(raw.chartType)
      ? raw.chartType
      : 'bar';

    const categories = Array.isArray(raw.categories)
      ? raw.categories.map(String)
      : [];

    const series = Array.isArray(raw.series) ? raw.series : [];

    const normalisedSeries = series.map((s, index) => {
      const status = STATUS_STYLES[s.status] ? s.status : 'unavailable';
      const id = s.id || `series-${index}`;
      const label = s.label || id;

      if (chartType === 'scatter') {
        const points = Array.isArray(s.points)
          ? s.points
              .map((p) => ({
                x: normaliseValue(p.x),
                y: normaliseValue(p.y),
              }))
              .filter((p) => p.x !== null && p.y !== null)
          : [];
        return { id, label, status, color: s.color, points };
      }

      const values = Array.isArray(s.values)
        ? s.values.map(normaliseValue)
        : categories.map(() => null);

      // Ensure length matches categories; pad with nulls rather than zeros.
      while (values.length < categories.length) values.push(null);
      if (values.length > categories.length) values.length = categories.length;

      return { id, label, status, color: s.color, values };
    });

    const yAxis = raw.yAxis && typeof raw.yAxis === 'object' ? raw.yAxis : {};
    const xAxis = raw.xAxis && typeof raw.xAxis === 'object' ? raw.xAxis : {};

    return {
      chartType,
      categories,
      series: normalisedSeries,
      yAxis: {
        label: yAxis.label || '',
        unit: yAxis.unit || '',
        min: isFiniteNumber(yAxis.min) ? yAxis.min : undefined,
        max: isFiniteNumber(yAxis.max) ? yAxis.max : undefined,
      },
      xAxis: {
        label: xAxis.label || '',
      },
      selectedExperimentId: raw.selectedExperimentId || null,
      annotations: Array.isArray(raw.annotations)
        ? raw.annotations.map(String)
        : [],
      raw: raw,
    };
  }

  /* ------------------------------------------------------------------ *
   * ChartRenderer
   * ------------------------------------------------------------------ */

  class ChartRenderer {
    constructor(canvas, data, options) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.data = data;
      this.options = options || {};
      this.theme = THEME[this.options.theme] || THEME[getPreferredTheme()];
      this.dpr = window.devicePixelRatio || 1;
      this.width = 0;
      this.height = 0;
      this.layout = null;
      this._rafId = null;
    }

    resize(cssWidth, cssHeight) {
      this.width = cssWidth;
      this.height = cssHeight;
      this.canvas.width = Math.round(cssWidth * this.dpr);
      this.canvas.height = Math.round(cssHeight * this.dpr);
      this.canvas.style.width = cssWidth + 'px';
      this.canvas.style.height = cssHeight + 'px';
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    render() {
      if (this._rafId) cancelAnimationFrame(this._rafId);
      this._rafId = requestAnimationFrame(() => {
        this._draw();
        this._rafId = null;
      });
    }

    _draw() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = this.theme.background;
      ctx.fillRect(0, 0, w, h);

      if (!this.data.series.length || !this.data.categories.length) {
        this._drawEmptyState(ctx, w, h);
        return;
      }

      const usable = this.data.series.filter(hasUsableValues);
      if (!usable.length) {
        this._drawEmptyState(ctx, w, h);
        return;
      }

      const isMobile = w < MOBILE_BREAKPOINT;
      const padding = {
        top: isMobile ? 32 : PADDING.top,
        right: isMobile ? 8 : PADDING.right,
        bottom: isMobile ? 64 : PADDING.bottom,
        left: isMobile ? 48 : PADDING.left,
      };

      const plotWidth = w - padding.left - padding.right;
      const plotHeight = h - padding.top - padding.bottom;

      if (plotWidth <= 0 || plotHeight <= 0) return;

      const layout = this._computeLayout(plotWidth, plotHeight, padding, isMobile);
      this.layout = layout;

      this._drawGrid(ctx, layout, padding);
      this._drawAxes(ctx, layout, padding, isMobile);

      if (this.data.chartType === 'line') {
        this._drawLineChart(ctx, layout, padding);
      } else if (this.data.chartType === 'scatter') {
        this._drawScatterChart(ctx, layout, padding);
      } else if (this.data.chartType === 'groupedBar') {
        this._drawGroupedBarChart(ctx, layout, padding, isMobile);
      } else {
        this._drawBarChart(ctx, layout, padding, isMobile);
      }

      this._drawLegend(ctx, layout, padding, isMobile);
      this._drawAnnotations(ctx, layout, padding);
    }

    _computeLayout(plotWidth, plotHeight, padding, isMobile) {
      const data = this.data;
      const isScatter = data.chartType === 'scatter';

      let yMin = data.yAxis.min;
      let yMax = data.yAxis.max;

      if (isScatter) {
        const ys = [];
        const xs = [];
        data.series.forEach((s) => {
          (s.points || []).forEach((p) => {
            ys.push(p.y);
            xs.push(p.x);
          });
        });
        const yScale = niceScale(
          yMin !== undefined ? yMin : Math.min(...ys),
          yMax !== undefined ? yMax : Math.max(...ys),
          isMobile ? 4 : 6
        );
        const xScale = niceScale(Math.min(...xs), Math.max(...xs), isMobile ? 4 : 6);
        return {
          isScatter: true,
          plotWidth,
          plotHeight,
          yScale,
          xScale,
          barCount: 0,
        };
      }

      const allValues = [];
      data.series.forEach((s) => {
        if (s.values) {
          s.values.forEach((v) => {
            if (v !== null) allValues.push(v);
          });
        }
      });

      if (!allValues.length) {
        allValues.push(0, 1);
      }

      const rawMin = yMin !== undefined ? yMin : Math.min(0, ...allValues);
      const rawMax = yMax !== undefined ? yMax : Math.max(...allValues);
      const yScale = niceScale(rawMin, rawMax, isMobile ? 4 : 6);

      return {
        isScatter: false,
        plotWidth,
        plotHeight,
        yScale,
        barCount: data.categories.length,
      };
    }

    /* ------------------------- axes & grid ------------------------- */

    _drawGrid(ctx, layout, padding) {
      const { plotWidth, plotHeight, yScale } = layout;
      const x0 = padding.left;
      const y0 = padding.top;

      ctx.save();
      ctx.strokeStyle = this.theme.grid;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);

      yScale.ticks.forEach((tick) => {
        const y = y0 + plotHeight - this._yPos(tick, layout);
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + plotWidth, y);
        ctx.stroke();
      });

      ctx.restore();
    }

    _drawAxes(ctx, layout, padding, isMobile) {
      const { plotWidth, plotHeight, yScale, xScale, isScatter } = layout;
      const x0 = padding.left;
      const y0 = padding.top;

      ctx.save();
      ctx.fillStyle = this.theme.mutedText;
      ctx.strokeStyle = this.theme.axis;
      ctx.lineWidth = 1;
      ctx.font = `${isMobile ? 10 : 11}px system-ui, -apple-system, sans-serif`;

      // Y axis labels
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      yScale.ticks.forEach((tick) => {
        const y = y0 + plotHeight - this._yPos(tick, layout);
        ctx.fillText(formatTick(tick, this.data.yAxis.unit), x0 - 8, y);
      });

      // X axis labels
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      if (isScatter) {
        xScale.ticks.forEach((tick) => {
          const x = x0 + this._xPos(tick, layout);
          ctx.fillText(formatTick(tick), x, y0 + plotHeight + 8);
        });
      } else {
        const count = this.data.categories.length;
        const slotWidth = plotWidth / Math.max(count, 1);
        this.data.categories.forEach((cat, i) => {
          const cx = x0 + slotWidth * (i + 0.5);
          const label = truncateLabel(cat, slotWidth * 0.9, ctx);
          ctx.fillText(label, cx, y0 + plotHeight + 8);
        });
      }

      // Axis titles
      ctx.fillStyle = this.theme.mutedText;
      ctx.font = `${isMobile ? 10 : 11}px system-ui, -apple-system, sans-serif`;

      if (this.data.yAxis.label) {
        ctx.save();
        ctx.translate(12, y0 + plotHeight / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.data.yAxis.label, 0, 0);
        ctx.restore();
      }

      if (this.data.xAxis && this.data.xAxis.label) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(this.data.xAxis.label, x0 + plotWidth / 2, y0 + plotHeight + (isMobile ? 44 : 32));
      }

      ctx.restore();
    }

    /* ------------------------- bar charts ------------------------- */

    _drawBarChart(ctx, layout, padding, isMobile) {
      const { plotWidth, plotHeight, yScale } = layout;
      const x0 = padding.left;
      const y0 = padding.top;
      const count = this.data.categories.length;
      const slotWidth = plotWidth / Math.max(count, 1);
      const barWidth = Math.min(slotWidth * 0.6, 56);
      const baseY = y0 + plotHeight;

      this.data.series.forEach((series) => {
        if (!hasUsableValues(series)) return;
        const style = STATUS_STYLES[series.status];
        const color = series.color || style.fill;

        ctx.save();
        ctx.fillStyle = color;
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = 1.5;
        ctx.setLineDash(style.dash);

        series.values.forEach((value, i) => {
          const cx = x0 + slotWidth * (i + 0.5);
          if (value === null) {
            this._drawMissingBar(ctx, cx, baseY, barWidth, slotWidth, isMobile);
            return;
          }
          const barHeight = (value / (yScale.max - yScale.min)) * plotHeight;
          const y = baseY - barHeight;
          ctx.fillRect(cx - barWidth / 2, y, barWidth, barHeight);
          ctx.strokeRect(cx - barWidth / 2, y, barWidth, barHeight);
        });

        ctx.restore();
      });
    }

    _drawGroupedBarChart(ctx, layout, padding, isMobile) {
      const { plotWidth, plotHeight, yScale } = layout;
      const x0 = padding.left;
      const y0 = padding.top;
      const count = this.data.categories.length;
      const seriesCount = this.data.series.length;
      const slotWidth = plotWidth / Math.max(count, 1);
      const groupWidth = slotWidth * 0.8;
      const barWidth = Math.min(groupWidth / Math.max(seriesCount, 1), 32);
      const baseY = y0 + plotHeight;

      this.data.series.forEach((series, sIndex) => {
        if (!hasUsableValues(series)) return;
        const style = STATUS_STYLES[series.status];
        const color = series.color || style.fill;

        ctx.save();
        ctx.fillStyle = color;
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = 1.2;
        ctx.setLineDash(style.dash);

        series.values.forEach((value, i) => {
          const groupCenter = x0 + slotWidth * (i + 0.5);
          const offset = (sIndex - (seriesCount - 1) / 2) * barWidth;
          const cx = groupCenter + offset;

          if (value === null) {
            this._drawMissingBar(ctx, cx, baseY, barWidth, barWidth, isMobile);
            return;
          }

          const barHeight = (value / (yScale.max - yScale.min)) * plotHeight;
          const y = baseY - barHeight;
          ctx.fillRect(cx - barWidth / 2, y, barWidth, barHeight);
          ctx.strokeRect(cx - barWidth / 2, y, barWidth, barHeight);
        });

        ctx.restore();
      });
    }

    _drawMissingBar(ctx, cx, baseY, barWidth, slotWidth, isMobile) {
      const h = Math.max(8, Math.min(16, slotWidth * 0.2));
      ctx.save();
      ctx.strokeStyle = this.theme.mutedText;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(cx - barWidth / 2, baseY - h, barWidth, h);
      if (!isMobile) {
        ctx.fillStyle = this.theme.mutedText;
        ctx.font = '9px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('N/A', cx, baseY - h - 2);
      }
      ctx.restore();
    }

    /* ------------------------- line chart ------------------------- */

    _drawLineChart(ctx, layout, padding) {
      const { plotWidth, plotHeight, yScale } = layout;
      const x0 = padding.left;
      const y0 = padding.top;
      const count = this.data.categories.length;
      const stepX = count > 1 ? plotWidth / (count - 1) : 0;

      this.data.series.forEach((series) => {
        if (!hasUsableValues(series)) return;
        const style = STATUS_STYLES[series.status];
        const color = series.color || style.stroke;

        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash(style.dash);

        let started = false;
        ctx.beginPath();

        series.values.forEach((value, i) => {
          if (value === null) {
            started = false;
            return;
          }
          const x = x0 + stepX * i;
          const y = y0 + plotHeight - this._yPos(value, layout);

          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        });

        ctx.stroke();

        // Points
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        series.values.forEach((value, i) => {
          if (value === null) return;
          const x = x0 + stepX * i;
          const y = y0 + plotHeight - this._yPos(value, layout);
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.restore();
      });
    }

    /* ------------------------- scatter chart ------------------------- */

    _drawScatterChart(ctx, layout, padding) {
      const { plotWidth, plotHeight, xScale, yScale } = layout;
      const x0 = padding.left;
      const y0 = padding.top;

      this.data.series.forEach((series) => {
        if (!series.points || !series.points.length) return;
        const style = STATUS_STYLES[series.status];
        const color = series.color || style.stroke;

        ctx.save();
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.setLineDash(style.dash);

        series.points.forEach((p) => {
          const x = x0 + this._xPos(p.x, layout);
          const y = y0 + plotHeight - this._yPos(p.y, layout);
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });

        ctx.restore();
      });
    }

    /* ------------------------- legend & annotations ------------------------- */

    _drawLegend(ctx, layout, padding, isMobile) {
      const seriesWithData = this.data.series.filter(
        (s) => hasUsableValues(s) || s.status === 'unavailable'
      );
      if (!seriesWithData.length) return;

      const x0 = padding.left;
      const y = isMobile ? 16 : 12;
      let cursorX = x0;

      ctx.save();
      ctx.font = `${isMobile ? 9 : 10}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      seriesWithData.forEach((series) => {
        const style = STATUS_STYLES[series.status];
        const color = series.color || style.fill;
        const label = series.label;

        const swatchW = 12;
        const swatchH = 8;
        const gap = 4;
        const textW = ctx.measureText(label).width;
        const itemW = swatchW + gap + textW + 12;

        if (cursorX + itemW > this.width - padding.right) {
          return; // avoid overflow; keep legend readable on narrow screens
        }

        ctx.fillStyle = color;
        ctx.fillRect(cursorX, y - swatchH / 2, swatchW, swatchH);
        ctx.strokeStyle = style.stroke;
        ctx.setLineDash(style.dash);
        ctx.strokeRect(cursorX, y - swatchH / 2, swatchW, swatchH);
        ctx.setLineDash([]);

        ctx.fillStyle = this.theme.text;
        ctx.fillText(label, cursorX + swatchW + gap, y);

        cursorX += itemW;
      });

      ctx.restore();
    }

    _drawAnnotations(ctx, layout, padding) {
      if (!this.data.annotations.length) return;
      const x0 = padding.left;
      const y = padding.top + layout.plotHeight + 4;
      ctx.save();
      ctx.fillStyle = this.theme.annotation;
      ctx.font = '9px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      this.data.annotations.slice(0, 2).forEach((note, i) => {
        ctx.fillText(note, x0, y + i * 12);
      });
      ctx.restore();
    }

    /* ------------------------- empty state ------------------------- */

    _drawEmptyState(ctx, w, h) {
      ctx.save();
      ctx.fillStyle = this.theme.mutedText;
      ctx.font = '13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('No chart data available', w / 2, h / 2 - 8);
      ctx.font = '11px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        'Check the selected experiment, dataset, or date range.',
        w / 2,
        h / 2 + 12
      );
      ctx.restore();
    }

    /* ------------------------- scale helpers ------------------------- */

    _yPos(value, layout) {
      const { yScale, plotHeight } = layout;
      const range = yScale.max - yScale.min || 1;
      return ((value - yScale.min) / range) * plotHeight;
    }

    _xPos(value, layout) {
      const { xScale, plotWidth } = layout;
      const range = xScale.max - xScale.min || 1;
      return ((value - xScale.min) / range) * plotWidth;
    }

    destroy() {
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * SuperioCharts controller
   * ------------------------------------------------------------------ */

  class SuperioCharts {
    /**
     * @param {HTMLElement} container
     * @param {Object} options
     * @param {'light'|'dark'|'auto'} [options.theme='auto']
     * @param {number} [options.height=320]
     */
    constructor(container, options) {
      if (!container || !(container instanceof HTMLElement)) {
        throw new Error('SuperioCharts: a valid container element is required.');
      }

      this.container = container;
      this.options = Object.assign(
        { theme: 'auto', height: DEFAULT_HEIGHT },
        options || {}
      );
      this.chartId = ++instanceCounter;

      this._resizeObserver = null;
      this._themeMedia = null;
      this._themeListener = null;
      this._destroyed = false;
      this._data = null;
      this._renderer = null;

      this._buildDOM();
      this._setupResize();
      this._setupThemeListener();
    }

    _buildDOM() {
      this.container.classList.add('superio-chart-container');
      this.container.innerHTML = '';

      this.canvas = document.createElement('canvas');
      this.canvas.setAttribute('role', 'img');
      this.canvas.setAttribute('aria-label', 'Benchmark performance chart');
      this.canvas.className = 'superio-chart-canvas';

      this.summary = document.createElement('div');
      this.summary.className = 'superio-chart-sr-summary';
      this.summary.setAttribute('aria-live', 'polite');
      this.summary.style.cssText =
        'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;';

      this.container.appendChild(this.canvas);
      this.container.appendChild(this.summary);

      const theme =
        this.options.theme === 'auto'
          ? getPreferredTheme()
          : this.options.theme === 'dark'
          ? 'dark'
          : 'light';

      this._renderer = new ChartRenderer(this.canvas, validateData({ series: [], categories: [] }), {
        theme,
      });
      this._renderer.resize(this.container.clientWidth || 320, this.options.height);
      this._renderer.render();
    }

    _setupResize() {
      const target = this.container;
      let rafId = null;

      const onResize = () => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          if (this._destroyed || !this._renderer) return;
          const width = Math.max(target.clientWidth, 120);
          this._renderer.resize(width, this.options.height);
          this._renderer.render();
          rafId = null;
        });
      };

      if (typeof ResizeObserver !== 'undefined') {
        this._resizeObserver = new ResizeObserver(onResize);
        this._resizeObserver.observe(target);
      } else {
        this._resizeFallback = onResize;
        window.addEventListener('resize', this._resizeFallback);
      }
    }

    _setupThemeListener() {
      if (this.options.theme !== 'auto' || !window.matchMedia) return;

      this._themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
      this._themeListener = () => {
        if (this._destroyed || !this._renderer) return;
        const name = getPreferredTheme();
        const next = THEME[name] || THEME.light;
        if (this._renderer.theme === next) return;
        this._renderer.theme = next;
        this._renderer.render();
      };

      if (this._themeMedia.addEventListener) {
        this._themeMedia.addEventListener('change', this._themeListener);
      } else if (this._themeMedia.addListener) {
        this._themeMedia.addListener(this._themeListener);
      }
    }

    /**
     * Update the chart with new data.
     * Replaces the previous dataset without adding duplicate listeners or observers.
     * @param {Object} rawData
     */
    update(rawData) {
      if (this._destroyed) return;

      let data;
      try {
        data = validateData(rawData);
      } catch (err) {
        console.warn('SuperioCharts: invalid data –', err.message);
        data = validateData({ series: [], categories: [] });
      }

      this._data = data;

      const theme =
        this.options.theme === 'auto'
          ? getPreferredTheme()
          : this.options.theme === 'dark'
          ? 'dark'
          : 'light';

      if (this._renderer) this._renderer.destroy();

      this._renderer = new ChartRenderer(this.canvas, data, { theme });
      this._renderer.resize(
        Math.max(this.container.clientWidth, 120),
        this.options.height
      );
      this._renderer.render();

      this._updateAccessibleSummary(data);
    }

    _updateAccessibleSummary(data) {
      const parts = [];
      parts.push(`Chart type: ${data.chartType}.`);

      if (data.categories.length) {
        parts.push(`Categories: ${data.categories.join(', ')}.`);
      }

      data.series.forEach((s) => {
        if (!hasUsableValues(s)) {
          parts.push(`${s.label}: unavailable.`);
          return;
        }
        const statusLabel = STATUS_STYLES[s.status].label;
        parts.push(`${s.label} (${statusLabel}).`);
      });

      if (data.yAxis.label) {
        parts.push(
          `Y axis: ${data.yAxis.label}${data.yAxis.unit ? ' in ' + data.yAxis.unit : ''}.`
        );
      }

      if (data.annotations.length) {
        parts.push(`Notes: ${data.annotations.join(' ')}`);
      }

      this.summary.textContent = parts.join(' ');
    }

    destroy() {
      this._destroyed = true;

      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }

      if (this._resizeFallback) {
        window.removeEventListener('resize', this._resizeFallback);
        this._resizeFallback = null;
      }

      if (this._themeMedia && this._themeListener) {
        if (this._themeMedia.removeEventListener) {
          this._themeMedia.removeEventListener('change', this._themeListener);
        } else if (this._themeMedia.removeListener) {
          this._themeMedia.removeListener(this._themeListener);
        }
        this._themeMedia = null;
        this._themeListener = null;
      }

      if (this._renderer) {
        this._renderer.destroy();
        this._renderer = null;
      }

      if (this.container) {
        this.container.innerHTML = '';
        this.container.classList.remove('superio-chart-container');
      }

      instances.delete(this.container);
    }
  }

  /* ------------------------------------------------------------------ *
   * Instance registry (prevents duplicate charts in the same container)
   * ------------------------------------------------------------------ */

  const instances = new Map();

  function repaintAutoThemes() {
    const name = getPreferredTheme();
    const theme = THEME[name] || THEME.light;
    instances.forEach((chart) => {
      if (!chart || chart._destroyed || !chart._renderer) return;
      if (chart.options.theme === 'light' || chart.options.theme === 'dark') return;
      if (chart._renderer.theme === theme) return;
      chart._renderer.theme = theme;
      chart._renderer.render();
    });
  }

  // Redraw open charts when Settings changes the resolved theme. The OS media
  // listener above does not fire for a manual Light/Dark choice.
  if (typeof document !== 'undefined' && document.documentElement && typeof MutationObserver !== 'undefined') {
    const themeRoot = document.documentElement;
    let lastResolved = themeRoot.getAttribute('data-theme-resolved');
    const themeObserver = new MutationObserver(() => {
      const now = themeRoot.getAttribute('data-theme-resolved');
      if (now === lastResolved) return;
      lastResolved = now;
      repaintAutoThemes();
    });
    themeObserver.observe(themeRoot, { attributes: true, attributeFilter: ['data-theme-resolved'] });
  }
  if (typeof window !== 'undefined' && window.SuperioSettings && typeof window.SuperioSettings.subscribe === 'function') {
    window.SuperioSettings.subscribe((path) => {
      if (path === '*' || path === 'appearance.theme') repaintAutoThemes();
    });
  }

  function create(containerOrSelector, options) {
    const container =
      typeof containerOrSelector === 'string'
        ? document.querySelector(containerOrSelector)
        : containerOrSelector;

    if (!container) {
      throw new Error('SuperioCharts: container not found.');
    }

    if (instances.has(container)) {
      const existing = instances.get(container);
      if (options && options.forceNew) {
        existing.destroy();
      } else {
        return existing;
      }
    }

    const instance = new SuperioCharts(container, options);
    instances.set(container, instance);
    return instance;
  }

  function getInstance(containerOrSelector) {
    const container =
      typeof containerOrSelector === 'string'
        ? document.querySelector(containerOrSelector)
        : containerOrSelector;
    return container ? instances.get(container) || null : null;
  }

  /* ------------------------------------------------------------------ *
   * Public exports
   * ------------------------------------------------------------------ */

  return {
    create,
    getInstance,
    validateData,
    SuperioCharts,
  };
});
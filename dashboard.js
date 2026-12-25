/* ============================================================================
 * dashboard.js — SUPERIO-X-BENCHMARK Overview Dashboard
 * ----------------------------------------------------------------------------
 * Renders the Overview view from shared application state.
 *
 * CONTRACT ASSUMPTIONS (verify against your codebase, then adjust):
 *   window.SuperioX.state: {
 *     experiments: [ experiment, ... ],
 *     experimentsMeta: { loaded: boolean, error: Error|string|null },
 *     registry: [ { id, name, category }, ... ],
 *     taxonomy: { categories: { <key>: { label } } } | { <key>: string },
 *   }
 *
 *   experiment = {
 *     id, name, category,
 *     status: 'completed'|'pending'|'failed'|'running'|
 *             'simulated'|'imported'|'unavailable',
 *     source: 'live'|'imported'|'simulated',
 *     startedAt, completedAt: ISO string,
 *     durationMs: number,
 *     score: number,
 *     metrics: { <key>: { value, unit, status, label } }   // or array of those
 *   }
 *
 *   window.SuperioX.charts: { renderOverview?(state, summary)
 *                             renderCategoryBreakdown?(state)
 *                             renderMetricTrend?(state) }
 *   window.SuperioX.comparison: { open?(ids) | compare?(ids) }
 *   window.SuperioX.bus: { on(evt, fn), off(evt, fn) }
 *     Bus events observed: 'experiment:completed', 'experiment:imported',
 *                          'report:imported', 'state:changed'
 *
 *   DOM: <div id="view-overview"></div> (only region this module writes to)
 *        Charts mount into `#overview-charts` inside that region.
 *
 * NON-GOALS (explicit):
 *   - Does not modify shared state or stored experiment results.
 *   - Does not execute benchmark workloads.
 *   - Does not touch global navigation / nav indicator.
 *   - Does not fabricate scores, timings, success rates, or activity.
 * ============================================================================
 */
(function (global) {
  'use strict';

  var CONTENT_SELECTOR = '#view-overview';
  var RECENT_LIMIT = 8;

  var KNOWN_STATUSES = {
    completed: 'completed',
    failed: 'failed',
    pending: 'pending',
    running: 'running',
    simulated: 'simulated',
    imported: 'imported',
    unavailable: 'unavailable',
  };

  // ---- Dependencies & internal bookkeeping --------------------------------
  var deps = {
    state: null,
    charts: null,
    comparison: null,
    bus: null,
    contentEl: null,
    root: null,
  };

  var internal = {
    initialized: false,
    lastSignature: null,
    rafHandle: null,
    pendingReason: null,
    listeners: [],
    compareSelected: null, // Set<string>
  };
  internal.compareSelected = (typeof Set === 'function') ? new Set() : null;

  // ==========================================================================
  // Small utilities
  // ==========================================================================
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function isFiniteNumber(n) {
    return typeof n === 'number' && isFinite(n);
  }

  function fmtNumber(n) {
    if (!isFiniteNumber(n)) return '—';
    if (Math.abs(n) >= 1000) return n.toLocaleString();
    return String(n);
  }

  function fmtDuration(ms) {
    if (!isFiniteNumber(ms) || ms < 0) return '—';
    if (ms < 1000) return ms + ' ms';
    if (ms < 60000) return (ms / 1000).toFixed(2) + ' s';
    return (ms / 60000).toFixed(2) + ' min';
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    var t = new Date(iso).getTime();
    if (isNaN(t)) return '—';
    try { return new Date(t).toLocaleString(); } catch (_) { return '—'; }
  }

  function raf(cb) {
    var r = global.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    return r(cb);
  }
  function caf(h) {
    var c = global.cancelAnimationFrame || clearTimeout;
    try { c(h); } catch (_) { /* noop */ }
  }

  // ==========================================================================
  // State normalization & defensive readers
  // ==========================================================================
  function readState() {
    var s = deps.state || (global.SuperioX && global.SuperioX.state);
    if (!s) return {};
    if (typeof s.get === 'function') {
      try { return s.get() || {}; } catch (e) { return {}; }
    }
    return s;
  }

  function normalizeState(raw) {
    raw = raw || {};
    var experiments = Array.isArray(raw.experiments) ? raw.experiments : [];
    experiments = experiments.filter(function (e) { return e && typeof e === 'object'; });

    var meta = raw.experimentsMeta && typeof raw.experimentsMeta === 'object'
      ? raw.experimentsMeta
      : { loaded: true, error: null };

    return {
      experiments: experiments,
      experimentsMeta: meta,
      registry: Array.isArray(raw.registry) ? raw.registry : [],
      taxonomy: raw.taxonomy && typeof raw.taxonomy === 'object' ? raw.taxonomy : {},
    };
  }

  function normalizeStatus(raw) {
    if (typeof raw === 'string') {
      var s = raw.toLowerCase().trim();
      if (KNOWN_STATUSES[s]) return s;
      if (s === 'success' || s === 'done' || s === 'ok') return 'completed';
      if (s === 'error') return 'failed';
      if (s === 'queued' || s === 'scheduled' || s === 'waiting') return 'pending';
      if (s === 'in_progress' || s === 'executing') return 'running';
    }
    if (raw && typeof raw === 'object' && raw.status) return normalizeStatus(raw.status);
    return 'unavailable';
  }

  function effectiveStatus(e) {
    var s = normalizeStatus(e && e.status);
    var src = (e && e.source ? String(e.source) : '').toLowerCase();
    if (s === 'completed') {
      if (src === 'imported') return 'imported';
      if (src === 'simulated') return 'simulated';
    }
    return s;
  }

  function readDuration(e) {
    var keys = ['durationMs', 'duration', 'executionTimeMs', 'execution_time_ms'];
    for (var i = 0; i < keys.length; i++) {
      var v = e[keys[i]];
      if (isFiniteNumber(v) && v >= 0) return v;
    }
    return null;
  }

  function readScore(e) {
    var keys = ['score', 'overallScore', 'overall_score', 'value'];
    for (var i = 0; i < keys.length; i++) {
      var v = e[keys[i]];
      if (isFiniteNumber(v)) return v;
    }
    return null;
  }

  function readTime(e) {
    var keys = ['completedAt', 'endedAt', 'finishedAt', 'startedAt', 'createdAt'];
    for (var i = 0; i < keys.length; i++) {
      var v = e[keys[i]];
      if (!v) continue;
      var t = new Date(v).getTime();
      if (!isNaN(t)) return t;
    }
    return 0;
  }

  function readMetrics(e) {
    var m = e && e.metrics;
    if (!m) return {};
    if (Array.isArray(m)) {
      var out = {};
      for (var i = 0; i < m.length; i++) {
        var item = m[i];
        if (item && typeof item === 'object' && item.key) out[item.key] = item;
      }
      return out;
    }
    return typeof m === 'object' ? m : {};
  }

  // ==========================================================================
  // Summaries — built ONLY from actual records
  // ==========================================================================
  function summarize(state) {
    var s = {
      total: 0, completed: 0, failed: 0, pending: 0, running: 0,
      simulated: 0, imported: 0, unavailable: 0,
      measuredCompleted: 0,
      categories: {}, // key -> aggregate
      metrics: {},    // key -> aggregate
      recent: [],
      latestStart: null,
      latestComplete: null,
    };

    var experiments = state.experiments;
    var sorted = experiments.slice().sort(function (a, b) {
      return readTime(b) - readTime(a);
    });

    for (var i = 0; i < experiments.length; i++) {
      var e = experiments[i];
      var status = effectiveStatus(e);
      s.total++;
      s[status] = (s[status] || 0) + 1;

      var score = readScore(e);
      var metrics = readMetrics(e);
      var hasMeasured = false;
      for (var mk in metrics) {
        if (!Object.prototype.hasOwnProperty.call(metrics, mk)) continue;
        var mm = metrics[mk];
        if (mm && typeof mm === 'object' &&
            (mm.status === 'measured' || (mm.status == null && isFiniteNumber(mm.value)))) {
          hasMeasured = true;
          break;
        }
      }
      if (status === 'completed' && (isFiniteNumber(score) || hasMeasured)) {
        s.measuredCompleted++;
      }

      // Category bucket
      var cat = (e.category && String(e.category)) || 'uncategorized';
      if (!s.categories[cat]) {
        s.categories[cat] = {
          key: cat, label: cat, total: 0, completed: 0, failed: 0, pending: 0,
          running: 0, simulated: 0, imported: 0, unavailable: 0,
        };
      }
      s.categories[cat].total++;
      s.categories[cat][status] = (s.categories[cat][status] || 0) + 1;

      // Metric buckets
      for (var key in metrics) {
        if (!Object.prototype.hasOwnProperty.call(metrics, key)) continue;
        var mval = metrics[key];
        if (!mval || typeof mval !== 'object') continue;
        if (!s.metrics[key]) {
          s.metrics[key] = {
            key: key, name: mval.label || key, unit: mval.unit || '',
            samples: [], pending: 0, failed: 0, unavailable: 0,
          };
        }
        var agg = s.metrics[key];
        if (!agg.unit && mval.unit) agg.unit = mval.unit;
        var mstatus = mval.status || (isFiniteNumber(mval.value) ? 'measured' : 'unavailable');
        if (mstatus === 'measured' && isFiniteNumber(mval.value)) {
          agg.samples.push(mval.value);
        } else if (mstatus === 'pending') agg.pending++;
        else if (mstatus === 'failed') agg.failed++;
        else agg.unavailable++;
      }

      // Track latest times from actual data
      var startT = e.startedAt ? new Date(e.startedAt).getTime() : NaN;
      var completeT = e.completedAt ? new Date(e.completedAt).getTime() : NaN;
      if (!isNaN(startT) && (s.latestStart == null || startT > s.latestStart)) s.latestStart = startT;
      if (!isNaN(completeT) && (s.latestComplete == null || completeT > s.latestComplete)) s.latestComplete = completeT;
    }

    s.recent = sorted.slice(0, RECENT_LIMIT);

    // Apply taxonomy labels to category aggregates (labels only; never invent categories)
    var tax = state.taxonomy;
    var taxCats = (tax && tax.categories) ? tax.categories : tax;
    if (taxCats && typeof taxCats === 'object') {
      for (var ck in s.categories) {
        if (!Object.prototype.hasOwnProperty.call(s.categories, ck)) continue;
        var meta = taxCats[ck];
        if (typeof meta === 'string') s.categories[ck].label = meta;
        else if (meta && typeof meta === 'object' && meta.label) s.categories[ck].label = meta.label;
      }
    }

    return s;
  }

  function sumMetricStatus(s, key) {
    var n = 0;
    for (var k in s.metrics) {
      if (Object.prototype.hasOwnProperty.call(s.metrics, k)) n += s.metrics[k][key] || 0;
    }
    return n;
  }

  // ==========================================================================
  // Alerts & Suggestions — derived strictly from observed state
  // ==========================================================================
  function buildAlerts(s) {
    var alerts = [];
    if (s.failed > 0) {
      alerts.push({
        severity: 'error',
        message: s.failed + ' experiment' + (s.failed === 1 ? '' : 's') +
                 ' failed. Review the Runs view for logs.',
      });
    }
    var mFailed = sumMetricStatus(s, 'failed');
    if (mFailed > 0) {
      alerts.push({
        severity: 'warning',
        message: mFailed + ' metric' + (mFailed === 1 ? '' : 's') +
                 ' failed to measure. Check pipeline configuration.',
      });
    }
    if (s.running > 0) {
      alerts.push({
        severity: 'info',
        message: s.running + ' experiment' + (s.running === 1 ? ' is' : 's are') +
                 ' currently running. Results will appear when complete.',
      });
    }
    return alerts;
  }

  function buildSuggestions(s) {
    var out = [];
    if (s.total === 0) {
      out.push('No experiments have been run yet. Register an experiment and start a run to populate the overview.');
    }
    if (s.failed > 0) {
      out.push('Re-run failed experiments with debug logging to diagnose failures.');
    }
    if (s.total > 0 && s.metrics && Object.keys(s.metrics).length === 0) {
      out.push('Some experiments completed without metric data. Ensure the pipeline emits metrics.');
    }
    if (s.simulated > 0 && s.measuredCompleted === 0) {
      out.push('Only simulated results are present. Run live experiments to obtain measured scores.');
    }
    if (s.imported > 0 && s.total === s.imported) {
      out.push('All experiments are imported. Imported results are historical and not part of live measurement.');
    }
    if (s.pending > 0) {
      out.push(s.pending + ' experiment' + (s.pending === 1 ? '' : 's') +
               ' still pending. Refresh after completion.');
    }
    return out;
  }

  // ==========================================================================
  // Rendering
  // ==========================================================================
  function renderLoadingState() {
    return '' +
      '<div class="superio-overview superio-overview-loading">' +
        '<header class="superio-overview-header"><h2>Benchmark Overview</h2></header>' +
        '<p class="superio-muted">Loading benchmark records…</p>' +
      '</div>';
  }

  function renderErrorState(err) {
    var msg = err && err.message ? err.message : String(err || 'Unknown error');
    return '' +
      '<div class="superio-overview superio-overview-error">' +
        '<header class="superio-overview-header">' +
          '<h2>Benchmark Overview</h2>' +
          '<button type="button" class="btn btn-sm" data-action="refresh">Retry</button>' +
        '</header>' +
        '<div class="superio-error">' +
          '<p><strong>Unable to load benchmark records.</strong></p>' +
          '<p>' + esc(msg) + '</p>' +
          '<p>The dashboard will refresh when shared state updates.</p>' +
        '</div>' +
      '</div>';
  }

  function renderEmptyState(state) {
    var regCount = state.registry.length;
    var regNote = regCount > 0
      ? 'The registry contains ' + regCount + ' experiment' + (regCount === 1 ? '' : 's') +
        ' but no runs have been recorded.'
      : 'No experiments have been registered yet.';
    return '' +
      '<div class="superio-overview superio-overview-empty">' +
        '<header class="superio-overview-header">' +
          '<h2>Benchmark Overview</h2>' +
          '<button type="button" class="btn btn-sm" data-action="refresh">Refresh</button>' +
        '</header>' +
        '<div class="superio-empty">' +
          '<p><strong>No benchmark runs to display.</strong></p>' +
          '<p>' + esc(regNote) + '</p>' +
          '<p>Start an experiment or import a historical report to populate the dashboard.</p>' +
        '</div>' +
      '</div>';
  }

  function renderSummaryCards(s) {
    var cards = [
      ['Total', s.total, 'total'],
      ['Completed', s.completed, 'completed'],
      ['Failed', s.failed, 'failed'],
      ['Pending', s.pending, 'pending'],
      ['Running', s.running, 'running'],
      ['Simulated', s.simulated, 'simulated'],
      ['Imported', s.imported, 'imported'],
      ['Unavailable', s.unavailable, 'unavailable'],
    ];
    return '<section class="superio-summary-cards">' +
      cards.map(function (c) {
        return '<div class="superio-card superio-card-' + esc(c[2]) + '" data-status="' + esc(c[2]) + '">' +
          '<div class="superio-card-value">' + c[1] + '</div>' +
          '<div class="superio-card-label">' + esc(c[0]) + '</div>' +
        '</div>';
      }).join('') + '</section>';
  }

  function renderRecentRuns(s) {
    if (!s.recent.length) {
      return '<section class="superio-recent">' +
        '<h3>Recent Runs</h3>' +
        '<p class="superio-empty-inline">No runs recorded yet.</p>' +
      '</section>';
    }
    var rows = s.recent.map(function (e) {
      var status = effectiveStatus(e);
      var started = e.startedAt || e.completedAt;
      var dur = readDuration(e);
      var score = readScore(e);
      return '<tr>' +
        '<td><input type="checkbox" data-action="compare-select" data-experiment-id="' + esc(e.id) + '"></td>' +
        '<td>' + esc(e.name || e.id || 'unnamed') + '</td>' +
        '<td><span class="superio-badge superio-badge-' + esc(status) + '">' + esc(status) + '</span></td>' +
        '<td>' + esc(e.category || '—') + '</td>' +
        '<td>' + esc(fmtDate(started)) + '</td>' +
        '<td>' + esc(fmtDuration(dur)) + '</td>' +
        '<td>' + esc(fmtNumber(score)) + '</td>' +
      '</tr>';
    }).join('');

    return '<section class="superio-recent">' +
      '<div class="superio-section-head">' +
        '<h3>Recent Runs</h3>' +
        '<button type="button" class="btn btn-sm" data-action="compare-selected" disabled>Compare selected</button>' +
      '</div>' +
      '<div class="superio-table-wrap" role="region" tabindex="0" aria-label="Recent runs table">' +
        '<table class="superio-table">' +
        '<thead><tr>' +
          '<th></th><th>Experiment</th><th>Status</th><th>Category</th>' +
          '<th>Started</th><th>Duration</th><th>Score</th>' +
        '</tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '</table>' +
      '</div>' +
    '</section>';
  }

  function renderCategorySummaries(s) {
    var keys = Object.keys(s.categories);
    if (!keys.length) {
      return '<section class="superio-categories">' +
        '<h3>Categories</h3>' +
        '<p class="superio-empty-inline">No categories recorded yet.</p>' +
      '</section>';
    }
    var rows = keys.map(function (k) {
      var c = s.categories[k];
      return '<tr>' +
        '<td>' + esc(c.label) + '</td>' +
        '<td>' + c.total + '</td>' +
        '<td>' + c.completed + '</td>' +
        '<td>' + c.failed + '</td>' +
        '<td>' + c.pending + '</td>' +
        '<td>' + c.simulated + '</td>' +
        '<td>' + c.imported + '</td>' +
        '<td>' + c.unavailable + '</td>' +
      '</tr>';
    }).join('');
    return '<section class="superio-categories">' +
      '<h3>Categories</h3>' +
      '<div class="superio-table-wrap" role="region" tabindex="0" aria-label="Categories table">' +
        '<table class="superio-table">' +
        '<thead><tr>' +
          '<th>Category</th><th>Total</th><th>Completed</th><th>Failed</th>' +
          '<th>Pending</th><th>Simulated</th><th>Imported</th><th>Unavailable</th>' +
        '</tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '</table>' +
      '</div>' +
    '</section>';
  }

  function renderMetricSummaries(s) {
    var keys = Object.keys(s.metrics);
    if (!keys.length) {
      return '<section class="superio-metrics">' +
        '<h3>Metrics</h3>' +
        '<p class="superio-empty-inline">No metrics recorded yet.</p>' +
      '</section>';
    }
    var rows = keys.map(function (k) {
      var m = s.metrics[k];
      var n = m.samples.length;
      var min = '—', max = '—', avg = '—';
      if (n > 0) {
        var sum = 0, mn = Infinity, mx = -Infinity;
        for (var i = 0; i < n; i++) {
          var v = m.samples[i];
          sum += v;
          if (v < mn) mn = v;
          if (v > mx) mx = v;
        }
        min = fmtNumber(mn);
        max = fmtNumber(mx);
        avg = fmtNumber(sum / n);
      }
      var nonMeasured = m.pending + m.failed + m.unavailable;
      return '<tr>' +
        '<td>' + esc(m.name) + (m.unit ? ' <span class="unit">(' + esc(m.unit) + ')</span>' : '') + '</td>' +
        '<td>' + n + '</td>' +
        '<td>' + esc(min) + '</td>' +
        '<td>' + esc(max) + '</td>' +
        '<td>' + esc(avg) + '</td>' +
        '<td>' + nonMeasured + '</td>' +
      '</tr>';
    }).join('');
    return '<section class="superio-metrics">' +
      '<h3>Metrics <span class="superio-muted">(measured samples only)</span></h3>' +
      '<div class="superio-table-wrap" role="region" tabindex="0" aria-label="Metrics table">' +
        '<table class="superio-table">' +
        '<thead><tr>' +
          '<th>Metric</th><th>Measured</th><th>Min</th><th>Max</th><th>Avg</th><th>Non-measured</th>' +
        '</tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '</table>' +
      '</div>' +
    '</section>';
  }

  function renderAlerts(s) {
    var alerts = buildAlerts(s);
    if (!alerts.length) return '';
    return '<section class="superio-alerts">' + alerts.map(function (a) {
      return '<div class="superio-alert superio-alert-' + esc(a.severity) + '">' + esc(a.message) + '</div>';
    }).join('') + '</section>';
  }

  function renderSuggestions(s) {
    var sugg = buildSuggestions(s);
    if (!sugg.length) return '';
    return '<section class="superio-suggestions">' +
      '<h3>Suggestions</h3>' +
      '<ul>' + sugg.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
    '</section>';
  }

  function renderContent(state, summary) {
    return '<div class="superio-overview">' +
      '<header class="superio-overview-header">' +
        '<h2>Benchmark Overview</h2>' +
        '<div class="superio-overview-meta">' +
          '<span>' + summary.total + ' experiment' + (summary.total === 1 ? '' : 's') + ' recorded</span>' +
          '<button type="button" class="btn btn-sm" data-action="refresh">Refresh</button>' +
        '</div>' +
      '</header>' +
      renderAlerts(summary) +
      renderSummaryCards(summary) +
      renderRecentRuns(summary) +
      renderCategorySummaries(summary) +
      renderMetricSummaries(summary) +
      renderSuggestions(summary) +
      '<div id="overview-charts" class="superio-overview-charts"></div>' +
    '</div>';
  }

  // ==========================================================================
  // Chart delegation
  // ==========================================================================
  function renderCharts(state, summary) {
    var charts = deps.charts || (global.SuperioX && global.SuperioX.charts);
    if (!charts) return;
    try {
      if (typeof charts.renderOverview === 'function') {
        charts.renderOverview(state, summary);
        return;
      }
      if (typeof charts.renderCategoryBreakdown === 'function') {
        charts.renderCategoryBreakdown(state, summary);
      }
      if (typeof charts.renderMetricTrend === 'function') {
        charts.renderMetricTrend(state, summary);
      }
    } catch (err) {
      // Never let a chart failure break the dashboard render.
      if (global.console && console.warn) {
        console.warn('[dashboard] chart delegation failed:', err);
      }
    }
  }

  // ==========================================================================
  // Comparison delegation
  // ==========================================================================
  function delegateCompare(ids) {
    if (!ids || !ids.length) return;
    var cmp = deps.comparison || (global.SuperioX && global.SuperioX.comparison);
    if (cmp) {
      try {
        if (typeof cmp.open === 'function') { cmp.open(ids); return; }
        if (typeof cmp.compare === 'function') { cmp.compare(ids); return; }
      } catch (err) {
        if (global.console && console.warn) {
          console.warn('[dashboard] comparison delegation failed:', err);
        }
        return;
      }
    }
    // No comparison module — surface selection for debugging without faking anything.
    if (global.console && console.info) {
      console.info('[dashboard] comparison module unavailable; selection:', ids);
    }
  }

  // ==========================================================================
  // Selection & button-state synchronization
  // ==========================================================================
  function pruneSelection(state) {
    if (!internal.compareSelected) return;
    var valid = {};
    for (var i = 0; i < state.experiments.length; i++) {
      var id = state.experiments[i] && state.experiments[i].id;
      if (id) valid[id] = true;
    }
    var drop = [];
    internal.compareSelected.forEach(function (id) { if (!valid[id]) drop.push(id); });
    for (var j = 0; j < drop.length; j++) internal.compareSelected.delete(drop[j]);
  }

  function applySelectionToDOM() {
    var content = deps.contentEl;
    if (!content) return;
    var boxes = content.querySelectorAll('input[data-action="compare-select"]');
    for (var i = 0; i < boxes.length; i++) {
      var cb = boxes[i];
      var id = cb.getAttribute('data-experiment-id');
      cb.checked = !!(internal.compareSelected && internal.compareSelected.has(id));
    }
    updateCompareButtonState();
  }

  function updateCompareButtonState() {
    if (!deps.contentEl) return;
    var btn = deps.contentEl.querySelector('button[data-action="compare-selected"]');
    if (!btn) return;
    btn.disabled = !internal.compareSelected || internal.compareSelected.size < 2;
  }

  // ==========================================================================
  // Event handlers (bound once to the stable content element)
  // ==========================================================================
  function onContentClick(ev) {
    var target = ev.target;
    if (!target || !target.closest) return;
    var btn = target.closest('button[data-action]');
    if (!btn) return;
    if (deps.contentEl && !deps.contentEl.contains(btn)) return;

    var action = btn.getAttribute('data-action');
    if (action === 'refresh') {
      internal.lastSignature = null; // manual refresh always repaints
      scheduleRefresh('manual');
    } else if (action === 'compare-selected') {
      if (!internal.compareSelected || internal.compareSelected.size < 2) return;
      var ids = [];
      internal.compareSelected.forEach(function (id) { ids.push(id); });
      delegateCompare(ids);
    }
  }

  function onContentChange(ev) {
    var t = ev.target;
    if (!t || !t.matches) return;
    if (!t.matches('input[data-action="compare-select"]')) return;
    var id = t.getAttribute('data-experiment-id');
    if (!id || !internal.compareSelected) return;
    if (t.checked) internal.compareSelected.add(id);
    else internal.compareSelected.delete(id);
    updateCompareButtonState();
  }

  // ==========================================================================
  // Render orchestration (signature dedup + rAF batching)
  // ==========================================================================
  function computeSignature(state) {
    var exps = state.experiments || [];
    var ids = exps.map(function (e) {
      // Include measured values: a run that gains a score/duration/metrics
      // without changing status is still new real data and must re-render.
      var metricKeys = e.metrics ? Object.keys(e.metrics).length : 0;
      return String(e.id || '') + ':' + String(e.status || '') + ':' +
        String(e.score == null ? '' : e.score) + ':' +
        String(e.durationMs == null ? '' : e.durationMs) + ':' +
        String(e.completedAt || '') + ':' + metricKeys;
    });
    var meta = state.experimentsMeta || {};
    return JSON.stringify({
      ids: ids,
      loaded: !!meta.loaded,
      error: meta.error ? String(meta.error.message || meta.error) : null,
      registryCount: (state.registry || []).length,
      taxonomyKeys: state.taxonomy ? Object.keys(state.taxonomy) : [],
    });
  }

  function resolveContentEl() {
    if (deps.contentEl && deps.contentEl.nodeType === 1) return deps.contentEl;
    var scope = (deps.root && deps.root.querySelector) ? deps.root : global.document;
    if (!scope || typeof scope.querySelector !== 'function') return null;
    deps.contentEl = scope.querySelector(CONTENT_SELECTOR);
    return deps.contentEl;
  }

  function render() {
    var content = resolveContentEl();
    if (!content) {
      if (global.console && console.warn) {
        console.warn('[dashboard] content region not found:', CONTENT_SELECTOR);
      }
      return;
    }

    var state = normalizeState(readState());
    var sig = computeSignature(state);

    // Deduplicate identical renders (requirement 9).
    if (sig === internal.lastSignature) return;
    internal.lastSignature = sig;

    try {
      if (state.experimentsMeta.error) {
        content.innerHTML = renderErrorState(state.experimentsMeta.error);
        return;
      }
      if (!state.experimentsMeta.loaded) {
        content.innerHTML = renderLoadingState();
        return;
      }
      if (state.experiments.length === 0) {
        content.innerHTML = renderEmptyState(state);
        return;
      }

      var summary = summarize(state);
      content.innerHTML = renderContent(state, summary);

      pruneSelection(state);
      applySelectionToDOM();
      renderCharts(state, summary);
    } catch (err) {
      if (global.console && console.error) {
        console.error('[dashboard] render failed:', err);
      }
      content.innerHTML = renderErrorState(err);
    }
  }

  function scheduleRefresh(reason) {
    internal.pendingReason = reason || internal.pendingReason || 'manual';
    if (internal.rafHandle) return;
    internal.rafHandle = raf(function () {
      internal.rafHandle = null;
      try { render(); }
      catch (err) {
        if (global.console && console.error) {
          console.error('[dashboard] scheduled render failed:', err);
        }
      }
    });
  }

  // ==========================================================================
  // Bus integration (refresh on experiment completion / report import)
  // ==========================================================================
  function bindBus() {
    var bus = deps.bus || (global.SuperioX && global.SuperioX.bus);
    if (!bus || typeof bus.on !== 'function') return;
    var events = ['experiment:completed', 'experiment:imported', 'report:imported', 'state:changed'];
    for (var i = 0; i < events.length; i++) {
      (function (evt) {
        var handler = function () { scheduleRefresh(evt); };
        try {
          bus.on(evt, handler);
          internal.listeners.push({ bus: bus, evt: evt, handler: handler });
        } catch (_) { /* ignore */ }
      })(events[i]);
    }
  }

  function unbindBus() {
    for (var i = 0; i < internal.listeners.length; i++) {
      var l = internal.listeners[i];
      if (!l.bus) continue;
      try { l.bus.off(l.evt, l.handler); } catch (_) { /* ignore */ }
    }
  }

  // ==========================================================================
  // Public API
  // ==========================================================================
  function applyOptions(opts) {
    if (!opts || typeof opts !== 'object') return;
    if (opts.state) deps.state = opts.state;
    if (opts.charts) deps.charts = opts.charts;
    if (opts.comparison) deps.comparison = opts.comparison;
    if (opts.bus) deps.bus = opts.bus;
    if (opts.contentEl && opts.contentEl.nodeType === 1) deps.contentEl = opts.contentEl;
    if (opts.root) deps.root = opts.root;
  }

  function init(opts) {
    applyOptions(opts);
    if (internal.initialized) {
      // Idempotent re-init: keep listeners, just refresh deps.
      scheduleRefresh('reinit');
      return publicAPI;
    }

    var content = resolveContentEl();
    if (content) {
      content.addEventListener('click', onContentClick);
      content.addEventListener('change', onContentChange);
      internal.listeners.push({ target: content, type: 'click', handler: onContentClick });
      internal.listeners.push({ target: content, type: 'change', handler: onContentChange });
    }

    bindBus();
    internal.initialized = true;
    scheduleRefresh('init');
    return publicAPI;
  }

  function refresh(reason) {
    // Force a fresh signature so identical state can still trigger an explicit repaint
    // when the caller intends a manual refresh (e.g., after pipeline reset).
    if (reason === 'force') internal.lastSignature = null;
    scheduleRefresh(reason || 'manual');
  }

  function destroy() {
    for (var i = 0; i < internal.listeners.length; i++) {
      var l = internal.listeners[i];
      if (l.target && l.target.removeEventListener) {
        try { l.target.removeEventListener(l.type, l.handler); } catch (_) { /* ignore */ }
      }
    }
    internal.listeners.length = 0;
    unbindBus();

    if (internal.rafHandle) {
      caf(internal.rafHandle);
      internal.rafHandle = null;
    }
    internal.initialized = false;
    internal.lastSignature = null;
    internal.pendingReason = null;
    if (internal.compareSelected) internal.compareSelected.clear();
    if (deps.contentEl) deps.contentEl.innerHTML = '';
  }

  var publicAPI = {
    init: init,
    refresh: refresh,
    destroy: destroy,
    // Force a full repaint (bypasses signature dedup).
    render: function () { internal.lastSignature = null; scheduleRefresh('forced'); },
    // Read-only access for tests / integrations; does not expose internal copies of data.
    getDependencies: function () {
      return {
        hasState: !!(deps.state || (global.SuperioX && global.SuperioX.state)),
        hasCharts: !!(deps.charts || (global.SuperioX && global.SuperioX.charts)),
        hasComparison: !!(deps.comparison || (global.SuperioX && global.SuperioX.comparison)),
        hasBus: !!(deps.bus || (global.SuperioX && global.SuperioX.bus)),
        contentEl: deps.contentEl || null,
      };
    },
  };

  // Attach to SuperioX namespace (do not overwrite existing).
  if (!global.SuperioX) global.SuperioX = {};
  global.SuperioX.dashboard = publicAPI;

  // Optional CommonJS export for tests / bundlers.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = publicAPI;
  }
})(typeof window !== 'undefined' ? window : this);
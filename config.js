/**
 * SUPERIO‑X‑BENCHMARK – Frontend configuration
 *
 * This file centralises safe, stable settings for the browser UI.
 * It does NOT contain API keys, secrets, or server‑only values.
 * Execution‑level parameters are kept in a separate `benchmarkExecution` block
 * so that presentation preferences never bleed into benchmark logic.
 *
 * Export strategy: UMD‑style so the file works with
 *   • a plain <script> tag (global `SUPERIO_X_CONFIG`)
 *   • AMD loaders (define)
 *   • CommonJS bundlers (module.exports)
 * If the project uses native ES modules, replace the wrapper with `export default { … }`.
 */
(function(root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SUPERIO_X_CONFIG = factory();
  }
}(typeof self !== 'undefined' ? self : this, function() {
  'use strict';
  
  // ---------------------------------------------------------------------------
  // 1. Application metadata
  // ---------------------------------------------------------------------------
  const appMeta = Object.freeze({
    name: 'SUPERIO‑X‑BENCHMARK',
    shortName: 'SUPERIO‑X',
    version: '0.1.0', // keep in sync with package.json and settings-store.js
    description: 'Frontend for the SUPERIO‑X benchmark suite.',
    // Do NOT put API endpoints or secrets here – this is public metadata only.
  });
  
  // ---------------------------------------------------------------------------
  // 2. Primary navigation (exactly the four required identifiers)
  // ---------------------------------------------------------------------------
  const navigationSections = Object.freeze([
    'overview',
    'experiments',
    'news',
    'account',
  ]);
  
  // Default section is Overview unless the product spec says otherwise.
  const defaultSection = 'overview';
  
  // ---------------------------------------------------------------------------
  // 3. Supported experiment identifiers
  //    (Keep this list in sync with any JSON experiment registry;
  //     do not duplicate experiment metadata here.)
  // ---------------------------------------------------------------------------
  const supportedExperimentIds = Object.freeze([
    'default', // the standard benchmark run
    // add other identifiers only when the backend actually supports them
  ]);
  
  // ---------------------------------------------------------------------------
  // 4. Chart / visualisation preferences (presentation only)
  // ---------------------------------------------------------------------------
  const chartPrefs = Object.freeze({
    defaultChartType: 'line', // 'line' | 'bar' | 'scatter'
    maxDataPoints: 200, // truncate very large series in the UI
    showLegend: true,
    showGridLines: true,
    colorPalette: Object.freeze([
      '#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd',
      '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf',
    ]),
    animationDurationMs: 300,
  });
  
  // ---------------------------------------------------------------------------
  // 5. Display limits (UI‑only)
  // ---------------------------------------------------------------------------
  const displayLimits = Object.freeze({
    maxHistoryItems: 50,
    maxExperimentsListed: 100,
    maxComparisonRuns: 4,
    maxTextLength: 500, // for names, descriptions, etc.
  });
  
  // ---------------------------------------------------------------------------
  // 6. Validation rules (client‑side sanity checks)
  // ---------------------------------------------------------------------------
  const validation = Object.freeze({
    experimentName: Object.freeze({
      minLength: 1,
      maxLength: 80,
      pattern: /^[a-zA-Z0-9 _-]+$/,
    }),
    runNote: Object.freeze({
      maxLength: 500,
    }),
    // Generic fallback if a specific rule is missing.
    defaultMaxLength: 255,
  });
  
  // ---------------------------------------------------------------------------
  // 7. Benchmark execution parameters (kept separate from presentation)
  //    These are *frontend‑safe defaults* – the real execution happens
  //    on the backend.
  // ---------------------------------------------------------------------------
  const benchmarkExecution = Object.freeze({
    // UI‑side timeout for polling / waiting for results
    resultPollingTimeoutMs: 30_000,
    // How often the UI refreshes a running experiment
    pollingIntervalMs: 2_000,
    // Maximum number of concurrent runs the UI will let the user start
    maxConcurrentRuns: 2,
    // Whether the UI should warn before leaving a running experiment
    warnOnLeaveWhileRunning: true,
  });
  
  // ---------------------------------------------------------------------------
  // 8. Safe defaults for missing optional settings
  //    (If a module receives an incomplete config object, merge these first.)
  // ---------------------------------------------------------------------------
  const safeDefaults = Object.freeze({
    section: defaultSection,
    chartType: chartPrefs.defaultChartType,
    maxDataPoints: chartPrefs.maxDataPoints,
    // add other frequently overridden values here
  });
  
  // ---------------------------------------------------------------------------
  // 9. Lightweight runtime validation of the configuration itself
  // ---------------------------------------------------------------------------
  function validateConfig(cfg) {
    const errors = [];
    
    // Navigation must contain the four required identifiers exactly once.
    const requiredNav = ['overview', 'experiments', 'news', 'account'];
    const missingNav = requiredNav.filter((s) => !cfg.navigationSections.includes(s));
    if (missingNav.length) {
      errors.push(`Missing navigation identifiers: ${missingNav.join(', ')}`);
    }
    
    // Default section must be one of the navigation identifiers.
    if (!cfg.navigationSections.includes(cfg.defaultSection)) {
      errors.push(`defaultSection "${cfg.defaultSection}" is not in navigationSections.`);
    }
    
    // Supported experiment IDs must be a non‑empty array of strings.
    if (!Array.isArray(cfg.supportedExperimentIds) || cfg.supportedExperimentIds.length === 0) {
      errors.push('supportedExperimentIds must be a non‑empty array.');
    }
    
    // Display limits must be positive integers.
    ['maxHistoryItems', 'maxExperimentsListed', 'maxComparisonRuns'].forEach((key) => {
      const val = cfg.displayLimits[key];
      if (!Number.isInteger(val) || val <= 0) {
        errors.push(`displayLimits.${key} must be a positive integer.`);
      }
    });
    
    // Validation rules must have sensible min/max.
    if (cfg.validation.experimentName.minLength < 1) {
      errors.push('experimentName.minLength must be >= 1.');
    }
    if (cfg.validation.experimentName.minLength > cfg.validation.experimentName.maxLength) {
      errors.push('experimentName.minLength cannot exceed maxLength.');
    }
    
    return errors;
  }
  
  // ---------------------------------------------------------------------------
  // 10. Assemble and freeze the exported configuration
  // ---------------------------------------------------------------------------
  const config = Object.freeze({
    appMeta,
    navigationSections,
    defaultSection,
    supportedExperimentIds,
    chartPrefs,
    displayLimits,
    validation,
    benchmarkExecution,
    safeDefaults,
    validateConfig, // expose the validator for modules that need it
  });
  
  // Optional: run a self‑check in development (remove or gate in production).
  if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV !== 'production') {
    const issues = validateConfig(config);
    if (issues.length) {
      console.warn('[SUPERIO‑X config] Validation issues:', issues);
    }
  }
  
  return config;
}));
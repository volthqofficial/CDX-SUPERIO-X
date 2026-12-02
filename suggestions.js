/**
 * suggestions.js — SUPERIO-X-BENCHMARK
 * Benchmark-analysis & next-step suggestions
 * =============================================================
 *
 * PURPOSE
 * -------
 * Produce deterministic, evidence-linked suggestions that help users:
 *   - find next experiments worth running,
 *   - spot missing test / category coverage,
 *   - catch repeated failures and possible regressions,
 *   - identify incompatible comparisons,
 *   - fix metadata and data-quality issues.
 *
 * DESIGN CONSTRAINTS
 * ------------------
 * - Read-only: never mutates `input`, benchmark records, or existing modules.
 * - Deterministic: same `input` (+ optional `now`) always yields the same output.
 *   Caller-supplied comparison functions MUST be pure.
 * - No fabrication: suggestions are only produced from observable conditions
 *   in the supplied data (plus documented heuristics/thresholds).
 * - Every suggestion distinguishes:
 *     `observation`  — a fact directly derivable from records
 *     `hypothesis`   — an inference that needs confirmation
 *     `recommendation` — actionable guidance (may have no strong evidence claim)
 * - No statistical-significance claims: only "spread", "transition",
 *   "mismatch", "missing" language. Callers interpret.
 * - No costly / destructive operations are ever launched from this module.
 *   The Dynamic Island only renders buttons that call `onSelect` and, if the
 *   suggestion has `navigateTo`, delegate to the shared navigation API.
 *
 * INPUT CONTRACT (see JSDoc on `buildSuggestions`)
 * -------------------------------------------------
 * Required: `{ experiments, categories, results }` (arrays; may be empty).
 * Optional: `comparisons`, `validations`, `now`, `thresholds`.
 *
 * OUTPUT CONTRACT
 * ---------------
 * `{ generatedAt, suggestions[], totalAvailable, truncated,
 *    observedCount, hypothesisCount, recommendationCount }`
 *
 * INTEGRATION
 * -----------
 * - Call `buildSuggestions(input, opts)` from the dashboard or experiment view.
 * - For Dynamic Island rendering use `createSuggestionsController({ nav,
 *   root, getInput })`; it renders a self-contained list inside `root` and
 *   delegates navigation to the SHARED `nav` object (no new nav component).
 * - Refresh after any import/edit by calling `controller.refresh()`, wiring
 *   the store's change event via the `subscribe` option, or by passing
 *   `refreshIntervalMs`.
 *
 * =============================================================
 */

/* ------------------------------------------------------------------ */
/* Public constants                                                   */
/* ------------------------------------------------------------------ */

export const SUGGESTION_KINDS = Object.freeze({
  SETUP:           'setup',
  COVERAGE:        'coverage',
  FAILURE:         'failure',
  CHANGE:          'change',
  INCOMPATIBILITY: 'incompatibility',
  METADATA:        'metadata',
  DATA_QUALITY:    'data-quality'
});

export const CONFIDENCE = Object.freeze({
  OBSERVATION:    'observation',
  HYPOTHESIS:     'hypothesis',
  RECOMMENDATION: 'recommendation'
});

export const SUGGESTION_RULES = Object.freeze([
  'empty-dataset',
  'orphan-results',
  'categories-without-experiments',
  'experiments-without-results',
  'test-coverage',
  'repeated-failures',
  'recent-regressions',
  'comparison-regressions',
  'incompatible-configs',
  'missing-metadata',
  'duplicate-results',
  'validation-failures',
  'metric-variance',
  'stale-results',
  'missing-baseline'
]);

const DEFAULTS = Object.freeze({
  // A test is "repeatedly failing" if it fails across N distinct experiments.
  repeatedFailureCount: 3,
  // A result older than this (ms) is considered stale.
  staleMs: 7 * 24 * 60 * 60 * 1000,
  // Variance heuristic: relative spread across repeated runs.
  varianceRelPct: 5,
  // Suggestion budget.
  maxSuggestions: 25,
  maxPerRule: 5,
  // Internal safety cap for user-supplied comparison pairing.
  maxPairs: 200
});

/* ------------------------------------------------------------------ */
/* Public API                                                         */
/* ------------------------------------------------------------------ */

/**
 * Build the suggestion list.
 *
 * @param {Object} input
 * @param {Array<Experiment>} [input.experiments=[]]
 * @param {Array<Category>}   [input.categories=[]]
 * @param {Array<Result>}     [input.results=[]]
 * @param {Array<Comparison>} [input.comparisons=[]]  optional; `compare(a,b)`
 *                                                    MUST be pure and return
 *                                                    `{isRegression?:boolean, note?:string}`.
 * @param {Array<Validation>} [input.validations=[]]  pre-computed validation hits.
 * @param {string|number}     [input.now]             override clock (ISO string or ms).
 * @param {Object}            [input.thresholds]      overrides for DEFAULTS above.
 * @param {Object}            [options]               extra overrides (e.g. tests).
 *
 * @returns {{
 *   generatedAt: string,
 *   suggestions: Suggestion[],
 *   totalAvailable: number,
 *   truncated: boolean,
 *   observedCount: number,
 *   hypothesisCount: number,
 *   recommendationCount: number
 * }}
 */
export function buildSuggestions(input = {}, options = {}) {
  const ctx = prepareContext(input, options);

  const collected = [];
  for (const rule of RULES) {
    let produced = [];
    try {
      produced = rule.run(ctx) || [];
    } catch (_err) {
      // A rule must never break the dashboard.
      produced = [];
    }
    for (const raw of produced) {
      collected.push(normalizeSuggestion({ ...raw, ruleId: rule.id }));
    }
  }

  const deduped      = dedupe(collected);
  const perRuleCap   = capPerRule(deduped, ctx.options.maxPerRule);
  const sorted       = sortSuggestions(perRuleCap);
  const capped       = sorted.slice(0, ctx.options.maxSuggestions);

  return {
    generatedAt: isoOrNow(ctx.now),
    suggestions: capped,
    totalAvailable: sorted.length,
    truncated: sorted.length > capped.length,
    observedCount:       countBy(capped, CONFIDENCE.OBSERVATION),
    hypothesisCount:     countBy(capped, CONFIDENCE.HYPOTHESIS),
    recommendationCount: countBy(capped, CONFIDENCE.RECOMMENDATION)
  };
}

/**
 * Attach a suggestions view to an existing dashboard / experiment view.
 *
 * The controller:
 *   - renders into `root` (a container element inside the host view);
 *   - uses the SHARED `nav` object for navigation (no new nav UI);
 *   - refreshes on demand or via `subscribe` / `refreshIntervalMs`;
 *   - is safe to call in non-DOM environments (render is skipped).
 *
 * @param {Object} cfg
 * @param {Object}   [cfg.nav]   shared navigation API — one of:
 *                               `nav.go({section,id,...})` or
 *                               `nav.navigate({section,id,...})`.
 * @param {Element}  [cfg.root]  container inside the host view.
 * @param {Function} cfg.getInput  returns a fresh input object (called on refresh).
 * @param {Function} [cfg.render] custom renderer: `(root, result, {onSelect})`.
 * @param {Function} [cfg.subscribe] `fn(refresh) => unsubscribe` — wire store events here.
 * @param {number}   [cfg.refreshIntervalMs] optional polling fallback.
 */
export function createSuggestionsController(cfg = {}) {
  const {
    nav,
    root,
    getInput,
    render = defaultRender,
    subscribe,
    refreshIntervalMs
  } = cfg;

  if (typeof getInput !== 'function') {
    throw new TypeError('createSuggestionsController: getInput must be a function');
  }

  let destroyed = false;
  let timer = null;
  let unsubscribe = null;
  let lastResult = null;

  const onSelect = (suggestion) => {
    if (!suggestion || !suggestion.navigateTo) return;
    try {
      if (nav && typeof nav.go === 'function') {
        nav.go(suggestion.navigateTo);
      } else if (nav && typeof nav.navigate === 'function') {
        nav.navigate(suggestion.navigateTo);
      }
    } catch (_e) {
      // Never break the host view.
    }
  };

  function refresh() {
    if (destroyed) return lastResult;
    let input;
    try {
      input = getInput() || {};
    } catch (_e) {
      input = {};
    }
    const result = buildSuggestions(input);
    lastResult = result;
    try {
      render(root, result, { onSelect });
    } catch (_e) {
      // Rendering is best-effort.
    }
    return result;
  }

  function start() {
    refresh();
    if (typeof subscribe === 'function') {
      try {
        unsubscribe = subscribe(refresh) || null;
      } catch (_e) {
        unsubscribe = null;
      }
    }
    if (refreshIntervalMs && refreshIntervalMs > 0) {
      timer = setInterval(refresh, refreshIntervalMs);
    }
  }

  function destroy() {
    destroyed = true;
    if (timer) clearInterval(timer);
    if (typeof unsubscribe === 'function') {
      try { unsubscribe(); } catch (_e) {}
    }
  }

  return {
    refresh,
    start,
    destroy,
    getResult: () => lastResult,
    onSelect
  };
}

/* ------------------------------------------------------------------ */
/* Rules                                                              */
/* ------------------------------------------------------------------ */

const RULES = [
  { id: 'empty-dataset',                run: ruleEmptyDataset },
  { id: 'orphan-results',               run: ruleOrphanResults },
  { id: 'categories-without-experiments', run: ruleCategoriesWithoutExperiments },
  { id: 'experiments-without-results',  run: ruleExperimentsWithoutResults },
  { id: 'test-coverage',                run: ruleTestCoverage },
  { id: 'repeated-failures',            run: ruleRepeatedFailures },
  { id: 'recent-regressions',           run: ruleRecentRegressions },
  { id: 'comparison-regressions',       run: ruleComparisonRegressions },
  { id: 'incompatible-configs',         run: ruleIncompatibleConfigs },
  { id: 'missing-metadata',             run: ruleMissingMetadata },
  { id: 'duplicate-results',            run: ruleDuplicateResults },
  { id: 'validation-failures',          run: ruleValidationFailures },
  { id: 'metric-variance',              run: ruleMetricVariance },
  { id: 'stale-results',                run: ruleStaleResults },
  { id: 'missing-baseline',             run: ruleMissingBaseline }
];

/* ---- 1. Empty dataset --------------------------------------------- */

function ruleEmptyDataset(ctx) {
  if (
    ctx.experiments.length !== 0 ||
    ctx.categories.length !== 0 ||
    ctx.results.length !== 0
  ) {
    return [];
  }
  return [{
    kind: SUGGESTION_KINDS.SETUP,
    confidence: CONFIDENCE.RECOMMENDATION,
    priority: 100,
    title: 'No benchmark data yet',
    why: 'No categories, experiments, or results are available, so nothing can be analyzed.',
    action: 'Create a category, add an experiment with its test IDs, run it, then import results to start receiving evidence-based suggestions.',
    evidence: [],
    navigateTo: { section: 'experiments', action: 'new' },
    dedupeKey: 'setup:empty'
  }];
}

/* ---- 2. Orphan results ------------------------------------------- */

function ruleOrphanResults(ctx) {
  const known = new Set(ctx.experiments.map((e) => e.id));
  const orphans = ctx.results.filter((r) => !known.has(r.experimentId));
  if (orphans.length === 0) return [];

  return [{
    kind: SUGGESTION_KINDS.DATA_QUALITY,
    confidence: CONFIDENCE.OBSERVATION,
    priority: 80,
    title: `${orphans.length} result(s) reference missing experiments`,
    why: 'Result records point to experiment IDs that are not present in the experiments list; comparisons and coverage cannot be trusted until resolved.',
    action: 'Re-import the missing experiments, or quarantine / remove the orphan result records.',
    evidence: orphans.slice(0, 6).map((r) => ({
      type: 'result', id: r.id, label: `exp=${r.experimentId}`
    })),
    navigateTo: { section: 'results', filter: 'orphans' },
    dedupeKey: 'data-quality:orphan-results'
  }];
}

/* ---- 3. Categories without experiments --------------------------- */

function ruleCategoriesWithoutExperiments(ctx) {
  const counts = new Map();
  for (const e of ctx.experiments) {
    counts.set(e.categoryId, (counts.get(e.categoryId) || 0) + 1);
  }
  const out = [];
  for (const c of ctx.categories) {
    if ((counts.get(c.id) || 0) === 0) {
      out.push({
        kind: SUGGESTION_KINDS.COVERAGE,
        confidence: CONFIDENCE.OBSERVATION,
        priority: 60,
        title: `Category "${c.name}" has no experiments`,
        why: `Category ${c.id} is declared but no experiment references it, so it contributes no evidence.`,
        action: 'Add at least one experiment for this category, or remove the category if it is unused.',
        evidence: [{ type: 'category', id: c.id, label: c.name }],
        navigateTo: { section: 'category', id: c.id },
        dedupeKey: `coverage:category-empty:${c.id}`
      });
    }
  }
  return out;
}

/* ---- 4. Experiments without results ------------------------------ */

function ruleExperimentsWithoutResults(ctx) {
  const withResults = new Set(ctx.results.map((r) => r.experimentId));
  const out = [];
  for (const e of ctx.experiments) {
    if (e.status === 'pending' || e.status === 'running') continue;
    if (!withResults.has(e.id)) {
      out.push({
        kind: SUGGESTION_KINDS.COVERAGE,
        confidence: CONFIDENCE.OBSERVATION,
        priority: 55,
        title: `Experiment "${e.name}" has no results`,
        why: `Experiment ${e.id} (status: ${e.status || 'unknown'}) has no associated result records.`,
        action: 'Run the experiment or import its results; without results it cannot be compared or analyzed.',
        evidence: [{ type: 'experiment', id: e.id, label: e.name }],
        navigateTo: { section: 'experiment', id: e.id },
        dedupeKey: `coverage:exp-no-results:${e.id}`
      });
    }
  }
  return out;
}

/* ---- 5. Test coverage (category-declared testIds vs results) ----- */

function ruleTestCoverage(ctx) {
  const expCategory = new Map(ctx.experiments.map((e) => [e.id, e.categoryId]));
  const coveredByCategory = new Map();

  for (const r of ctx.results) {
    const cat = expCategory.get(r.experimentId);
    if (!cat) continue;
    if (!coveredByCategory.has(cat)) coveredByCategory.set(cat, new Set());
    coveredByCategory.get(cat).add(r.testId);
  }

  const out = [];
  for (const c of ctx.categories) {
    const expected = Array.isArray(c.testIds) ? c.testIds : [];
    if (expected.length === 0) continue;

    const covered = coveredByCategory.get(c.id) || new Set();
    const missing = expected.filter((t) => !covered.has(t));
    if (missing.length === 0) continue;

    out.push({
      kind: SUGGESTION_KINDS.COVERAGE,
      confidence: CONFIDENCE.OBSERVATION,
      priority: 50 + Math.min(10, missing.length * 2),
      title: `Category "${c.name}": ${missing.length} test(s) without results`,
      why: `${missing.length} of ${expected.length} declared test IDs in this category have no result records.`,
      action: 'Run the missing tests in at least one experiment in this category to broaden coverage.',
      evidence: missing.slice(0, 10).map((t) => ({ type: 'test', id: t, label: t })),
      navigateTo: { section: 'category', id: c.id, focus: 'coverage' },
      dedupeKey: `coverage:category-tests:${c.id}`
    });
  }
  return out;
}

/* ---- 6. Repeated failures ---------------------------------------- */

function ruleRepeatedFailures(ctx) {
  const byTest = new Map();
  for (const r of ctx.results) {
    if (r.status !== 'fail' && r.status !== 'error') continue;
    if (!byTest.has(r.testId)) byTest.set(r.testId, new Set());
    byTest.get(r.testId).add(r.experimentId);
  }

  const threshold = ctx.options.repeatedFailureCount;
  const out = [];
  for (const [testId, experiments] of byTest) {
    if (experiments.size < threshold) continue;
    out.push({
      kind: SUGGESTION_KINDS.FAILURE,
      confidence: CONFIDENCE.OBSERVATION,
      priority: 70 + Math.min(20, experiments.size),
      title: `Test "${testId}" fails in ${experiments.size} experiments`,
      why: `Test ${testId} has fail/error results across ${experiments.size} distinct experiments (heuristic threshold: ${threshold}).`,
      action: 'Investigate the shared failure cause; check environment / version metadata, then prioritize fixing or documenting as a known issue.',
      evidence: [...experiments].slice(0, 8).map((id) => ({ type: 'experiment', id, label: id })),
      navigateTo: { section: 'test', id: testId },
      dedupeKey: `failure:repeated:${testId}`
    });
  }
  return out;
}

/* ---- 7. Recent per-test regressions (heuristic) ------------------ */

function ruleRecentRegressions(ctx) {
  const byKey = new Map();
  for (const r of ctx.results) {
    if (!r.timestamp) continue;
    const key = `${r.testId}|${r.metric || 'value'}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(r);
  }

  const out = [];
  for (const [key, list] of byKey) {
    if (list.length < 2) continue;
    const sorted = list.slice().sort((a, b) => timeOf(a.timestamp) - timeOf(b.timestamp));
    const last = sorted[sorted.length - 1];
    const prev = sorted[sorted.length - 2];

    const lastFailing = last.status === 'fail' || last.status === 'error';
    const prevPassing = prev.status === 'pass';
    if (!(lastFailing && prevPassing)) continue;

    const [testId, metric] = key.split('|');
    out.push({
      kind: SUGGESTION_KINDS.CHANGE,
      confidence: CONFIDENCE.HYPOTHESIS,
      priority: 65,
      title: `Possible regression in "${testId}" (${metric})`,
      why: `Latest result transitioned from pass to ${last.status}. A single transition is not statistically significant — treat as a hypothesis.`,
      action: 'Re-run the test and inspect the diff between the two experiments before concluding a regression.',
      evidence: [
        { type: 'result', id: last.id, label: `latest: ${last.status}` },
        { type: 'result', id: prev.id, label: `previous: ${prev.status}` }
      ],
      navigateTo: { section: 'test', id: testId },
      dedupeKey: `change:regression:${testId}:${metric}`
    });
  }
  return out;
}

/* ---- 8. Regressions via caller-supplied comparators -------------- */

function ruleComparisonRegressions(ctx) {
  if (ctx.comparisons.length === 0) return [];

  const expById = new Map(ctx.experiments.map((e) => [e.id, e]));
  const resultIndex = indexResults(ctx.results);

  const out = [];
  for (const cmp of ctx.comparisons) {
    if (!cmp || typeof cmp.compare !== 'function') continue;

    let pairs = Array.isArray(cmp.pairs) ? cmp.pairs : [];
    if (pairs.length === 0 && ctx.baselineId) {
      const baseline = expById.get(ctx.baselineId);
      if (baseline) {
        for (const e of ctx.experiments) {
          if (
            e.id !== baseline.id &&
            e.categoryId === baseline.categoryId &&
            e.status !== 'running' &&
            e.status !== 'pending'
          ) {
            pairs.push([e.id, baseline.id]);
          }
        }
      }
    }

    const limitedPairs = pairs.slice(0, ctx.options.maxPairs);

    for (const [aId, bId] of limitedPairs) {
      // Only compare tests present in both experiments.
      const aResults = ctx.results.filter((r) => r.experimentId === aId);
      for (const aR of aResults) {
        const bR = resultIndex.get(`${bId}|${aR.testId}|${aR.metric || 'value'}`);
        if (!bR) continue;

        let verdict;
        try {
          verdict = cmp.compare(aR, bR);
        } catch (_e) {
          verdict = null;
        }
        if (!verdict || !verdict.isRegression) continue;

        out.push({
          kind: SUGGESTION_KINDS.CHANGE,
          confidence: CONFIDENCE.HYPOTHESIS,
          priority: 68,
          title: `Regression flagged in "${aR.testId}" (${aR.metric || 'value'})`,
          why: `Comparison "${cmp.name || cmp.id}" flagged a regression between ${aId} and ${bId}. ${verdict.note || ''}`.trim(),
          action: 'Confirm by re-running; if reproducible, investigate the affected code path.',
          evidence: [
            { type: 'result', id: aR.id, label: `${aR.value} (${aId})` },
            { type: 'result', id: bR.id, label: `${bR.value} (${bId})` }
          ],
          navigateTo: { section: 'test', id: aR.testId },
          dedupeKey: `change:cmp-regress:${cmp.id || 'cmp'}:${aR.testId}:${aR.metric || 'value'}`
        });
      }
    }
  }
  return out;
}

/* ---- 9. Incompatible configurations within a category ------------ */

function ruleIncompatibleConfigs(ctx) {
  const byCategory = new Map();
  for (const e of ctx.experiments) {
    if (!byCategory.has(e.categoryId)) byCategory.set(e.categoryId, []);
    byCategory.get(e.categoryId).push(e);
  }

  const out = [];
  for (const [catId, exps] of byCategory) {
    if (exps.length < 2) continue;

    const withResults = exps.filter((e) =>
      ctx.results.some((r) => r.experimentId === e.id)
    );
    if (withResults.length < 2) continue;

    const configs = new Set(
      withResults.map((e) => e.metadata && e.metadata.configHash).filter(Boolean)
    );
    if (configs.size <= 1) continue;

    out.push({
      kind: SUGGESTION_KINDS.INCOMPATIBILITY,
      confidence: CONFIDENCE.OBSERVATION,
      priority: 75,
      title: `Category "${catName(ctx, catId)}" mixes ${configs.size} configurations`,
      why: `Experiments with results in this category use ${configs.size} distinct configHash values; cross-configuration comparisons may be misleading.`,
      action: 'Tag experiments by configuration, or split them into separate categories before comparing.',
      evidence: withResults.slice(0, 8).map((e) => ({
        type: 'experiment', id: e.id, label: e.name
      })),
      navigateTo: { section: 'category', id: catId, focus: 'comparisons' },
      dedupeKey: `incompatibility:config:${catId}`
    });
  }
  return out;
}

/* ---- 10. Missing metadata --------------------------------------- */

function ruleMissingMetadata(ctx) {
  const buckets = { environment: [], commit: [], version: [] };
  for (const e of ctx.experiments) {
    const m = e.metadata || {};
    if (!m.environment) buckets.environment.push(e.id);
    if (!m.commit)      buckets.commit.push(e.id);
    if (!m.version)     buckets.version.push(e.id);
  }

  const out = [];
  for (const [field, ids] of Object.entries(buckets)) {
    if (ids.length === 0) continue;
    out.push({
      kind: SUGGESTION_KINDS.METADATA,
      confidence: CONFIDENCE.OBSERVATION,
      priority: 40,
      title: `${ids.length} experiment(s) missing "${field}" metadata`,
      why: `Without "${field}", reproducibility and cross-experiment compatibility cannot be validated.`,
      action: `Fill in "${field}" on the listed experiments.`,
      evidence: ids.slice(0, 8).map((id) => ({ type: 'experiment', id, label: id })),
      navigateTo: { section: 'experiments', filter: `missing:${field}` },
      dedupeKey: `metadata:missing:${field}`
    });
  }
  return out;
}

/* ---- 11. Conflicting duplicate results --------------------------- */

function ruleDuplicateResults(ctx) {
  const groups = new Map();
  for (const r of ctx.results) {
    const key = `${r.experimentId}|${r.testId}|${r.metric || 'value'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  const conflicts = [];
  for (const [, list] of groups) {
    if (list.length < 2) continue;
    const values = new Set(list.map((r) => r.value));
    const statuses = new Set(list.map((r) => r.status));
    if (values.size > 1 || statuses.size > 1) {
      conflicts.push(list);
    }
  }
  if (conflicts.length === 0) return [];

  return [{
    kind: SUGGESTION_KINDS.DATA_QUALITY,
    confidence: CONFIDENCE.OBSERVATION,
    priority: 72,
    title: `${conflicts.length} conflicting duplicate result group(s)`,
    why: 'Multiple results exist for the same experiment/test/metric with different values or statuses. Any analysis over these is ambiguous.',
    action: 'Reconcile duplicates by keeping the intended result or marking superseded entries.',
    evidence: conflicts.slice(0, 6).map((list) => {
      const first = list[0];
      return {
        type: 'result',
        id: first.id,
        label: `${first.experimentId}/${first.testId} (${list.length} entries)`
      };
    }),
    navigateTo: { section: 'results', filter: 'duplicates' },
    dedupeKey: 'data-quality:duplicates'
  }];
}

/* ---- 12. Pre-computed validation failures ------------------------ */

function ruleValidationFailures(ctx) {
  const seen = new Set();
  const out = [];
  for (const v of ctx.validations) {
    if (!v || (v.severity !== 'error' && v.severity !== 'critical')) continue;
    const key = v.ruleId || v.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);

    out.push({
      kind: SUGGESTION_KINDS.DATA_QUALITY,
      confidence: CONFIDENCE.OBSERVATION,
      priority: 78,
      title: `Validation "${key}" reported a failure`,
      why: v.message || 'Validation rule reported an error for this target.',
      action: 'Review the validation output and correct the affected records.',
      evidence: v.targetId
        ? [{ type: v.targetType || 'record', id: v.targetId, label: v.targetId }]
        : [],
      navigateTo: { section: 'validation', id: v.id },
      dedupeKey: `validation:${key}`
    });
  }
  return out;
}

/* ---- 13. Metric variance under identical configuration ----------- */

function ruleMetricVariance(ctx) {
  const expById = new Map(ctx.experiments.map((e) => [e.id, e]));
  const groups = new Map();

  for (const r of ctx.results) {
    if (typeof r.value !== 'number' || !Number.isFinite(r.value)) continue;
    const e = expById.get(r.experimentId);
    if (!e) continue;
    const cfg = (e.metadata && e.metadata.configHash) || '__none__';
    const key = `${r.testId}|${r.metric || 'value'}|${cfg}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  const out = [];
  const threshold = ctx.options.varianceRelPct;
  for (const [key, list] of groups) {
    if (list.length < 3) continue;

    const values = list.map((r) => r.value);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    if (mean === 0) continue;

    const spread = ((Math.max(...values) - Math.min(...values)) / Math.abs(mean)) * 100;
    if (spread <= threshold) continue;

    const [testId, metric] = key.split('|');
    out.push({
      kind: SUGGESTION_KINDS.DATA_QUALITY,
      confidence: CONFIDENCE.HYPOTHESIS,
      priority: 45,
      title: `Metric "${metric}" varies ${spread.toFixed(1)}% for "${testId}"`,
      why: `Under identical configuration, ${list.length} runs show ${spread.toFixed(1)}% relative spread (heuristic threshold: ${threshold}%). This hints at measurement instability; it is not a significance claim.`,
      action: 'Check environment stability or increase sample count before drawing conclusions from comparisons.',
      evidence: list.slice(0, 6).map((r) => ({ type: 'result', id: r.id, label: String(r.value) })),
      navigateTo: { section: 'test', id: testId },
      dedupeKey: `data-quality:variance:${key}`
    });
  }
  return out;
}

/* ---- 14. Stale results ------------------------------------------- */

function ruleStaleResults(ctx) {
  if (ctx.results.length === 0) return [];

  let newest = 0;
  for (const r of ctx.results) {
    const t = timeOf(r.timestamp);
    if (t > newest) newest = t;
  }
  if (newest === 0) return [];

  const age = ctx.now - newest;
  if (age <= ctx.options.staleMs) return [];

  return [{
    kind: SUGGESTION_KINDS.CHANGE,
    confidence: CONFIDENCE.OBSERVATION,
    priority: 35,
    title: 'Benchmark data is stale',
    why: `Most recent result is older than ${formatDuration(ctx.options.staleMs)}; conclusions may not reflect current code.`,
    action: 'Re-run the key experiments to refresh the benchmark.',
    evidence: [],
    navigateTo: { section: 'results', sort: 'oldest' },
    dedupeKey: 'change:stale'
  }];
}

/* ---- 15. Missing baseline ---------------------------------------- */

function ruleMissingBaseline(ctx) {
  if (ctx.experiments.length < 2) return [];
  if (ctx.baselineId) return [];

  return [{
    kind: SUGGESTION_KINDS.INCOMPATIBILITY,
    confidence: CONFIDENCE.OBSERVATION,
    priority: 30,
    title: 'No experiment is marked as a baseline',
    why: 'Comparisons benefit from an explicit reference; no experiment has metadata.baseline === true.',
    action: 'Mark one completed experiment as the baseline, or confirm comparisons use an explicit reference.',
    evidence: [],
    navigateTo: { section: 'experiments', filter: 'baseline' },
    dedupeKey: 'incompatibility:baseline-missing'
  }];
}

/* ------------------------------------------------------------------ */
/* Pipeline helpers                                                   */
/* ------------------------------------------------------------------ */

function prepareContext(input, options) {
  const nowRaw = input.now != null ? input.now : Date.now();
  const now = typeof nowRaw === 'number' ? nowRaw : new Date(nowRaw).getTime();

  const thresholds = { ...(input.thresholds || {}), ...(options || {}) };
  const merged = { ...DEFAULTS, ...thresholds };

  const experiments = Array.isArray(input.experiments) ? input.experiments : [];
  const categories  = Array.isArray(input.categories)  ? input.categories  : [];
  const results     = Array.isArray(input.results)     ? input.results     : [];

  const baselineExp = experiments.find((e) => e.metadata && e.metadata.baseline === true);

  return {
    experiments,
    categories,
    results,
    comparisons: Array.isArray(input.comparisons) ? input.comparisons : [],
    validations: Array.isArray(input.validations) ? input.validations : [],
    baselineId: baselineExp ? baselineExp.id : null,
    options: merged,
    now,
    catNameMap: new Map(categories.map((c) => [c.id, c.name]))
  };
}

function normalizeSuggestion(s) {
  const dedupeKey = s.dedupeKey || `${s.kind || 'misc'}:${s.title || ''}`;
  return {
    id: hash(dedupeKey),
    ruleId: s.ruleId,
    kind: s.kind,
    confidence: s.confidence,
    priority: clamp(s.priority == null ? 50 : s.priority, 0, 100),
    title: s.title,
    why: s.why,
    action: s.action,
    evidence: Array.isArray(s.evidence) ? s.evidence : [],
    navigateTo: s.navigateTo || null,
    dedupeKey
  };
}

function dedupe(list) {
  const map = new Map();
  for (const s of list) {
    const existing = map.get(s.dedupeKey);
    if (!existing || s.priority > existing.priority) map.set(s.dedupeKey, s);
  }
  return [...map.values()];
}

const CONF_RANK = {
  [CONFIDENCE.OBSERVATION]: 0,
  [CONFIDENCE.HYPOTHESIS]: 1,
  [CONFIDENCE.RECOMMENDATION]: 2
};

function sortSuggestions(list) {
  return list.slice().sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const ra = CONF_RANK[a.confidence] ?? 9;
    const rb = CONF_RANK[b.confidence] ?? 9;
    if (ra !== rb) return ra - rb;
    if (a.kind !== b.kind) return String(a.kind).localeCompare(String(b.kind));
    return a.dedupeKey.localeCompare(b.dedupeKey);
  });
}

function capPerRule(list, max) {
  const counts = new Map();
  const out = [];
  for (const s of sortSuggestions(list)) {
    const c = counts.get(s.ruleId) || 0;
    if (c >= max) continue;
    counts.set(s.ruleId, c + 1);
    out.push(s);
  }
  return out;
}

function indexResults(results) {
  const map = new Map();
  for (const r of results) {
    const key = `${r.experimentId}|${r.testId}|${r.metric || 'value'}`;
    if (!map.has(key)) map.set(key, r);
  }
  return map;
}

function countBy(list, field) {
  return list.filter((s) => s.confidence === field).length;
}

function catName(ctx, id) {
  return ctx.catNameMap.get(id) || id;
}

function timeOf(ts) {
  if (!ts) return 0;
  const t = typeof ts === 'number' ? ts : new Date(ts).getTime();
  return Number.isFinite(t) ? t : 0;
}

function isoOrNow(now) {
  try { return new Date(now).toISOString(); } catch (_e) { return new Date().toISOString(); }
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function formatDuration(ms) {
  const day = 24 * 60 * 60 * 1000;
  if (ms >= day) return `${Math.round(ms / day)} day(s)`;
  if (ms >= 60 * 60 * 1000) return `${Math.round(ms / (60 * 60 * 1000))} hour(s)`;
  return `${Math.round(ms / 1000)} second(s)`;
}

/* ------------------------------------------------------------------ */
/* Default Dynamic-Island renderer                                    */
/* ------------------------------------------------------------------ */

/**
 * Self-contained renderer. Uses safe DOM APIs only.
 * Uses the SHARED navigation via the controller's `onSelect` handler;
 * this function never creates a navigation component.
 */
function defaultRender(root, result, { onSelect }) {
  if (!root || typeof document === 'undefined') return;

  while (root.firstChild) root.removeChild(root.firstChild);

  const wrap = document.createElement('div');
  wrap.className = 'sx-suggestions';
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', 'Benchmark suggestions');
  wrap.dataset.count = String(result.suggestions.length);
  wrap.dataset.confidence = `obs:${result.observedCount}|hyp:${result.hypothesisCount}|rec:${result.recommendationCount}`;

  if (result.suggestions.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'sx-suggestions-empty';
    empty.textContent = 'No suggestions at this time.';
    wrap.appendChild(empty);
    root.appendChild(wrap);
    return;
  }

  const list = document.createElement('ul');
  list.className = 'sx-suggestions-list';

  for (const s of result.suggestions) {
    const li = document.createElement('li');
    li.className = `sx-suggestion sx-suggestion-${s.kind}`;
    li.dataset.confidence = s.confidence;
    li.dataset.priority = String(s.priority);

    const title = document.createElement('div');
    title.className = 'sx-suggestion-title';
    title.textContent = s.title;
    li.appendChild(title);

    const why = document.createElement('div');
    why.className = 'sx-suggestion-why';
    why.textContent = s.why;
    li.appendChild(why);

    const action = document.createElement('div');
    action.className = 'sx-suggestion-action';
    action.textContent = s.action;
    li.appendChild(action);

    const meta = document.createElement('div');
    meta.className = 'sx-suggestion-meta';
    meta.textContent = `${s.confidence} · priority ${s.priority}`;
    li.appendChild(meta);

    if (s.navigateTo) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sx-suggestion-go';
      btn.textContent = 'Go';
      btn.addEventListener('click', () => onSelect(s));
      li.appendChild(btn);
    }

    list.appendChild(li);
  }
  wrap.appendChild(list);

  if (result.truncated) {
    const note = document.createElement('div');
    note.className = 'sx-suggestions-truncated';
    note.textContent = `Showing ${result.suggestions.length} of ${result.totalAvailable} available suggestions.`;
    wrap.appendChild(note);
  }

  root.appendChild(wrap);
}

/* ------------------------------------------------------------------ */
/* Documentation summary (for IDE hover)                              */
/* ------------------------------------------------------------------ */

/**
 * @typedef {Object} Experiment
 * @property {string} id
 * @property {string} name
 * @property {string} categoryId
 * @property {'completed'|'running'|'failed'|'pending'} [status]
 * @property {string} [createdAt]
 * @property {string} [updatedAt]
 * @property {{environment?:string, commit?:string, version?:string,
 *             configHash?:string, baseline?:boolean}} [metadata]
 *
 * @typedef {Object} Category
 * @property {string} id
 * @property {string} name
 * @property {string[]} [testIds]
 *
 * @typedef {Object} Result
 * @property {string} id
 * @property {string} experimentId
 * @property {string} testId
 * @property {string} [metric]
 * @property {number} [value]
 * @property {'pass'|'fail'|'error'|'skip'|'pending'} status
 * @property {string} [timestamp]
 *
 * @typedef {Object} Comparison
 * @property {string} id
 * @property {string} [name]
 * @property {Array<[string,string]>} [pairs]
 * @property {(a:Result,b:Result)=>{isRegression?:boolean, note?:string}} compare
 *
 * @typedef {Object} Validation
 * @property {string} id
 * @property {string} [ruleId]
 * @property {'info'|'warn'|'error'|'critical'} severity
 * @property {string} [message]
 * @property {string} [targetType]
 * @property {string} [targetId]
 *
 * @typedef {Object} Suggestion
 * @property {string} id
 * @property {string} ruleId
 * @property {string} kind
 * @property {'observation'|'hypothesis'|'recommendation'} confidence
 * @property {number} priority      0..100
 * @property {string} title
 * @property {string} why
 * @property {string} action
 * @property {Array<{type:string,id:string,label:string}>} evidence
 * @property {Object|null} navigateTo  descriptor for shared nav API
 * @property {string} dedupeKey
 */

/* ------------------------------------------------------------------ */
/* INTEGRATION NOTES                                                  */
/* ------------------------------------------------------------------ */
/*
 * 1. Mount inside an existing dashboard / experiment view:
 *
 *      import { createSuggestionsController } from './suggestions.js';
 *      const ctrl = createSuggestionsController({
 *        nav:    sharedNav,          // e.g. { go(target) { ... } }
 *        root:   document.getElementById('sx-suggestions-root'),
 *        getInput: () => ({
 *          experiments: store.experiments,
 *          categories:  store.categories,
 *          results:     store.results,
 *          comparisons: store.comparisons,   // optional
 *          validations: store.validations,   // optional
 *          thresholds: { repeatedFailureCount: 3 }
 *        }),
 *        subscribe: (refresh) => store.on('change', refresh)
 *      });
 *      ctrl.start();
 *
 * 2. Call `ctrl.refresh()` after imports/edits if `subscribe` is not used.
 *
 * 3. Do NOT rely on ordering of `suggestions` beyond documented sort:
 *    priority desc → confidence (obs < hyp < rec) → kind → dedupeKey.
 *
 * 4. Determinism: pass `input.now = <ISO|ms>` for reproducible tests.
 *
 * 5. This module NEVER writes to benchmark records, NEVER triggers jobs,
 *    and NEVER creates its own navigation component. `navigateTo` is only
 *    a plain descriptor handed to the host's shared navigation API.
 *
 * 6. To test rules in isolation, use `SUGGESTION_RULES` and assert on the
 *    `ruleId` of each emitted suggestion.
 */
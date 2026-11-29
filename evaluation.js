/**
 * evaluation.js
 * SUPERIO-X-BENCHMARK — benchmark evaluation logic
 *
 * Version: 1.0.0
 * Metric-definition version: 1.0.0
 *
 * PURPOSE
 * -------
 * Separates test EXECUTION (Python runner) from RESULT SCORING (this module).
 * Consumes:
 *   - test_cases.json   (canonical test definitions)
 *   - categories.json   (category metadata)
 *   - runner output     (results produced by the Python runner)
 *
 * Produces a deterministic, traceable, machine-readable evaluation report.
 *
 * ---------------------------------------------------------------------------
 * INPUT CONTRACT (assumed; adapt normalise* helpers if your schema differs)
 * ---------------------------------------------------------------------------
 *
 * test_cases.json — array of test-case objects:
 *   {
 *     id: string,                    // unique, required
 *     category: string,              // required
 *     weight: number,                // optional, default 1, finite > 0
 *     scoring: "binary" | "partial", // optional, default "binary"
 *     partial_credit_rules: object,  // optional, see §PARTIAL CREDIT
 *     expected: any,                 // optional, used only for documentation
 *     timeout_ms: number             // optional
 *   }
 *
 * categories.json — object mapping category name to metadata:
 *   {
 *     "category_name": {
 *       description: string,
 *       weight: number               // optional category weight
 *     }
 *   }
 *
 * Python runner output — object:
 *   {
 *     results: [
 *       {
 *         test_id: string,           // required
 *         status: "passed" | "failed" | "skipped" | "timeout" | "error" | "invalid",
 *         output: any,               // optional
 *         score: number,             // optional, 0–1, required for partial tests
 *         error_message: string,     // optional
 *         duration_ms: number        // optional
 *       }
 *     ]
 *   }
 *
 * ---------------------------------------------------------------------------
 * OUTPUT CONTRACT
 * ---------------------------------------------------------------------------
 *
 * {
 *   evaluation_version: "1.0.0",
 *   metric_definitions_version: "1.0.0",
 *   summary: { ... },
 *   categories: [ { ... } ],
 *   tests: [ { ... } ],
 *   issues: [ { ... } ]
 * }
 *
 * ---------------------------------------------------------------------------
 * SCORING RULES (explicit)
 * ---------------------------------------------------------------------------
 *
 * 1. Binary test (default)
 *    - passed  → earned = weight, max = weight
 *    - failed  → earned = 0,      max = weight
 *    - timeout → earned = 0,      max = weight   (counted separately)
 *    - invalid → earned = 0,      max = weight   (counted separately)
 *    - skipped → EXCLUDED from denominator (not rewarded, not penalised)
 *    - missing → EXCLUDED from denominator by default
 *    - unevaluable → EXCLUDED from denominator
 *
 * 2. Partial-credit test (scoring: "partial")
 *    - result.score must be a finite number in [0, 1].
 *    - earned = weight * result.score
 *    - max    = weight
 *    - If score is missing or out of range → status "invalid", earned = 0.
 *
 * 3. Denominator for a category / overall:
 *    sum of max weights for tests whose status is in the scored set.
 *    Default scored set: passed, failed, timeout, invalid.
 *    Skipped, missing, and unevaluable are EXCLUDED unless options explicitly
 *    opt them into the denominator (see OPTIONS).
 *
 * 4. Overall score = total earned / total max (0–1). null if denominator = 0.
 *
 * 5. Category score uses the same rule, restricted to that category.
 *
 * 6. No metric is claimed to be scientifically validated. All metrics are
 *    descriptive aggregates of the defined test outcomes.
 *
 * ---------------------------------------------------------------------------
 * EDGE-CASE HANDLING
 * ---------------------------------------------------------------------------
 * - Duplicate test IDs: kept once; all copies recorded in issues.
 * - Missing test-case fields: defaulted; issue recorded.
 * - Missing runner result for a defined test: status "missing".
 * - Runner result for an undefined test: status "unevaluable"; recorded in issues.
 * - Non-finite weight / score: sanitised; issue recorded.
 * - Empty test suite: summary counts are zero; scores are null (not 0).
 * - Malformed runner output: handled defensively; issues recorded.
 *
 * ---------------------------------------------------------------------------
 * DETERMINISM
 * ---------------------------------------------------------------------------
 * - Tests are sorted by id (locale-independent byte order) before aggregation.
 * - Aggregates depend only on input values and EVALUATION_VERSION.
 * - No timestamps, random values, or environment-dependent data are emitted.
 *
 * ---------------------------------------------------------------------------
 * INTEGRATION EXAMPLE
 * ---------------------------------------------------------------------------
 *
 *   const { evaluate } = require('./evaluation');
 *
 *   const testCases = require('./test_cases.json');
 *   const categories = require('./categories.json');
 *   const runnerOutput = require('./runner_output.json');
 *
 *   const report = evaluate(testCases, categories, runnerOutput);
 *   console.log(report.summary.overall_score);      // e.g. 0.82
 *   console.log(report.categories[0].pass_rate);    // per category
 *   console.log(report.tests);                      // traceable per-test records
 *
 *   // Persist for historical comparison
 *   fs.writeFileSync('evaluation_report.json', JSON.stringify(report, null, 2));
 *
 * ---------------------------------------------------------------------------
 */

'use strict';

/* ========================================================================== *
 * VERSIONING
 * ========================================================================== */

const EVALUATION_VERSION = '1.0.0';
const METRIC_DEFINITIONS_VERSION = '1.0.0';

/**
 * Frozen metric identifiers so historical results can be interpreted.
 * Changing a definition MUST bump METRIC_DEFINITIONS_VERSION.
 */
const METRIC_DEFINITIONS = Object.freeze({
  OVERALL_SCORE: Object.freeze({
    id: 'overall_score',
    version: METRIC_DEFINITIONS_VERSION,
    description:
      'Weighted proportion of earned points over scorable points. ' +
      'Skipped, missing, and unevaluable tests are excluded by default.',
  }),
  CATEGORY_SCORE: Object.freeze({
    id: 'category_score',
    version: METRIC_DEFINITIONS_VERSION,
    description:
      'Same rule as overall_score, restricted to a single category.',
  }),
  PASS_RATE: Object.freeze({
    id: 'pass_rate',
    version: METRIC_DEFINITIONS_VERSION,
    description:
      'passed / (passed + failed + timeout + invalid) within the scored set.',
  }),
  PARTIAL_CREDIT_RATE: Object.freeze({
    id: 'partial_credit_rate',
    version: METRIC_DEFINITIONS_VERSION,
    description:
      'Earned partial-credit points / maximum partial-credit points.',
  }),
});

/* ========================================================================== *
 * STATUS CONSTANTS
 * ========================================================================== */

const STATUS = Object.freeze({
  PASSED: 'passed',
  FAILED: 'failed',
  SKIPPED: 'skipped',
  TIMEOUT: 'timeout',
  INVALID: 'invalid',
  MISSING: 'missing',
  UNEVALUABLE: 'unevaluable',
});

const SCORED_STATUSES = new Set([
  STATUS.PASSED,
  STATUS.FAILED,
  STATUS.TIMEOUT,
  STATUS.INVALID,
]);

const EXCLUDED_STATUSES = new Set([
  STATUS.SKIPPED,
  STATUS.MISSING,
  STATUS.UNEVALUABLE,
]);

/* ========================================================================== *
 * OPTIONS
 * ========================================================================== */

const DEFAULT_OPTIONS = Object.freeze({
  /** If true, missing results count as failures instead of being excluded. */
  treatMissingAsFailed: false,
  /** If true, skipped tests count as failures instead of being excluded. */
  treatSkippedAsFailed: false,
  /** If true, invalid outputs are excluded from the denominator. */
  excludeInvalidFromDenominator: false,
  /** If true, include full runner payload in each test trace record. */
  includeRawResultInTrace: false,
});

/* ========================================================================== *
 * UTILITY HELPERS
 * ========================================================================== */

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function toFiniteNumber(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Byte-order comparison for deterministic sorting. */
function compareIds(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function uniqueBy(list, keyFn) {
  const seen = new Set();
  const out = [];
  const duplicates = [];
  for (const item of list) {
    const key = keyFn(item);
    if (seen.has(key)) {
      duplicates.push(item);
    } else {
      seen.add(key);
      out.push(item);
    }
  }
  return { out, duplicates };
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

function makeIssue(code, message, context) {
  return { code, message, context: context || null };
}

/* ========================================================================== *
 * NORMALISATION
 * ========================================================================== */

/**
 * Normalise a single test-case definition.
 * Assumptions: missing id/category are treated as invalid definitions.
 */
function normaliseTestCase(raw, index, issues) {
  const obj = safeObject(raw);
  const id = typeof obj.id === 'string' && obj.id.trim() !== ''
    ? obj.id.trim()
    : null;
  const category =
    typeof obj.category === 'string' && obj.category.trim() !== ''
      ? obj.category.trim()
      : null;

  if (id === null) {
    issues.push(
      makeIssue(
        'TEST_CASE_MISSING_ID',
        `Test case at index ${index} has no valid id.`,
        { index, raw: obj },
      ),
    );
    return null;
  }
  if (category === null) {
    issues.push(
      makeIssue(
        'TEST_CASE_MISSING_CATEGORY',
        `Test case "${id}" has no valid category.`,
        { id },
      ),
    );
  }

  let weight = toFiniteNumber(obj.weight, 1);
  if (weight <= 0) {
    issues.push(
      makeIssue(
        'TEST_CASE_INVALID_WEIGHT',
        `Test case "${id}" has non-positive weight; using 1.`,
        { id, weight: obj.weight },
      ),
    );
    weight = 1;
  }

  let scoring = obj.scoring === 'partial' ? 'partial' : 'binary';
  if (obj.scoring !== undefined && obj.scoring !== 'binary' && obj.scoring !== 'partial') {
    issues.push(
      makeIssue(
        'TEST_CASE_UNKNOWN_SCORING',
        `Test case "${id}" has unknown scoring "${obj.scoring}"; using "binary".`,
        { id, scoring: obj.scoring },
      ),
    );
  }

  return {
    id,
    category: category || '__uncategorised__',
    weight,
    scoring,
    partial_credit_rules: obj.partial_credit_rules || null,
    expected: obj.expected,
    timeout_ms: isFiniteNumber(obj.timeout_ms) ? obj.timeout_ms : null,
    raw: obj,
  };
}

/**
 * Normalise categories.json.
 * Assumptions: plain object mapping category → metadata.
 */
function normaliseCategories(raw, issues) {
  const obj = safeObject(raw);
  const map = new Map();
  for (const [name, meta] of Object.entries(obj)) {
    const m = safeObject(meta);
    let weight = toFiniteNumber(m.weight, 1);
    if (weight <= 0) {
      issues.push(
        makeIssue(
          'CATEGORY_INVALID_WEIGHT',
          `Category "${name}" has non-positive weight; using 1.`,
          { category: name, weight: m.weight },
        ),
      );
      weight = 1;
    }
    map.set(name, {
      name,
      description: typeof m.description === 'string' ? m.description : '',
      weight,
    });
  }
  return map;
}

/**
 * Normalise a single runner result.
 */
function normaliseResult(raw, index, issues) {
  const obj = safeObject(raw);
  const testId =
    typeof obj.test_id === 'string' && obj.test_id.trim() !== ''
      ? obj.test_id.trim()
      : null;
  if (testId === null) {
    issues.push(
      makeIssue(
        'RESULT_MISSING_TEST_ID',
        `Runner result at index ${index} has no valid test_id.`,
        { index, raw: obj },
      ),
    );
    return null;
  }

  const rawStatus =
    typeof obj.status === 'string' ? obj.status.toLowerCase() : '';
  let status;
  switch (rawStatus) {
    case 'passed':
    case 'pass':
    case 'success':
      status = STATUS.PASSED;
      break;
    case 'failed':
    case 'fail':
    case 'failure':
      status = STATUS.FAILED;
      break;
    case 'skipped':
    case 'skip':
      status = STATUS.SKIPPED;
      break;
    case 'timeout':
    case 'timed_out':
      status = STATUS.TIMEOUT;
      break;
    case 'invalid':
    case 'malformed':
      status = STATUS.INVALID;
      break;
    case 'error':
      status = STATUS.INVALID; // runner error → not evaluable as a normal outcome
      break;
    default:
      issues.push(
        makeIssue(
          'RESULT_UNKNOWN_STATUS',
          `Result for "${testId}" has unknown status "${obj.status}"; treating as invalid.`,
          { test_id: testId, status: obj.status },
        ),
      );
      status = STATUS.INVALID;
  }

  let score = null;
  if (obj.score !== undefined) {
    if (isFiniteNumber(obj.score)) {
      score = clamp(obj.score, 0, 1);
      if (score !== obj.score) {
        issues.push(
          makeIssue(
            'RESULT_SCORE_CLAMPED',
            `Score for "${testId}" was clamped to [0,1].`,
            { test_id: testId, original: obj.score, clamped: score },
          ),
        );
      }
    } else {
      issues.push(
        makeIssue(
          'RESULT_NON_FINITE_SCORE',
          `Score for "${testId}" is not finite; ignoring.`,
          { test_id: testId, score: obj.score },
        ),
      );
    }
  }

  return {
    test_id: testId,
    status,
    score,
    output: obj.output,
    error_message:
      typeof obj.error_message === 'string' ? obj.error_message : null,
    duration_ms: isFiniteNumber(obj.duration_ms) ? obj.duration_ms : null,
    raw: obj,
  };
}

/* ========================================================================== *
 * SCORING
 * ========================================================================== */

/**
 * Score a single (testCase, result) pair.
 * Returns a test record with traceable scoring fields.
 */
function scoreTest(testCase, result, options, issues) {
  const base = {
    test_id: testCase.id,
    category: testCase.category,
    scoring: testCase.scoring,
    weight: testCase.weight,
    max_score: testCase.weight,
    earned_score: 0,
    status: null,
    reason: null,
  };

  // No runner result → missing.
  if (result === undefined) {
    let status = STATUS.MISSING;
    let earned = 0;
    let reason = 'No runner result for this test case.';

    if (options.treatMissingAsFailed) {
      status = STATUS.FAILED;
      reason += ' Counted as failure by option treatMissingAsFailed.';
    }

    return {
      ...base,
      status,
      earned_score: earned,
      reason,
      trace: { source: 'missing_result', runner_result: null },
    };
  }

  const trace = {
    source: 'runner_result',
    runner_result: options.includeRawResultInTrace ? result.raw : {
      test_id: result.test_id,
      status: result.status,
      score: result.score,
      error_message: result.error_message,
      duration_ms: result.duration_ms,
    },
  };

  // Skipped.
  if (result.status === STATUS.SKIPPED) {
    if (options.treatSkippedAsFailed) {
      return {
        ...base,
        status: STATUS.FAILED,
        earned_score: 0,
        reason: 'Skipped test treated as failure by option treatSkippedAsFailed.',
        trace,
      };
    }
    return {
      ...base,
      status: STATUS.SKIPPED,
      earned_score: 0,
      reason: 'Test skipped; excluded from denominator.',
      trace,
    };
  }

  // Timeout.
  if (result.status === STATUS.TIMEOUT) {
    return {
      ...base,
      status: STATUS.TIMEOUT,
      earned_score: 0,
      reason: 'Test timed out.',
      trace,
    };
  }

  // Invalid / error output.
  if (result.status === STATUS.INVALID) {
    return {
      ...base,
      status: STATUS.INVALID,
      earned_score: 0,
      reason: result.error_message || 'Runner produced an invalid output.',
      trace,
    };
  }

  // Passed / failed.
  if (result.status === STATUS.PASSED || result.status === STATUS.FAILED) {
    // Binary scoring.
    if (testCase.scoring === 'binary') {
      const passed = result.status === STATUS.PASSED;
      return {
        ...base,
        status: passed ? STATUS.PASSED : STATUS.FAILED,
        earned_score: passed ? testCase.weight : 0,
        reason: passed ? null : 'Test failed.',
        trace,
      };
    }

    // Partial scoring: requires result.score.
    if (testCase.scoring === 'partial') {
      if (!isFiniteNumber(result.score)) {
        issues.push(
          makeIssue(
            'PARTIAL_TEST_MISSING_SCORE',
            `Partial test "${testCase.id}" has no finite score; marked invalid.`,
            { test_id: testCase.id },
          ),
        );
        return {
          ...base,
          status: STATUS.INVALID,
          earned_score: 0,
          reason: 'Partial-credit test requires a finite score in [0,1].',
          trace,
        };
      }

      const earned = testCase.weight * result.score;
      let status;
      if (result.score >= 1) {
        status = STATUS.PASSED;
      } else if (result.score <= 0) {
        status = STATUS.FAILED;
      } else {
        // Partial outcomes are neither full pass nor full fail.
        status = result.status === STATUS.PASSED ? STATUS.PASSED : STATUS.FAILED;
        // Preserve runner status but earned reflects partial credit.
      }

      return {
        ...base,
        status,
        earned_score: earned,
        reason:
          status === STATUS.PASSED
            ? null
            : `Partial credit: ${result.score.toFixed(4)}.`,
        trace,
      };
    }
  }

  // Defensive fallback.
  issues.push(
    makeIssue(
      'UNSCORABLE_RESULT',
      `Result for "${testCase.id}" could not be scored.`,
      { test_id: testCase.id, result },
    ),
  );
  return {
    ...base,
    status: STATUS.UNEVALUABLE,
    earned_score: 0,
    reason: 'Result could not be evaluated by the current scoring rules.',
    trace,
  };
}

/* ========================================================================== *
 * AGGREGATION
 * ========================================================================== */

function emptyAggregate() {
  return {
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    timeout: 0,
    invalid: 0,
    missing: 0,
    unevaluable: 0,
    scored_tests: 0,
    earned_score: 0,
    max_score: 0,
    score: null,
    pass_rate: null,
    partial_credit_rate: null,
    test_ids: [],
  };
}

/**
 * Determine whether a test record contributes to the denominator.
 */
function isScored(record, options) {
  if (record.status === STATUS.INVALID && options.excludeInvalidFromDenominator) {
    return false;
  }
  return SCORED_STATUSES.has(record.status);
}

function aggregateRecords(records, options) {
  const agg = emptyAggregate();
  const partialEarned = [];
  const partialMax = [];

  for (const r of records) {
    agg.total += 1;
    agg.test_ids.push(r.test_id);

    switch (r.status) {
      case STATUS.PASSED: agg.passed += 1; break;
      case STATUS.FAILED: agg.failed += 1; break;
      case STATUS.SKIPPED: agg.skipped += 1; break;
      case STATUS.TIMEOUT: agg.timeout += 1; break;
      case STATUS.INVALID: agg.invalid += 1; break;
      case STATUS.MISSING: agg.missing += 1; break;
      case STATUS.UNEVALUABLE: agg.unevaluable += 1; break;
      default: break;
    }

    if (isScored(r, options)) {
      agg.scored_tests += 1;
      agg.earned_score += r.earned_score;
      agg.max_score += r.max_score;

      if (r.scoring === 'partial') {
        partialEarned.push(r.earned_score);
        partialMax.push(r.max_score);
      }
    }
  }

  if (agg.max_score > 0) {
    agg.score = agg.earned_score / agg.max_score;
  }
  if (agg.scored_tests > 0) {
    agg.pass_rate = agg.passed / agg.scored_tests;
  }
  if (partialMax.length > 0) {
    const pm = partialMax.reduce((a, b) => a + b, 0);
    if (pm > 0) {
      agg.partial_credit_rate =
        partialEarned.reduce((a, b) => a + b, 0) / pm;
    }
  }

  // Deterministic ordering.
  agg.test_ids.sort(compareIds);
  return agg;
}

/* ========================================================================== *
 * MAIN EVALUATION
 * ========================================================================== */

/**
 * Evaluate runner outputs against test-case definitions.
 *
 * @param {Array} rawTestCases - parsed test_cases.json
 * @param {Object} rawCategories - parsed categories.json
 * @param {Object} rawRunnerOutput - parsed Python runner output
 * @param {Object} [rawOptions] - see DEFAULT_OPTIONS
 * @returns {Object} evaluation report
 */
function evaluate(rawTestCases, rawCategories, rawRunnerOutput, rawOptions) {
  const issues = [];
  const options = { ...DEFAULT_OPTIONS, ...safeObject(rawOptions) };

  /* ---------- normalise test cases ---------- */
  const rawList = safeArray(rawTestCases);
  if (rawList.length === 0) {
    issues.push(
      makeIssue('EMPTY_TEST_SUITE', 'test_cases.json contains no test cases.'),
    );
  }

  const normalisedCases = [];
  for (let i = 0; i < rawList.length; i++) {
    const tc = normaliseTestCase(rawList[i], i, issues);
    if (tc) normalisedCases.push(tc);
  }

  const { out: uniqueCases, duplicates } = uniqueBy(
    normalisedCases,
    (tc) => tc.id,
  );
  for (const d of duplicates) {
    issues.push(
      makeIssue(
        'DUPLICATE_TEST_ID',
        `Duplicate test id "${d.id}" was ignored after the first occurrence.`,
        { test_id: d.id },
      ),
    );
  }

  /* ---------- normalise categories ---------- */
  const categoryMap = normaliseCategories(rawCategories, issues);

  /* ---------- normalise runner results ---------- */
  const runner = safeObject(rawRunnerOutput);
  const rawResults = safeArray(runner.results);
  if (rawResults.length === 0 && uniqueCases.length > 0) {
    issues.push(
      makeIssue(
        'EMPTY_RUNNER_RESULTS',
        'Runner output contains no results; all tests will be treated as missing.',
      ),
    );
  }

  const normalisedResults = [];
  for (let i = 0; i < rawResults.length; i++) {
    const r = normaliseResult(rawResults[i], i, issues);
    if (r) normalisedResults.push(r);
  }

  const resultMap = new Map();
  for (const r of normalisedResults) {
    if (!resultMap.has(r.test_id)) {
      resultMap.set(r.test_id, r);
    } else {
      issues.push(
        makeIssue(
          'DUPLICATE_RUNNER_RESULT',
          `Multiple runner results for test "${r.test_id}"; first kept.`,
          { test_id: r.test_id },
        ),
      );
    }
  }

  /* ---------- warn on orphan results ---------- */
  const caseIds = new Set(uniqueCases.map((tc) => tc.id));
  for (const r of normalisedResults) {
    if (!caseIds.has(r.test_id)) {
      issues.push(
        makeIssue(
          'ORPHAN_RUNNER_RESULT',
          `Runner result for undefined test "${r.test_id}" is marked unevaluable.`,
          { test_id: r.test_id },
        ),
      );
    }
  }

  /* ---------- score each defined test case ---------- */
  const testRecords = [];
  for (const tc of uniqueCases) {
    const result = resultMap.get(tc.id);
    const record = scoreTest(tc, result, options, issues);
    testRecords.push(record);
  }

  /* ---------- include orphan results as unevaluable ---------- */
  for (const r of normalisedResults) {
    if (!caseIds.has(r.test_id)) {
      testRecords.push({
        test_id: r.test_id,
        category: '__uncategorised__',
        scoring: 'binary',
        weight: 1,
        max_score: 1,
        earned_score: 0,
        status: STATUS.UNEVALUABLE,
        reason: 'Runner result has no matching test-case definition.',
        trace: { source: 'orphan_result', runner_result: r.raw },
      });
    }
  }

  /* ---------- deterministic ordering ---------- */
  testRecords.sort((a, b) => compareIds(a.test_id, b.test_id));

  /* ---------- aggregate ---------- */
  const summary = aggregateRecords(testRecords, options);

  /* ---------- category aggregation ---------- */
  const categoryBuckets = new Map();
  for (const r of testRecords) {
    if (!categoryBuckets.has(r.category)) {
      categoryBuckets.set(r.category, []);
    }
    categoryBuckets.get(r.category).push(r);
  }

  const categories = [];
  for (const [name, records] of categoryBuckets) {
    const meta = categoryMap.get(name) || {
      name,
      description: '',
      weight: 1,
    };
    const agg = aggregateRecords(records, options);
    categories.push({
      category: name,
      description: meta.description,
      category_weight: meta.weight,
      ...agg,
    });
  }
  categories.sort((a, b) => compareIds(a.category, b.category));

  /* ---------- issue deduplication (stable) ---------- */
  const seenIssues = new Set();
  const uniqueIssues = [];
  for (const issue of issues) {
    const key = `${issue.code}::${JSON.stringify(issue.context)}`;
    if (!seenIssues.has(key)) {
      seenIssues.add(key);
      uniqueIssues.push(issue);
    }
  }
  uniqueIssues.sort((a, b) => {
    if (a.code < b.code) return -1;
    if (a.code > b.code) return 1;
    return 0;
  });

  /* ---------- final report ---------- */
  return {
    evaluation_version: EVALUATION_VERSION,
    metric_definitions_version: METRIC_DEFINITIONS_VERSION,
    metric_definitions: METRIC_DEFINITIONS,
    options,
    summary,
    categories,
    tests: testRecords,
    issues: uniqueIssues,
  };
}

/* ========================================================================== *
 * EXPORTS
 * ========================================================================== */

module.exports = {
  EVALUATION_VERSION,
  METRIC_DEFINITIONS_VERSION,
  METRIC_DEFINITIONS,
  STATUS,
  DEFAULT_OPTIONS,
  evaluate,
  // Exported for testing and custom pipelines:
  normaliseTestCase,
  normaliseCategories,
  normaliseResult,
  scoreTest,
  aggregateRecords,
};
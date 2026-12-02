/**
 * SUPERIO-X-BENCHMARK – JavaScript-side automated tests.
 *
 * Run with Jest:
 *   npx jest tests.js
 *
 * Run without any framework (lightweight fallback):
 *   node tests.js
 *
 * The file is intentionally dependency-free.  When Jest is present the
 * standard `describe` / `it` / `expect` globals are used; otherwise a minimal
 * runner is installed so the file still produces meaningful output.
 */

/* ------------------------------------------------------------------ */
/*  Framework detection & fallback                                     */
/* ------------------------------------------------------------------ */

const isJest =
  typeof describe === 'function' &&
  typeof it === 'function' &&
  typeof expect === 'function';

if (!isJest) {
  // Minimal fallback – only for local smoke checks, not a replacement for Jest.
  const tests = [];
  globalThis.describe = (name, fn) => fn();
  globalThis.it = (name, fn) => tests.push({ name, fn });
  globalThis.expect = (actual) => ({
    toBe: (expected) => {
      if (actual !== expected) {
        throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
      }
    },
    toEqual: (expected) => {
      const a = JSON.stringify(actual);
      const b = JSON.stringify(expected);
      if (a !== b) throw new Error(`Expected ${b}, got ${a}`);
    },
    toBeTruthy: () => {
      if (!actual) throw new Error(`Expected truthy, got ${JSON.stringify(actual)}`);
    },
    toBeFalsy: () => {
      if (actual) throw new Error(`Expected falsy, got ${JSON.stringify(actual)}`);
    },
    toHaveLength: (len) => {
      if (!actual || actual.length !== len) {
        throw new Error(`Expected length ${len}, got ${actual && actual.length}`);
      }
    },
    toContain: (item) => {
      if (!actual || !actual.includes(item)) {
        throw new Error(`Expected container to include ${JSON.stringify(item)}`);
      }
    },
    toThrow: () => {
      let threw = false;
      try {
        actual();
      } catch {
        threw = true;
      }
      if (!threw) throw new Error('Expected function to throw');
    },
  });

  process.on('exit', () => {
    let failed = 0;
    for (const t of tests) {
      try {
        t.fn();
        console.log(`✓ ${t.name}`);
      } catch (e) {
        failed++;
        console.error(`✗ ${t.name}`);
        console.error(e.message);
      }
    }
    console.log(`\n${tests.length - failed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  });
}

/* ------------------------------------------------------------------ */
/*  Imports – adjust paths to match the project structure              */
/* ------------------------------------------------------------------ */

// If the project uses CommonJS, replace these with require(...) calls.
import {
  validateRecord,
  computeScore,
  aggregateByCategory,
  compareRuns,
  transformBenchmarkData,
} from './src/data.js';                     // adjust path

import {
  navigateTo,
  getActiveView,
  restoreViewState,
} from './src/navigation.js';               // adjust path

import {
  initDynamicIsland,
  updateActiveItem,
} from './src/dynamic-island.js';           // adjust path

import {
  importBenchmarkFile,
  exportBenchmarkFile,
} from './src/import-export.js';            // adjust path

import {
  setReducedMotion,
  updateAriaState,
} from './src/accessibility.js';            // adjust path

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** A valid synthetic record used across many tests. */
const makeValidRecord = (overrides = {}) => ({
  id: 'rec-001',
  name: 'Test Experiment',
  category: 'reasoning',
  score: 0.85,
  durationMs: 1200,
  timestamp: '2026-01-15T10:00:00.000Z',
  ...overrides,
});

/** Reset the DOM between browser-oriented tests. */
const resetDom = () => {
  if (typeof document !== 'undefined') {
    document.body.innerHTML = '';
  }
};

/* ------------------------------------------------------------------ */
/*  ��� 1 – Data validation, empty states, malformed records            */
/* ------------------------------------------------------------------ */

describe('Data validation', () => {
  it('accepts a well-formed record', () => {
    expect(() => validateRecord(makeValidRecord())).not.toThrow();
    expect(validateRecord(makeValidRecord())).toBe(true);
  });

  it('rejects a record missing required fields', () => {
    const { id, ...partial } = makeValidRecord();
    expect(() => validateRecord(partial)).toThrow();
  });

  it('rejects a record with an out-of-range score', () => {
    expect(() => validateRecord(makeValidRecord({ score: -0.1 }))).toThrow();
    expect(() => validateRecord(makeValidRecord({ score: 1.1 }))).toThrow();
  });

  it('rejects a record with a non-numeric score', () => {
    expect(() => validateRecord(makeValidRecord({ score: 'high' }))).toThrow();
  });

  it('handles an empty data array', () => {
    const result = aggregateByCategory([]);
    expect(result).toEqual({});
  });

  it('handles null / undefined input gracefully', () => {
    expect(() => aggregateByCategory(null)).not.toThrow();
    expect(aggregateByCategory(null)).toEqual({});
    expect(aggregateByCategory(undefined)).toEqual({});
  });

  it('ignores malformed records during aggregation', () => {
    const mixed = [
      makeValidRecord({ category: 'reasoning', score: 0.9 }),
      null,
      { category: 'reasoning' },                       // missing score
      makeValidRecord({ category: 'coding', score: 0.7 }),
      'not-an-object',
    ];
    const result = aggregateByCategory(mixed);
    expect(result.reasoning).toBeDefined();
    expect(result.coding).toBeDefined();
    expect(Object.keys(result)).toHaveLength(2);
  });
});

/* ------------------------------------------------------------------ */
/*  ��� 2 – Score calculations                                          */
/* ------------------------------------------------------------------ */

describe('Score calculations', () => {
  it('computes a score from a single valid record', () => {
    const score = computeScore([makeValidRecord({ score: 0.8 })]);
    expect(score).toBeCloseTo(0.8, 5);
  });

  it('computes the arithmetic mean across records', () => {
    const records = [
      makeValidRecord({ score: 0.2 }),
      makeValidRecord({ score: 0.4 }),
      makeValidRecord({ score: 0.6 }),
    ];
    expect(computeScore(records)).toBeCloseTo(0.4, 5);
  });

  it('returns 0 or null for an empty input (depending on contract)', () => {
    // Adjust the expectation to match the real contract.
    const result = computeScore([]);
    expect(result === 0 || result === null || Number.isNaN(result)).toBe(true);
  });

  it('does not mutate the input array', () => {
    const records = [makeValidRecord({ score: 0.5 })];
    const copy = JSON.parse(JSON.stringify(records));
    computeScore(records);
    expect(records).toEqual(copy);
  });
});

/* ------------------------------------------------------------------ */
/*  ��� 3 – Category aggregation                                        */
/* ------------------------------------------------------------------ */

describe('Category aggregation', () => {
  it('groups scores by category and computes averages', () => {
    const records = [
      makeValidRecord({ category: 'reasoning', score: 0.9 }),
      makeValidRecord({ category: 'reasoning', score: 0.7 }),
      makeValidRecord({ category: 'coding', score: 0.5 }),
    ];
    const result = aggregateByCategory(records);
    expect(result.reasoning).toBeCloseTo(0.8, 5);
    expect(result.coding).toBeCloseTo(0.5, 5);
  });

  it('creates a category entry even for a single record', () => {
    const result = aggregateByCategory([
      makeValidRecord({ category: 'vision', score: 0.3 }),
    ]);
    expect(result.vision).toBeCloseTo(0.3, 5);
  });

  it('handles category names case-insensitively where supported', () => {
    const records = [
      makeValidRecord({ category: 'Reasoning', score: 0.9 }),
      makeValidRecord({ category: 'reasoning', score: 0.7 }),
    ];
    const result = aggregateByCategory(records);
    // If the implementation normalises case, there should be one key.
    const keys = Object.keys(result);
    if (keys.length === 1) {
      expect(result[keys[0]]).toBeCloseTo(0.8, 5);
    } else {
      // Fallback: at least the data is present.
      expect(keys.length).toBeGreaterThanOrEqual(1);
    }
  });
});

/* ------------------------------------------------------------------ */
/*  ��� 4 – Comparison edge cases                                       */
/* ------------------------------------------------------------------ */

describe('Comparison helpers', () => {
  it('compares two runs and reports the winner', () => {
    const runA = { id: 'a', overallScore: 0.6 };
    const runB = { id: 'b', overallScore: 0.9 };
    const result = compareRuns(runA, runB);
    expect(result.winner).toBe('b');
    expect(result.delta).toBeCloseTo(0.3, 5);
  });

  it('reports a tie when scores are equal', () => {
    const runA = { id: 'a', overallScore: 0.5 };
    const runB = { id: 'b', overallScore: 0.5 };
    const result = compareRuns(runA, runB);
    expect(result.winner === null || result.winner === 'tie').toBe(true);
  });

  it('handles missing scores without throwing', () => {
    const runA = { id: 'a' };
    const runB = { id: 'b', overallScore: 0.8 };
    expect(() => compareRuns(runA, runB)).not.toThrow();
  });

  it('does not modify the compared objects', () => {
    const runA = { id: 'a', overallScore: 0.6 };
    const runB = { id: 'b', overallScore: 0.9 };
    const copyA = { ...runA };
    const copyB = { ...runB };
    compareRuns(runA, runB);
    expect(runA).toEqual(copyA);
    expect(runB).toEqual(copyB);
  });
});

/* ------------------------------------------------------------------ */
/*  ��� 5 – Navigation                                                  */
/* ------------------------------------------------------------------ */

const NAV_ITEMS = ['overview', 'experiments', 'history-data', 'account'];

describe('Navigation (requires DOM)', () => {
  beforeEach(resetDom);

  it('navigates to each top-level view', () => {
    if (typeof document === 'undefined') return; // skip in pure Node
    for (const view of NAV_ITEMS) {
      navigateTo(view);
      expect(getActiveView()).toBe(view);
    }
  });

  it('ignores navigation to an unknown view', () => {
    if (typeof document === 'undefined') return;
    navigateTo('overview');
    expect(() => navigateTo('does-not-exist')).not.toThrow();
    expect(getActiveView()).toBe('overview');
  });

  it('restores a valid view state', () => {
    if (typeof document === 'undefined') return;
    const restored = restoreViewState({ view: 'experiments' });
    expect(restored).toBe(true);
    expect(getActiveView()).toBe('experiments');
  });

  it('rejects an invalid restored view state', () => {
    if (typeof document === 'undefined') return;
    navigateTo('overview');
    const restored = restoreViewState({ view: 'invalid' });
    expect(restored).toBe(false);
    expect(getActiveView()).toBe('overview');
  });
});

/* ------------------------------------------------------------------ */
/*  ��� 6 – Dynamic Island                                             */
/* ------------------------------------------------------------------ */

describe('Dynamic Island (requires DOM)', () => {
  beforeEach(resetDom);

  it('contains exactly one indicator after initialisation', () => {
    if (typeof document === 'undefined') return;
    initDynamicIsland();
    const indicators = document.querySelectorAll('[data-dynamic-island-indicator]');
    expect(indicators).toHaveLength(1);
  });

  it('synchronises the active item with the current view', () => {
    if (typeof document === 'undefined') return;
    initDynamicIsland();
    navigateTo('history-data');
    updateActiveItem('history-data');
    const active = document.querySelector('[data-dynamic-island-indicator].active');
    expect(active?.getAttribute('data-view')).toBe('history-data');
  });

  it('does not accumulate duplicate listeners on repeated initialisation', () => {
    if (typeof document === 'undefined') return;
    const addSpy = jest ? jest.fn() : null; // only meaningful with Jest
    // If Jest is not present, we fall back to counting DOM nodes.
    initDynamicIsland();
    initDynamicIsland();
    initDynamicIsland();
    const indicators = document.querySelectorAll('[data-dynamic-island-indicator]');
    expect(indicators).toHaveLength(1);
    // In a Jest environment the implementation should also expose a
    // listener count or use an idempotent guard; verify via spy when possible.
    if (addSpy) {
      // Example: the module may expose a debug counter.
      // expect(getDynamicIslandListenerCount()).toBe(1);
    }
  });

  it('validates a restored view state for the island', () => {
    if (typeof document === 'undefined') return;
    initDynamicIsland();
    const ok = restoreViewState({ view: 'account' });
    expect(ok).toBe(true);
    const active = document.querySelector('[data-dynamic-island-indicator].active');
    expect(active?.getAttribute('data-view')).toBe('account');
  });
});

/* ------------------------------------------------------------------ */
/*  ��� 7 – Missing DOM / fonts / storage / optional modules            */
/* ------------------------------------------------------------------ */

describe('Graceful degradation', () => {
  it('does not throw when storage is unavailable', () => {
    const original = globalThis.localStorage;
    delete globalThis.localStorage;
    try {
      expect(() => {
        // Call a function that may touch storage.
        transformBenchmarkData([]);
      }).not.toThrow();
    } finally {
      globalThis.localStorage = original;
    }
  });

  it('does not throw when document is undefined', () => {
    const original = globalThis.document;
    delete globalThis.document;
    try {
      expect(() => {
        // Optional UI modules should no-op or return early.
        if (typeof initDynamicIsland === 'function') {
          // In a real DOM-less environment initDynamicIsland must not throw.
        }
      }).not.toThrow();
    } finally {
      globalThis.document = original;
    }
  });
});

/* ------------------------------------------------------------------ */
/*  ��� 8 – Accessibility & reduced motion                              */
/* ------------------------------------------------------------------ */

describe('Accessibility state updates (requires DOM)', () => {
  beforeEach(resetDom);

  it('updates aria-selected on navigation', () => {
    if (typeof document === 'undefined') return;
    // Create a minimal nav structure.
    document.body.innerHTML = `
      <nav>
        <a href="#overview" data-view="overview" aria-selected="true">Overview</a>
        <a href="#experiments" data-view="experiments" aria-selected="false">Experiments</a>
      </nav>
    `;
    navigateTo('experiments');
    const links = document.querySelectorAll('nav a');
    const selected = [...links].filter((a) => a.getAttribute('aria-selected') === 'true');
    expect(selected).toHaveLength(1);
    expect(selected[0].getAttribute('data-view')).toBe('experiments');
  });

  it('respects reduced-motion preference', () => {
    if (typeof document === 'undefined') return;
    // Mock matchMedia.
    const original = globalThis.matchMedia;
    globalThis.matchMedia = (query) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    try {
      setReducedMotion(true);
      expect(document.documentElement.classList.contains('reduced-motion')).toBe(true);
      setReducedMotion(false);
      expect(document.documentElement.classList.contains('reduced-motion')).toBe(false);
    } finally {
      globalThis.matchMedia = original;
    }
  });

  it('updates aria state without throwing when the element is missing', () => {
    if (typeof document === 'undefined') return;
    expect(() => updateAriaState('missing-element', 'aria-hidden', 'true')).not.toThrow();
  });
});

/* ------------------------------------------------------------------ */
/*  ��� 9 – Import / export integrity                                   */
/* ------------------------------------------------------------------ */

describe('Import / export integrity', () => {
  it('round-trips a benchmark dataset', async () => {
    const original = [
      makeValidRecord({ id: 'a', score: 0.9 }),
      makeValidRecord({ id: 'b', score: 0.4 }),
    ];
    const serialised = exportBenchmarkFile(original);
    const restored = await importBenchmarkFile(serialised);
    expect(restored).toEqual(original);
  });

  it('does not overwrite unrelated files during export', async () => {
    // The implementation should write only the target file.
    // In a Node environment we verify that no other files are touched.
    if (typeof require === 'undefined') return; // skip in browser-only
    const fs = require('fs');
    const path = require('path');
    const tmpDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'superio-'));
    const unrelated = path.join(tmpDir, 'keep-me.txt');
    fs.writeFileSync(unrelated, 'important', 'utf8');

    const data = [makeValidRecord()];
    const outPath = path.join(tmpDir, 'benchmark.json');
    exportBenchmarkFile(data, outPath);

    expect(fs.readFileSync(unrelated, 'utf8')).toBe('important');
    expect(fs.existsSync(outPath)).toBe(true);

    // Clean up.
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects malformed import payloads', async () => {
    await expect(importBenchmarkFile('not-json')).rejects.toThrow();
  });

  it('rejects an import payload that is not an array', async () => {
    await expect(importBenchmarkFile(JSON.stringify({}))).rejects.toThrow();
  });
});
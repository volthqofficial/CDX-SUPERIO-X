/**
 * comparison.js — SUPERIO-X-BENCHMARK experiment comparison system
 *
 * Contract (inspect / replace with actual registry schema):
 *   RunRecord {
 *     runId: string,
 *     experimentId: string,
 *     candidate: { name, version?, algorithm?, model? },
 *     testSuite: { id, version },
 *     dataset: { id, version, checksum? },
 *     evaluationVersion: string,
 *     schemaVersion: string,
 *     provenance: { source: "local" | "imported", importedAt?, originalPath? },
 *     metrics: Record<string, MetricValue | null>,
 *     categories?: Record<string, Record<string, MetricValue | null>>
 *   }
 *   MetricValue {
 *     value: number,
 *     unit: string,
 *     direction: "higher" | "lower",
 *     derived: boolean,
 *     raw?: unknown,
 *     formula?: string
 *   }
 *
 * All functions are pure unless they receive a DOM container.
 * Source run objects are never mutated.
 */

(function (global) {
  "use strict";

  /* ------------------------------------------------------------------ *
   * 1. Constants / contract                                            *
   * ------------------------------------------------------------------ */

  const CONTRACT = Object.freeze({
    requiredRunFields: [
      "runId",
      "experimentId",
      "testSuite",
      "dataset",
      "evaluationVersion",
      "schemaVersion",
      "metrics",
    ],
    identityFields: ["runId", "experimentId"],
    compatibilityFields: [
      "testSuite.id",
      "testSuite.version",
      "dataset.id",
      "dataset.version",
      "dataset.checksum",
      "evaluationVersion",
      "schemaVersion",
    ],
    /** Metrics that are commonly present but optional. */
    knownMetricKeys: [
      "overall",
      "accuracy",
      "latency",
      "resource",
      "throughput",
      "cost",
    ],
  });

  const UNAVAILABLE = Symbol("unavailable");

  /* ------------------------------------------------------------------ *
   * 2. Utilities                                                       *
   * ------------------------------------------------------------------ */

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function getPath(obj, path) {
    return path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), obj);
  }

  function deepClone(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function deepFreeze(value) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      Object.freeze(value);
      Object.getOwnPropertyNames(value).forEach((key) => deepFreeze(value[key]));
    }
    return value;
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatNumber(value, unit, derived) {
    if (value === UNAVAILABLE || value == null || Number.isNaN(value)) return "Unavailable";
    let formatted;
    if (unit === "%" || unit === "ratio") {
      const pct = unit === "%" ? value : value * 100;
      formatted = `${pct.toFixed(2)} %`;
    } else if (unit === "ms" || unit === "s") {
      formatted = `${value.toFixed(1)} ${unit}`;
    } else {
      formatted = `${value.toFixed(3)} ${unit || ""}`.trim();
    }
    return derived ? `${formatted} (derived)` : formatted;
  }

  function formatDelta(absDelta, relDelta, unit, higherIsBetter) {
    if (absDelta === UNAVAILABLE || absDelta == null) return "—";
    const sign = absDelta > 0 ? "+" : "";
    const absText =
      unit === "%" || unit === "ratio"
        ? `${sign}${(absDelta * 100).toFixed(2)} pp`
        : `${sign}${absDelta.toFixed(3)} ${unit || ""}`.trim();
    const relText =
      relDelta === UNAVAILABLE || relDelta == null
        ? "—"
        : `${relDelta > 0 ? "+" : ""}${(relDelta * 100).toFixed(2)} %`;
    const favourable =
      higherIsBetter == null ? "" : (absDelta > 0) === higherIsBetter ? " ✓" : " ✗";
    return `${absText} (${relText})${favourable}`;
  }

  /* ------------------------------------------------------------------ *
   * 3. Schema inspection & validation                                  *
   * ------------------------------------------------------------------ */

  /**
   * Inspects a sample run and returns a structured report.
   * Does not throw on missing fields; use validateRun for strict checks.
   */
  function inspectSchema(sampleRun) {
    const report = {
      ok: true,
      missing: [],
      warnings: [],
      metricKeys: [],
      categoryKeys: [],
    };
    if (!isPlainObject(sampleRun)) {
      report.ok = false;
      report.missing.push("(root)");
      return report;
    }
    for (const field of CONTRACT.requiredRunFields) {
      if (!(field in sampleRun)) {
        report.ok = false;
        report.missing.push(field);
      }
    }
    if (isPlainObject(sampleRun.metrics)) {
      report.metricKeys = Object.keys(sampleRun.metrics);
    }
    if (isPlainObject(sampleRun.categories)) {
      report.categoryKeys = Object.keys(sampleRun.categories);
    }
    if (sampleRun.schemaVersion && sampleRun.schemaVersion !== "1.0") {
      report.warnings.push(
        `Schema version "${sampleRun.schemaVersion}" differs from expected "1.0"; comparison may be limited.`
      );
    }
    return report;
  }

  function validateRun(run) {
    const schema = inspectSchema(run);
    if (!schema.ok) {
      throw new ComparisonError(
        "INVALID_RUN",
        `Run is missing required fields: ${schema.missing.join(", ")}`
      );
    }
    return run;
  }

  /* ------------------------------------------------------------------ *
   * 4. Candidate selection & identity                                  *
   * ------------------------------------------------------------------ */

  /**
   * Returns comparison candidates from a registry/history store.
   * The caller supplies an array of run records.
   */
  function getComparisonCandidates(runs, filter) {
    const f = filter || {};
    return runs.filter((run) => {
      if (!isPlainObject(run)) return false;
      if (f.testSuiteId && getPath(run, "testSuite.id") !== f.testSuiteId) return false;
      if (f.datasetId && getPath(run, "dataset.id") !== f.datasetId) return false;
      if (f.experimentId && run.experimentId !== f.experimentId) return false;
      return true;
    });
  }

  /**
   * Validates that the selected runs are distinct and have stable identities.
   * Returns { ok, errors, warnings }.
   */
  function validateSelectionIdentities(runs) {
    const errors = [];
    const warnings = [];
    if (!Array.isArray(runs) || runs.length < 2) {
      errors.push("At least two runs are required for comparison.");
      return { ok: false, errors, warnings };
    }
    const seen = new Map();
    for (const run of runs) {
      if (!isPlainObject(run)) {
        errors.push("Selection contains a non-object entry.");
        continue;
      }
      const identity = run.runId || run.experimentId;
      if (!identity) {
        errors.push("A selected run has no runId or experimentId; identity cannot be established.");
        continue;
      }
      if (seen.has(identity)) {
        errors.push(`Duplicate identity "${identity}" in selection.`);
      } else {
        seen.set(identity, true);
      }
      if (!run.provenance || !run.provenance.source) {
        warnings.push(
          `Run "${identity}" has no provenance.source; provenance integrity cannot be confirmed.`
        );
      }
    }
    return { ok: errors.length === 0, errors, warnings };
  }

  /* ------------------------------------------------------------------ *
   * 5. Compatibility rules                                            *
   * ------------------------------------------------------------------ */

  const COMPATIBILITY_RULES = Object.freeze({
    /**
     * Same test suite id and version.
     * Same dataset id and version; if checksums exist they must match.
     * Same evaluation version.
     * Same schema version.
     * Metric definitions must have the same unit and direction for shared keys.
     */
    requireSame: [
      "testSuite.id",
      "testSuite.version",
      "dataset.id",
      "dataset.version",
      "evaluationVersion",
      "schemaVersion",
    ],
    requireChecksumMatch: true,
    checkMetricDefinitions: true,
  });

  function checkMetricCompatibility(runs, metricDefs) {
    const errors = [];
    const warnings = [];
    const metricKeys = new Set();
    for (const run of runs) {
      if (isPlainObject(run.metrics)) Object.keys(run.metrics).forEach((k) => metricKeys.add(k));
    }
    for (const key of metricKeys) {
      const present = runs.filter((r) => isPlainObject(r.metrics) && r.metrics[key] != null);
      if (present.length < runs.length) {
        // A metric missing in some runs is not a compatibility error, but it must be shown as unavailable.
        continue;
      }
      const defs = present.map((r) => r.metrics[key]);
      const units = new Set(defs.map((d) => (d && d.unit) || ""));
      const directions = new Set(defs.map((d) => (d && d.direction) || ""));
      if (units.size > 1) {
        errors.push(`Metric "${key}" has inconsistent units: ${[...units].join(", ")}.`);
      }
      if (directions.size > 1) {
        errors.push(
          `Metric "${key}" has inconsistent direction (higher/lower is better).`
        );
      }
      if (metricDefs && metricDefs[key]) {
        const expected = metricDefs[key];
        for (const d of defs) {
          if (d && expected.unit && d.unit !== expected.unit) {
            errors.push(
              `Metric "${key}" unit "${d.unit}" does not match evaluation definition "${expected.unit}".`
            );
          }
        }
      }
    }
    return { ok: errors.length === 0, errors, warnings };
  }

  /**
   * Full compatibility check for a set of runs.
   * Returns { compatible, errors, warnings, missingFields }.
   */
  function checkCompatibility(runs, options) {
    const opts = options || {};
    const errors = [];
    const warnings = [];
    const missingFields = [];

    if (!Array.isArray(runs) || runs.length < 2) {
      return {
        compatible: false,
        errors: ["At least two runs are required."],
        warnings,
        missingFields,
      };
    }

    const first = runs[0];
    for (const path of COMPATIBILITY_RULES.requireSame) {
      const firstVal = getPath(first, path);
      if (firstVal == null) {
        missingFields.push(path);
        continue;
      }
      for (let i = 1; i < runs.length; i++) {
        const val = getPath(runs[i], path);
        if (val == null) {
          missingFields.push(`${path} (run ${i + 1})`);
        } else if (String(val) !== String(firstVal)) {
          errors.push(
            `Incompatible ${path}: "${val}" (run ${i + 1}) ≠ "${firstVal}" (run 1).`
          );
        }
      }
    }

    if (COMPATIBILITY_RULES.requireChecksumMatch) {
      const firstChecksum = getPath(first, "dataset.checksum");
      if (firstChecksum) {
        for (let i = 1; i < runs.length; i++) {
          const cs = getPath(runs[i], "dataset.checksum");
          if (cs && cs !== firstChecksum) {
            errors.push(
              `Dataset checksum mismatch between run 1 and run ${i + 1}; the datasets are not the same version.`
            );
          }
        }
      }
    }

    if (COMPATIBILITY_RULES.checkMetricDefinitions && opts.metricDefinitions) {
      const metricCheck = checkMetricCompatibility(runs, opts.metricDefinitions);
      errors.push(...metricCheck.errors);
      warnings.push(...metricCheck.warnings);
    }

    if (missingFields.length) {
      warnings.push(
        `Some compatibility fields are missing and could not be verified: ${missingFields.join(", ")}.`
      );
    }

    return {
      compatible: errors.length === 0,
      errors,
      warnings,
      missingFields,
    };
  }

  /* ------------------------------------------------------------------ *
   * 6. Comparison computation                                         *
   * ------------------------------------------------------------------ */

  function compareMetricValues(values, direction) {
    const baseline = values[0];
    if (baseline == null) return values.map(() => ({ value: UNAVAILABLE, delta: UNAVAILABLE, relative: UNAVAILABLE }));
    const results = [{ value: baseline.value, delta: 0, relative: 0 }];
    for (let i = 1; i < values.length; i++) {
      const candidate = values[i];
      if (candidate == null || baseline.value == null || candidate.value == null) {
        results.push({ value: candidate ? candidate.value : UNAVAILABLE, delta: UNAVAILABLE, relative: UNAVAILABLE });
        continue;
      }
      const delta = candidate.value - baseline.value;
      let relative = UNAVAILABLE;
      if (baseline.value !== 0) {
        relative = delta / Math.abs(baseline.value);
      } else if (delta === 0) {
        relative = 0;
      }
      results.push({
        value: candidate.value,
        delta,
        relative,
        direction,
        higherIsBetter: direction === "higher",
      });
    }
    return results;
  }

  /**
   * Compares a list of runs.
   * Runs[0] is the baseline.
   * Returns a structured comparison result.
   * Does not throw for incompatible runs; inspect result.compatibility.
   */
  function compareRuns(runs, options) {
    const opts = options || {};
    if (!Array.isArray(runs) || runs.length < 2) {
      return {
        ok: false,
        compatibility: { compatible: false, errors: ["At least two runs are required."] },
        runs: [],
      };
    }

    const compatibility = checkCompatibility(runs, opts);
    const cloned = runs.map((r) => deepFreeze(deepClone(r)));

    // Overall metrics
    const metricKeys = new Set();
    for (const run of cloned) {
      if (isPlainObject(run.metrics)) Object.keys(run.metrics).forEach((k) => metricKeys.add(k));
    }

    const overall = {};
    for (const key of metricKeys) {
      const defs = cloned.map((r) => (isPlainObject(r.metrics) ? r.metrics[key] : null));
      const direction = defs.find((d) => d && d.direction)?.direction || null;
      overall[key] = {
        metricKey: key,
        unit: defs.find((d) => d && d.unit)?.unit || "",
        derived: defs.some((d) => d && d.derived),
        perRun: compareMetricValues(defs, direction),
      };
    }

    // Category-level metrics
    const categoryKeys = new Set();
    for (const run of cloned) {
      if (isPlainObject(run.categories)) Object.keys(run.categories).forEach((k) => categoryKeys.add(k));
    }
    const categories = {};
    for (const cat of categoryKeys) {
      const catMetricKeys = new Set();
      for (const run of cloned) {
        const catObj = isPlainObject(run.categories) ? run.categories[cat] : null;
        if (isPlainObject(catObj)) Object.keys(catObj).forEach((k) => catMetricKeys.add(k));
      }
      categories[cat] = {};
      for (const mKey of catMetricKeys) {
        const defs = cloned.map((r) => {
          const catObj = isPlainObject(r.categories) ? r.categories[cat] : null;
          return catObj && isPlainObject(catObj) ? catObj[mKey] : null;
        });
        const direction = defs.find((d) => d && d.direction)?.direction || null;
        categories[cat][mKey] = {
          metricKey: mKey,
          unit: defs.find((d) => d && d.unit)?.unit || "",
          derived: defs.some((d) => d && d.derived),
          perRun: compareMetricValues(defs, direction),
        };
      }
    }

    return {
      ok: true,
      baseline: cloned[0].runId,
      compatibility,
      runs: cloned.map((r) => ({
        runId: r.runId,
        candidate: r.candidate,
        provenance: r.provenance,
        testSuite: r.testSuite,
        dataset: r.dataset,
        evaluationVersion: r.evaluationVersion,
      })),
      overall,
      categories,
      missingMetrics: detectMissingMetrics(cloned, metricKeys),
    };
  }

  function detectMissingMetrics(runs, metricKeys) {
    const missing = [];
    for (const key of metricKeys) {
      if (runs.some((r) => !isPlainObject(r.metrics) || r.metrics[key] == null)) {
        missing.push(key);
      }
    }
    return missing;
  }

  /* ------------------------------------------------------------------ *
   * 7. UI state rendering                                             *
   * ------------------------------------------------------------------ */

  const STATE = Object.freeze({
    EMPTY: "empty",
    LOADING: "loading",
    ERROR: "error",
    INCOMPATIBLE: "incompatible",
    READY: "ready",
  });

  function renderState(container, state, payload) {
    if (!container) return;
    const safe = (s) => escapeHtml(s);
    let html = "";
    switch (state) {
      case STATE.EMPTY:
        html = `
          <div class="cmp-state cmp-empty" role="status">
            <p>No runs selected for comparison.</p>
            <p>Choose two or more runs from the experiment registry or history.</p>
          </div>`;
        break;
      case STATE.LOADING:
        html = `
          <div class="cmp-state cmp-loading" role="status" aria-live="polite">
            <p>Loading comparison data…</p>
          </div>`;
        break;
      case STATE.ERROR:
        html = `
          <div class="cmp-state cmp-error" role="alert">
            <p>${safe(payload && payload.message ? payload.message : "Unable to load comparison.")}</p>
          </div>`;
        break;
      case STATE.INCOMPATIBLE:
        html = `
          <div class="cmp-state cmp-incompatible" role="alert">
            <p>These runs are not compatible for a valid comparison.</p>
            <ul>${(payload && payload.errors ? payload.errors : [])
              .map((e) => `<li>${safe(e)}</li>`)
              .join("")}</ul>
            ${(payload && payload.warnings && payload.warnings.length)
              ? `<p class="cmp-warning">Warnings:</p><ul>${payload.warnings.map((w) => `<li>${safe(w)}</li>`).join("")}</ul>`
              : ""}
          </div>`;
        break;
      default:
        html = "";
    }
    container.innerHTML = html;
  }

  function renderComparisonTable(container, comparison) {
    if (!container || !comparison.ok) return;
    const runs = comparison.runs;
    const headerCells = runs
      .map(
        (r, i) =>
          `<th scope="col">${escapeHtml(r.candidate?.name || r.runId)}${i === 0 ? " (baseline)" : ""}</th>`
      )
      .join("");

    const metricRows = Object.values(comparison.overall)
      .map((m) => {
        const cells = m.perRun
          .map((p, i) => {
            if (i === 0) {
              return `<td>${escapeHtml(formatNumber(p.value, m.unit, m.derived))}</td>`;
            }
            return `<td>${escapeHtml(formatNumber(p.value, m.unit, m.derived))}<br><small>${escapeHtml(
              formatDelta(p.delta, p.relative, m.unit, p.higherIsBetter)
            )}</small></td>`;
          })
          .join("");
        return `<tr><th scope="row">${escapeHtml(m.metricKey)}</th>${cells}</tr>`;
      })
      .join("");

    const categorySections = Object.entries(comparison.categories)
      .map(([cat, metrics]) => {
        const rows = Object.entries(metrics)
          .map(([mKey, m]) => {
            const cells = m.perRun
              .map((p, i) => {
                if (i === 0) {
                  return `<td>${escapeHtml(formatNumber(p.value, m.unit, m.derived))}</td>`;
                }
                return `<td>${escapeHtml(formatNumber(p.value, m.unit, m.derived))}<br><small>${escapeHtml(
                  formatDelta(p.delta, p.relative, m.unit, p.higherIsBetter)
                )}</small></td>`;
              })
              .join("");
            return `<tr><th scope="row">${escapeHtml(mKey)}</th>${cells}</tr>`;
          })
          .join("");
        return `
          <h3>${escapeHtml(cat)}</h3>
          <div class="superio-table-wrap" role="region" tabindex="0" aria-label="${escapeHtml(cat)} comparison table">
            <table class="cmp-table">
              <thead><tr><th scope="col">Metric</th>${headerCells}</tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>`;
      })
      .join("");

    container.innerHTML = `
      <div class="cmp-result" aria-live="polite">
        ${comparison.compatibility.warnings.length
          ? `<div class="cmp-warning" role="note"><p>Compatibility warnings:</p><ul>${comparison.compatibility.warnings
              .map((w) => `<li>${escapeHtml(w)}</li>`)
              .join("")}</ul></div>`
          : ""}
        <h2>Overall metrics</h2>
        <div class="superio-table-wrap" role="region" tabindex="0" aria-label="Overall metrics comparison table">
          <table class="cmp-table">
            <thead><tr><th scope="col">Metric</th>${headerCells}</tr></thead>
            <tbody>${metricRows}</tbody>
          </table>
        </div>
        ${comparison.missingMetrics.length
          ? `<p class="cmp-missing">Unavailable in one or more runs: ${comparison.missingMetrics
              .map((m) => escapeHtml(m))
              .join(", ")}. These are shown as “Unavailable” and are not estimated.</p>`
          : ""}
        ${categorySections ? `<h2>Category performance</h2>${categorySections}` : ""}
        <p class="cmp-provenance">
          Baseline provenance: ${escapeHtml(
            comparison.runs[0].provenance?.source || "unknown"
          )}${comparison.runs[0].provenance?.importedAt ? ` (imported ${escapeHtml(comparison.runs[0].provenance.importedAt)})` : ""}
        </p>
      </div>`;

    // Optional chart integration
    if (global.Charts && typeof global.Charts.renderMetricComparisonChart === "function") {
      try {
        global.Charts.renderMetricComparisonChart(container, comparison);
      } catch (e) {
        // Chart failure must not break the tabular comparison.
        console.warn("[comparison] chart rendering failed", e);
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * 8. Controller / mount                                              *
   * ------------------------------------------------------------------ */

  class ComparisonError extends Error {
    constructor(code, message) {
      super(message);
      this.name = "ComparisonError";
      this.code = code;
    }
  }

  class ComparisonController {
    /**
     * @param {HTMLElement} container
     * @param {object} deps
     *   deps.getRuns: () => Promise<RunRecord[]> | RunRecord[]
     *   deps.getMetricDefinitions: (testSuiteId) => Promise<object> | object
     *   deps.history: optional History adapter
     *   deps.evaluation: optional Evaluation adapter
     */
    constructor(container, deps) {
      this.container = container;
      this.deps = deps || {};
      this.state = STATE.EMPTY;
      this.selection = [];
      this._abort = new AbortController();
      this._bound = false;
      this._mount();
    }

    async _mount() {
      if (!this.container) return;
      this._renderCurrentState();
      await this.loadCandidates();
    }

    async loadCandidates() {
      this.setState(STATE.LOADING);
      try {
        let runs;
        if (typeof this.deps.getRuns === "function") {
          runs = await this.deps.getRuns();
        } else if (this.deps.history && typeof this.deps.history.list === "function") {
          runs = await this.deps.history.list();
        } else {
          runs = [];
        }
        this.candidates = Array.isArray(runs) ? runs : [];
        if (!this.candidates.length) {
          this.setState(STATE.EMPTY);
        } else {
          this.setState(STATE.EMPTY); // wait for selection
          this._renderSelector();
        }
      } catch (e) {
        this.setState(STATE.ERROR, { message: e.message || "Failed to load candidates." });
      }
    }

    _renderSelector() {
      if (!this.container) return;
      const existing = this.container.querySelector(".cmp-selector");
      if (existing) existing.remove();
      const selector = document.createElement("div");
      selector.className = "cmp-selector";
      selector.innerHTML = `
        <fieldset>
          <legend>Select runs to compare</legend>
          ${this.candidates
            .map(
              (r, i) => `
            <label>
              <input type="checkbox" value="${escapeHtml(r.runId)}" data-index="${i}">
              ${escapeHtml(r.candidate?.name || r.runId)}
              <small>${escapeHtml(r.testSuite?.id || "?")} / ${escapeHtml(r.dataset?.id || "?")}</small>
            </label>`
            )
            .join("")}
        </fieldset>
        <button type="button" class="cmp-run-btn" disabled>Compare selected</button>
      `;
      this.container.prepend(selector);

      // Event delegation with namespace to avoid duplicate listeners.
      selector.addEventListener(
        "change",
        (e) => {
          if (e.target.matches('input[type="checkbox"]')) {
            const checked = [...selector.querySelectorAll('input:checked')].map((el) =>
              Number(el.dataset.index)
            );
            this.selection = checked.map((i) => this.candidates[i]);
            const btn = selector.querySelector(".cmp-run-btn");
            btn.disabled = checked.length < 2;
          }
        },
        { signal: this._abort.signal }
      );

      selector.querySelector(".cmp-run-btn").addEventListener(
        "click",
        () => this.runComparison(),
        { signal: this._abort.signal }
      );
    }

    async runComparison() {
      if (this.selection.length < 2) return;
      this.setState(STATE.LOADING);

      const identityCheck = validateSelectionIdentities(this.selection);
      if (!identityCheck.ok) {
        this.setState(STATE.INCOMPATIBLE, { errors: identityCheck.errors, warnings: identityCheck.warnings });
        return;
      }

      let metricDefs = null;
      if (typeof this.deps.getMetricDefinitions === "function") {
        try {
          metricDefs = await this.deps.getMetricDefinitions(
            this.selection[0].testSuite?.id
          );
        } catch (e) {
          console.warn("[comparison] metric definitions unavailable", e);
        }
      }

      let comparison;
      try {
        comparison = compareRuns(this.selection, { metricDefinitions: metricDefs });
      } catch (e) {
        this.setState(STATE.ERROR, { message: e.message });
        return;
      }

      if (!comparison.compatibility.compatible) {
        this.setState(STATE.INCOMPATIBLE, {
          errors: comparison.compatibility.errors,
          warnings: comparison.compatibility.warnings,
        });
        return;
      }

      this.setState(STATE.READY);
      renderComparisonTable(this.container, comparison);

      // Notify History / Evaluation adapters without mutating stored data.
      if (this.deps.history && typeof this.deps.history.recordComparisonView === "function") {
        try {
          this.deps.history.recordComparisonView({
            baseline: comparison.baseline,
            runIds: comparison.runs.map((r) => r.runId),
            at: new Date().toISOString(),
          });
        } catch (e) {
          console.warn("[comparison] history adapter failed", e);
        }
      }
    }

    setState(state, payload) {
      this.state = state;
      if (state !== STATE.READY) {
        renderState(this.container, state, payload);
      }
    }

    _renderCurrentState() {
      renderState(this.container, this.state);
    }

    destroy() {
      this._abort.abort();
      if (this.container) this.container.innerHTML = "";
    }
  }

  /* ------------------------------------------------------------------ *
   * 9. Public API                                                      *
   * ------------------------------------------------------------------ */

  const Comparison = {
    CONTRACT,
    COMPATIBILITY_RULES,
    STATE,
    UNAVAILABLE,
    inspectSchema,
    validateRun,
    getComparisonCandidates,
    validateSelectionIdentities,
    checkCompatibility,
    compareRuns,
    renderState,
    ComparisonController,
    ComparisonError,
    mount(container, deps) {
      return new ComparisonController(container, deps);
    },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = Comparison;
  } else {
    global.Comparison = Comparison;
  }
})(typeof window !== "undefined" ? window : globalThis);
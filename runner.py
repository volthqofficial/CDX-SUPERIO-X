#!/usr/bin/env python3
"""
runner.py – Execution engine for SUPERIO-X-BENCHMARK.

This module is the single entry point for running supported benchmark
experiments.  It loads test definitions from the real test suite, executes
each test in a deterministic order, captures per‑test results with timing
and provenance, and writes a machine‑readable JSON report.

It does NOT render UI; the frontend consumes the JSON report described in
the integration contract at the bottom of this file.
"""

from __future__ import annotations

import argparse
import importlib
import json
import logging
import os
import signal
import sys
import time
import traceback
import uuid
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Runner version – bump when the runner behaviour changes.
# ---------------------------------------------------------------------------
RUNNER_VERSION = "0.1.0"

# ---------------------------------------------------------------------------
# Status codes – execution failure, incorrect answer, unevaluable output.
# ---------------------------------------------------------------------------
STATUS_SUCCESS = "SUCCESS"
STATUS_FAILURE = "FAILURE"          # test ran, answer was wrong
STATUS_ERROR = "ERROR"              # test could not run (exception, timeout)
STATUS_UNEVALUABLE = "UNEVALUABLE"  # output produced but could not be checked

# ---------------------------------------------------------------------------
# Exit codes
# ---------------------------------------------------------------------------
EXIT_OK = 0
EXIT_TEST_FAILURES = 1
EXIT_CONFIG_ERROR = 2
EXIT_RUNTIME_ERROR = 3

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
LOG = logging.getLogger("superio_x.runner")


# ---------------------------------------------------------------------------
# Data classes – keep the report schema explicit and serialisable.
# ---------------------------------------------------------------------------
@dataclass
class TestResult:
    """Result of a single test execution."""
    test_id: str
    status: str                     # one of the STATUS_* constants
    duration_seconds: float
    output: Any = None
    error: Optional[str] = None     # traceback or message when status == ERROR
    evaluation: Any = None          # whatever the evaluator returns
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class RunReport:
    """Top‑level report written to JSON and consumed by the frontend."""
    runner_version: str
    experiment: str
    dataset_version: str
    evaluator_version: str
    seed: Optional[int]
    started_at: str
    finished_at: str
    total_tests: int
    passed: int
    failed: int
    errored: int
    unevaluable: int
    results: List[TestResult]
    config: Dict[str, Any]
    provenance: Dict[str, Any] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Timeout handling – use SIGALRM on Unix, multiprocessing on other platforms.
# ---------------------------------------------------------------------------
class TimeoutError(Exception):
    """Raised when a test exceeds its execution timeout."""


def _run_with_timeout(func: Callable, args: tuple, timeout: float) -> Any:
    """
    Execute *func* with a hard timeout.

    On Unix this uses signal.SIGALRM (lightweight, same process).
    On Windows (or when signals are unavailable) it falls back to
    multiprocessing, which is heavier but portable.
    """
    if hasattr(signal, "SIGALRM"):
        def _handler(signum, frame):
            raise TimeoutError(f"Test exceeded {timeout}s timeout")

        old = signal.signal(signal.SIGALRM, _handler)
        signal.setitimer(signal.ITIMER_REAL, timeout)
        try:
            return func(*args)
        finally:
            signal.setitimer(signal.ITIMER_REAL, 0)
            signal.signal(signal.SIGALRM, old)
    else:
        # Portable fallback.
        import multiprocessing as mp

        result_queue: mp.Queue = mp.Queue()

        def _target(q):
            try:
                q.put(("ok", func(*args)))
            except Exception as exc:          # noqa: BLE001
                q.put(("error", exc))

        proc = mp.Process(target=_target, args=(result_queue,))
        proc.start()
        proc.join(timeout)
        if proc.is_alive():
            proc.terminate()
            proc.join()
            raise TimeoutError(f"Test exceeded {timeout}s timeout")
        kind, value = result_queue.get()
        if kind == "error":
            raise value
        return value


# ---------------------------------------------------------------------------
# Module loading – the only place that knows about the real filenames.
# ---------------------------------------------------------------------------
class BenchmarkModules:
    """
    Loads the benchmark modules lazily so that missing optional modules
    (e.g. evaluation.py) do not break Experiment A.
    """

    def __init__(self, root: Path):
        self.root = root
        self._cache: Dict[str, Any] = {}

    def _load(self, name: str, required: bool = True):
        if name in self._cache:
            return self._cache[name]
        try:
            mod = importlib.import_module(name)
        except ImportError as exc:
            if required:
                raise RuntimeError(
                    f"Required module '{name}' could not be imported from {self.root}"
                ) from exc
            LOG.warning("Optional module '%s' not found – skipping.", name)
            mod = None
        self._cache[name] = mod
        return mod

    @property
    def logic(self):
        return self._load("logic")

    @property
    def evaluation(self):
        return self._load("evaluation", required=False)

    @property
    def data_validation(self):
        return self._load("data_validation", required=False)

    @property
    def memory(self):
        return self._load("memory", required=False)

    @property
    def simulated_tools(self):
        return self._load("simulated_tools", required=False)


# ---------------------------------------------------------------------------
# Test‑suite loading – read from the real test suite, never hard‑code.
# ---------------------------------------------------------------------------
def load_test_suite(tests_dir: Path) -> List[Dict[str, Any]]:
    """
    Load test definitions from *tests_dir*.

    Expected layout:
        tests_dir/
            <test_id>.json   (or any *.json file containing a "tests" list)

    Each test definition must contain at least:
        - "id": unique identifier
        - "input": data passed to the algorithm

    The loader sorts by test id for deterministic order.
    """
    tests: List[Dict[str, Any]] = []
    if not tests_dir.exists():
        raise FileNotFoundError(f"Test suite directory not found: {tests_dir}")

    for path in sorted(tests_dir.glob("*.json")):
        with path.open("r", encoding="utf-8") as fh:
            payload = json.load(fh)

        # Accept either a single test object or a list under "tests".
        if isinstance(payload, list):
            batch = payload
        elif isinstance(payload, dict) and "tests" in payload:
            batch = payload["tests"]
        else:
            batch = [payload]

        for idx, test in enumerate(batch):
            if "id" not in test:
                test = dict(test)
                test["id"] = f"{path.stem}_{idx}"
            tests.append(test)

    # Deterministic order – critical for reproducibility.
    tests.sort(key=lambda t: str(t["id"]))
    return tests


# ---------------------------------------------------------------------------
# Experiment configuration
# ---------------------------------------------------------------------------
def load_experiment_config(config_path: Path) -> Dict[str, Any]:
    """Load and validate the experiment configuration JSON."""
    with config_path.open("r", encoding="utf-8") as fh:
        config = json.load(fh)

    required = ["experiment", "dataset_version", "evaluator_version"]
    missing = [k for k in required if k not in config]
    if missing:
        raise ValueError(f"Config missing required keys: {missing}")

    # Only Experiment A is supported out of the box.
    if config["experiment"] != "A":
        raise NotImplementedError(
            f"Experiment '{config['experiment']}' is not implemented yet. "
            "Only Experiment A is available."
        )
    return config


# ---------------------------------------------------------------------------
# Core execution logic
# ---------------------------------------------------------------------------
def execute_test(
    test: Dict[str, Any],
    modules: BenchmarkModules,
    timeout: float,
    seed: Optional[int],
) -> TestResult:
    """
    Run a single test and return a TestResult.

    The following adapters are the ONLY places where you need to bind the
    real benchmark interfaces.  They are written defensively so that a
    missing optional module degrades gracefully.
    """
    test_id = str(test["id"])
    start = time.perf_counter()

    try:
        # ----- 1. Optional validation of the input ----------------------
        if modules.data_validation is not None:
            validator = getattr(modules.data_validation, "validate_input", None)
            if validator:
                validator(test)

        # ----- 2. Execute the algorithm (logic) -------------------------
        logic_mod = modules.logic

        # TODO: replace with the real entry point of logic.py.
        # Example: algo = getattr(logic_mod, "run_experiment_a")
        algo = getattr(logic_mod, "run", None)
        if algo is None:
            raise RuntimeError(
                "logic.py does not expose a 'run' callable. "
                "Please bind the correct entry point in runner.py."
            )

        # Seed handling – make randomness explicit and reproducible.
        if seed is not None:
            import random
            random.seed(seed)
            try:
                import numpy as np
                np.random.seed(seed)
            except ImportError:
                pass

        output = _run_with_timeout(algo, (test["input"],), timeout)

        # ----- 3. Optional evaluation -----------------------------------
        evaluation_result = None
        status = STATUS_SUCCESS

        if modules.evaluation is not None:
            evaluator = getattr(modules.evaluation, "evaluate", None)
            if evaluator:
                try:
                    evaluation_result = evaluator(
                        test=test,
                        output=output,
                    )
                    # Convention: evaluator returns a dict with a
                    # "correct" boolean, or None if it cannot decide.
                    if isinstance(evaluation_result, dict):
                        if evaluation_result.get("correct") is False:
                            status = STATUS_FAILURE
                        elif evaluation_result.get("correct") is None:
                            status = STATUS_UNEVALUABLE
                except Exception as exc:          # noqa: BLE001
                    LOG.warning("Evaluator failed for %s: %s", test_id, exc)
                    status = STATUS_UNEVALUABLE
                    evaluation_result = {"error": str(exc)}
            else:
                LOG.debug("evaluation.py has no 'evaluate' – skipping.")
        else:
            LOG.debug("No evaluation module – result is unevaluable.")
            status = STATUS_UNEVALUABLE

        duration = time.perf_counter() - start
        return TestResult(
            test_id=test_id,
            status=status,
            duration_seconds=round(duration, 6),
            output=output,
            evaluation=evaluation_result,
            metadata={"seed": seed},
        )

    except TimeoutError as exc:
        duration = time.perf_counter() - start
        return TestResult(
            test_id=test_id,
            status=STATUS_ERROR,
            duration_seconds=round(duration, 6),
            error=f"Timeout: {exc}",
        )
    except Exception as exc:                      # noqa: BLE001
        duration = time.perf_counter() - start
        return TestResult(
            test_id=test_id,
            status=STATUS_ERROR,
            duration_seconds=round(duration, 6),
            error=traceback.format_exc(),
        )


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------
def build_report(
    config: Dict[str, Any],
    results: List[TestResult],
    started_at: str,
    finished_at: str,
) -> RunReport:
    passed = sum(1 for r in results if r.status == STATUS_SUCCESS)
    failed = sum(1 for r in results if r.status == STATUS_FAILURE)
    errored = sum(1 for r in results if r.status == STATUS_ERROR)
    unevaluable = sum(1 for r in results if r.status == STATUS_UNEVALUABLE)

    return RunReport(
        runner_version=RUNNER_VERSION,
        experiment=config["experiment"],
        dataset_version=config.get("dataset_version", "unknown"),
        evaluator_version=config.get("evaluator_version", "unknown"),
        seed=config.get("seed"),
        started_at=started_at,
        finished_at=finished_at,
        total_tests=len(results),
        passed=passed,
        failed=failed,
        errored=errored,
        unevaluable=unevaluable,
        results=results,
        config=config,
        provenance={
            "python": sys.version,
            "platform": sys.platform,
            "cwd": os.getcwd(),
            "runner_file": __file__,
        },
    )


def write_report(report: RunReport, path: Path) -> None:
    """Write the report as pretty‑printed JSON (UTF‑8)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        json.dump(asdict(report), fh, indent=2, ensure_ascii=False)


def print_console_summary(report: RunReport) -> None:
    """Human‑readable summary for the terminal."""
    print("\n" + "=" * 60)
    print(f"SUPERIO-X-BENCHMARK – Experiment {report.experiment}")
    print("=" * 60)
    print(f"Runner version : {report.runner_version}")
    print(f"Dataset version: {report.dataset_version}")
    print(f"Evaluator ver. : {report.evaluator_version}")
    print(f"Seed           : {report.seed}")
    print(f"Tests          : {report.total_tests}")
    print(f"  Passed       : {report.passed}")
    print(f"  Failed       : {report.failed}")
    print(f"  Errored      : {report.errored}")
    print(f"  Unevaluable  : {report.unevaluable}")
    print("=" * 60)
    for result in report.results:
        icon = {
            STATUS_SUCCESS: "✓",
            STATUS_FAILURE: "✗",
            STATUS_ERROR: "!",
            STATUS_UNEVALUABLE: "?",
        }.get(result.status, "·")
        print(f"  [{icon}] {result.test_id:<30} {result.status:<10} {result.duration_seconds:.3f}s")
    print("=" * 60 + "\n")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="runner.py",
        description="Execution engine for SUPERIO-X-BENCHMARK.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Examples:\n"
            "  python runner.py --experiment A --config config.json --tests tests/\n"
            "  python runner.py --experiment A --config config.json --tests tests/ --output report.json\n"
        ),
    )
    parser.add_argument(
        "--experiment",
        required=True,
        choices=["A"],
        help="Experiment to run. Only 'A' is currently supported.",
    )
    parser.add_argument(
        "--config",
        required=True,
        type=Path,
        help="Path to the experiment configuration JSON file.",
    )
    parser.add_argument(
        "--tests",
        required=True,
        type=Path,
        help="Directory containing the test suite JSON files.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("superio_x_report.json"),
        help="Path for the JSON report (default: superio_x_report.json).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=None,
        help="Random seed for reproducibility.",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=30.0,
        help="Per‑test timeout in seconds (default: 30).",
    )
    parser.add_argument(
        "--verbose",
        "-v",
        action="store_true",
        help="Enable debug logging.",
    )
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    # ------------------------------------------------------------------
    # Load configuration
    # ------------------------------------------------------------------
    try:
        config = load_experiment_config(args.config)
    except Exception as exc:                      # noqa: BLE001
        LOG.error("Failed to load experiment config: %s", exc)
        return EXIT_CONFIG_ERROR

    if config["experiment"] != args.experiment:
        LOG.error(
            "CLI experiment '%s' does not match config experiment '%s'.",
            args.experiment,
            config["experiment"],
        )
        return EXIT_CONFIG_ERROR

    # ------------------------------------------------------------------
    # Load test suite
    # ------------------------------------------------------------------
    try:
        tests = load_test_suite(args.tests)
    except Exception as exc:                      # noqa: BLE001
        LOG.error("Failed to load test suite: %s", exc)
        return EXIT_CONFIG_ERROR

    if not tests:
        LOG.warning("Test suite is empty – nothing to run.")
        # Still produce a valid report.
        tests = []

    # ------------------------------------------------------------------
    # Load benchmark modules
    # ------------------------------------------------------------------
    try:
        modules = BenchmarkModules(Path.cwd())
        # Force‑load logic.py early so that a missing required module
        # fails fast with a clear message.
        _ = modules.logic
    except Exception as exc:                      # noqa: BLE001
        LOG.error("Failed to load benchmark modules: %s", exc)
        return EXIT_RUNTIME_ERROR

    # ------------------------------------------------------------------
    # Execute tests
    # ------------------------------------------------------------------
    started_at = datetime.now(timezone.utc).isoformat()
    results: List[TestResult] = []

    for test in tests:
        LOG.info("Running test: %s", test["id"])
        result = execute_test(
            test=test,
            modules=modules,
            timeout=args.timeout,
            seed=args.seed,
        )
        results.append(result)
        LOG.info(
            "  -> %s (%.3fs)",
            result.status,
            result.duration_seconds,
        )

    finished_at = datetime.now(timezone.utc).isoformat()

    # ------------------------------------------------------------------
    # Report
    # ------------------------------------------------------------------
    report = build_report(config, results, started_at, finished_at)
    try:
        write_report(report, args.output)
        LOG.info("Report written to %s", args.output.resolve())
    except Exception as exc:                      # noqa: BLE001
        LOG.error("Failed to write report: %s", exc)
        return EXIT_RUNTIME_ERROR

    print_console_summary(report)

    # ------------------------------------------------------------------
    # Exit code
    # ------------------------------------------------------------------
    if report.errored > 0:
        return EXIT_RUNTIME_ERROR
    if report.failed > 0 or report.unevaluable > 0:
        return EXIT_TEST_FAILURES
    return EXIT_OK


if __name__ == "__main__":
    sys.exit(main())
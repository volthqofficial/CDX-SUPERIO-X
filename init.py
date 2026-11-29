"""init.py - Controlled startup routine for SUPERIO-X-BENCHMARK.

This module is *not* the Python package marker ``__init__.py``. It is an
explicit, opt-in initialization module that prepares the benchmark
environment before an experiment or application session begins.

Invocation
----------
From the actual application entry point (e.g. ``runner.py``)::

    from init import initialize
    report = initialize(strict=False)
    if not report.ok:
        raise SystemExit(report.summary())

From the shell::

    python init.py            # run initialization and report status
    python init.py --strict   # fail on missing required components

Design notes
------------
* No side effects on import. ``initialize()`` must be called explicitly.
* Idempotent: repeated calls return the cached report unless ``force=True``.
* No network access, model training, dataset modification, or persistent
  state changes are performed.
* Environment-specific paths are read from environment variables
  (``SUPERIOX_ROOT``, ``SUPERIOX_<FILE>``), never hardcoded.
* ``runner`` and ``logic`` are imported lazily to avoid circular imports
  and to avoid duplicating their logic.
"""

from __future__ import annotations

import argparse
import importlib
import json
import os
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping, Optional


# ---------------------------------------------------------------------------
# Configuration discovery (environment-specific, never hardcoded)
# ---------------------------------------------------------------------------

def _project_root() -> Path:
    env = os.environ.get("SUPERIOX_ROOT")
    if env:
        return Path(env).expanduser().resolve()
    return Path(__file__).resolve().parent


PROJECT_ROOT: Path = _project_root()

# Files that *must* exist for a benchmark session to be meaningful.
REQUIRED_FILES: tuple[str, ...] = (
    "runner.py",
    "config.js",
    "app.js",
)

# Optional artifacts. A missing optional file produces a warning and does
# not abort startup.
OPTIONAL_FILES: tuple[str, ...] = (
    "logic.py",
    "registry.json",
    "registry.yaml",
)

# Config formats we are willing to parse in-process without code execution.
CONFIG_CANDIDATES: tuple[str, ...] = (
    "config.js",
    "config.json",
    "config.yaml",
    "config.yml",
)


def _resolve(rel: str, root: Path) -> Path:
    """Resolve a path under *root*, honouring an explicit env override."""
    override = os.environ.get(f"SUPERIOX_{rel.upper().replace('.', '_')}")
    if override:
        return Path(override).expanduser().resolve()
    return (root / rel).resolve()


# ---------------------------------------------------------------------------
# Report model
# ---------------------------------------------------------------------------

@dataclass
class InitReport:
    ok: bool = True
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    info: dict[str, Any] = field(default_factory=dict)

    def error(self, msg: str) -> None:
        self.errors.append(msg)
        self.ok = False

    def warn(self, msg: str) -> None:
        self.warnings.append(msg)

    def summary(self) -> str:
        lines = [f"SUPERIO-X-BENCHMARK initialization: {'OK' if self.ok else 'FAILED'}"]
        for e in self.errors:
            lines.append(f"  [error]   {e}")
        for w in self.warnings:
            lines.append(f"  [warn]    {w}")
        for k, v in self.info.items():
            lines.append(f"  [info]    {k}: {v}")
        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Low-level checks
# ---------------------------------------------------------------------------

def _check_readable(path: Path, kind: str) -> tuple[bool, str]:
    if not path.exists():
        return False, f"{kind} file missing: {path}"
    if not path.is_file():
        return False, f"{kind} path is not a file: {path}"
    try:
        with path.open("rb") as fh:
            fh.read(1)  # readability probe only
    except OSError as exc:
        return False, f"{kind} file not readable ({path}): {exc}"
    return True, ""


def _check_required_files(report: InitReport, root: Path) -> list[Path]:
    present: list[Path] = []
    for rel in REQUIRED_FILES:
        path = _resolve(rel, root)
        ok, msg = _check_readable(path, "required")
        if not ok:
            report.error(msg)
        else:
            present.append(path)
    return present


def _check_optional_files(report: InitReport, root: Path) -> list[Path]:
    present: list[Path] = []
    for rel in OPTIONAL_FILES:
        path = _resolve(rel, root)
        ok, msg = _check_readable(path, "optional")
        if ok:
            present.append(path)
        else:
            report.warn(msg + " (optional; startup will continue)")
    return present


# ---------------------------------------------------------------------------
# Config loading / schema validation
# ---------------------------------------------------------------------------

def _load_config(report: InitReport, root: Path) -> Optional[Mapping[str, Any]]:
    """Load configuration, delegating to ``runner`` when possible.

    Prefers ``runner.load_config`` / ``runner.load_validated_config`` so we
    do not reimplement parsing. Falls back to JSON only (safe, deterministic,
    no code execution). ``config.js`` is a JavaScript artifact and is not
    executed here — its presence is validated by ``_check_required_files``
    and its parsing belongs to the JS side (``app.js``).
    """
    try:
        runner = importlib.import_module("runner")
    except Exception as exc:  # pragma: no cover - defensive
        report.warn(f"could not import runner for config loading: {exc}")
        runner = None

    loader: Optional[Callable[[], Mapping[str, Any]]] = None
    if runner is not None:
        for name in ("load_config", "load_validated_config"):
            fn = getattr(runner, name, None)
            if callable(fn):
                loader = fn
                break

    if loader is not None:
        try:
            cfg = loader()
            if not isinstance(cfg, Mapping):
                report.error("runner config loader did not return a mapping")
                return None
            report.info["config_source"] = f"runner.{loader.__name__}"
            return cfg
        except Exception as exc:
            report.error(f"runner config loader failed: {exc}")
            return None

    for rel in CONFIG_CANDIDATES:
        if not rel.endswith(".json"):
            continue
        path = _resolve(rel, root)
        if not path.exists():
            continue
        try:
            with path.open("r", encoding="utf-8") as fh:
                cfg = json.load(fh)
        except (OSError, json.JSONDecodeError) as exc:
            report.error(f"invalid JSON config {path}: {exc}")
            return None
        if not isinstance(cfg, Mapping):
            report.error(f"config root must be an object: {path}")
            return None
        report.info["config_source"] = str(path)
        return cfg

    report.warn(
        "no Python-loadable config found; config.js is owned by the JS "
        "entry point (app.js) and is not parsed here"
    )
    return None


def _validate_schema(report: InitReport, cfg: Optional[Mapping[str, Any]]) -> None:
    """Minimal structural validation.

    Extend with the real schema once it is codified in ``logic.py``.
    """
    if cfg is None:
        return
    for key in ("benchmark", "tasks"):
        if key not in cfg:
            report.warn(f"config missing expected key: {key!r}")
    tasks = cfg.get("tasks")
    if tasks is not None and not isinstance(tasks, (list, tuple, dict)):
        report.error("config 'tasks' must be a list/tuple/dict")


# ---------------------------------------------------------------------------
# Component initialization (lazy, optional)
# ---------------------------------------------------------------------------

def _initialize_components(report: InitReport) -> None:
    """Best-effort initialization of optional components.

    Each module is imported lazily; a missing or broken optional module
    becomes a warning rather than a startup failure (unless ``strict``).
    """
    for mod_name, hook in (
        ("logic", "init_logic"),
        ("runner", "init_runner"),
    ):
        try:
            mod = importlib.import_module(mod_name)
        except ModuleNotFoundError:
            report.warn(f"optional module not found: {mod_name}")
            continue
        except Exception as exc:
            report.warn(f"optional module {mod_name} failed to import: {exc}")
            continue

        fn = getattr(mod, hook, None)
        if callable(fn):
            try:
                fn()
                report.info[f"component:{mod_name}"] = "initialized"
            except Exception as exc:
                report.warn(f"{mod_name}.{hook}() raised: {exc}")
        else:
            report.info[f"component:{mod_name}"] = "imported (no init hook)"


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

_STATE: dict[str, Any] = {"initialized": False, "report": None}


def is_initialized() -> bool:
    return bool(_STATE["initialized"])


def initialize(
    *,
    strict: bool = False,
    force: bool = False,
    root: Optional[Path] = None,
    verbose: bool = False,
) -> InitReport:
    """Run the initialization sequence.

    Idempotent: repeated calls return the cached report unless ``force``
    is set. In ``strict`` mode every warning is promoted to an error.
    """
    if _STATE["initialized"] and not force and _STATE["report"] is not None:
        return _STATE["report"]

    root = (root or PROJECT_ROOT).resolve()
    report = InitReport()
    report.info["root"] = str(root)

    # 1. Required files -- errors here prevent a usable session.
    _check_required_files(report, root)

    # 2. Optional files -- warnings only.
    _check_optional_files(report, root)

    # 3. Config load + schema validation.
    cfg = _load_config(report, root)
    _validate_schema(report, cfg)

    # 4. Optional component hooks.
    _initialize_components(report)

    # 5. Strict-mode promotion.
    if strict and report.warnings:
        for w in list(report.warnings):
            report.error(f"strict: {w}")
        report.warnings.clear()

    if verbose:
        print(report.summary(), file=sys.stderr)

    _STATE["initialized"] = True
    _STATE["report"] = report
    return report


def reset() -> None:
    """Reset cached state. Intended for tests only."""
    _STATE["initialized"] = False
    _STATE["report"] = None


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _parse_args(argv: Iterable[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        prog="init.py",
        description="Initialize the SUPERIO-X-BENCHMARK environment.",
    )
    p.add_argument("--strict", action="store_true", help="treat warnings as errors")
    p.add_argument("--force", action="store_true", help="ignore cached report")
    p.add_argument("--root", type=Path, default=None, help="override project root")
    p.add_argument("--quiet", action="store_true", help="suppress the summary")
    return p.parse_args(list(argv))


def main(argv: Optional[Iterable[str]] = None) -> int:
    args = _parse_args(sys.argv[1:] if argv is None else argv)
    report = initialize(strict=args.strict, force=args.force, root=args.root)
    if not args.quiet:
        print(report.summary())
    return 0 if report.ok else 1


if __name__ == "__main__":
    sys.exit(main())
"""logic.py — Core experiment and benchmark logic for SUPERIO-X-BENCHMARK.

Layering
--------
1.  orchestration           : ``run_experiment`` (pure control flow)
2.  deterministic algorithms: pure helpers + ``IdentityComponent`` (reference)
3.  model inference         : injected ``ExecutionComponent`` (kind=MODEL_INFERENCE)
4.  tool use                : injected ``ExecutionComponent`` (kind=SIMULATED_TOOL)
5.  evaluation              : injected ``Evaluator`` (kept out of execution)

This module never imports credentials, never assumes model weights, never
executes caller-supplied code, and never maintains mutable global state.

INTEGRATION NOTES
-----------------
* ``runner.py`` should call ``run_experiment(...)`` and serialize the returned
  ``ExperimentResult``.
* ``evaluation.py`` should provide an ``Evaluator`` implementation; this
  module ships ``NoOpEvaluator`` for smoke tests only.
* ``memory.py`` entries should be wrapped as ``ExecutionComponent`` (kind
  ``DETERMINISTIC``) and registered under a stable name.
* ``simulated_tools.py`` entries should be wrapped as ``ExecutionComponent``
  (kind ``SIMULATED_TOOL``); they must not be reported as real algorithms.
* Registries are injected by the caller; ``logic.py`` never reaches into
  globals to look them up.
"""

from __future__ import annotations

import enum
import hashlib
import json
import logging
import time
import uuid
from dataclasses import dataclass, field
from typing import (
    Any,
    Callable,
    Mapping,
    Optional,
    Protocol,
    Sequence,
    Tuple,
)

LOGGER = logging.getLogger(__name__)

__all__ = [
    # Enums
    "ExperimentId",
    "RunStatus",
    "ComponentKind",
    # Dataclasses
    "ValidationIssue",
    "ValidationReport",
    "TaskResult",
    "ExperimentResult",
    # Protocols / injection
    "CancelToken",
    "ExecutionComponent",
    "Evaluator",
    "ComponentRegistry",
    # Reference implementations
    "IdentityComponent",
    "NoOpEvaluator",
    # Public API
    "validate_experiment_config",
    "run_experiment",
    "SUPPORTED_EXPERIMENTS",
    "DECLARED_EXPERIMENTS",
]


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------

class ExperimentId(str, enum.Enum):
    """Declared experiment identifiers.

    ``A`` is the only experiment implemented in this module.  ``B``, ``C`` and
    ``D`` are *declared* so interfaces can be referenced, but their runners
    raise ``NotImplementedError`` until the project spec justifies their
    behaviour.
    """

    A = "A"
    B = "B"
    C = "C"
    D = "D"


#: Experiments for which ``run_experiment`` will actually execute logic.
SUPPORTED_EXPERIMENTS: frozenset[ExperimentId] = frozenset({ExperimentId.A})

#: Experiments this module recognises (whether or not they are implemented).
DECLARED_EXPERIMENTS: frozenset[ExperimentId] = frozenset(ExperimentId)


class RunStatus(str, enum.Enum):
    """Terminal status of a run or of a single task."""

    SUCCESS = "success"
    PARTIAL = "partial"
    FAILED = "failed"
    TIMEOUT = "timeout"
    CANCELLED = "cancelled"
    INVALID_INPUT = "invalid_input"
    UNSUPPORTED = "unsupported"
    NOT_IMPLEMENTED = "not_implemented"

    @property
    def is_error(self) -> bool:
        return self in {
            RunStatus.FAILED,
            RunStatus.TIMEOUT,
            RunStatus.CANCELLED,
            RunStatus.INVALID_INPUT,
            RunStatus.UNSUPPORTED,
            RunStatus.NOT_IMPLEMENTED,
        }


class ComponentKind(str, enum.Enum):
    """Distinguishes real algorithms from simulated tools / model inference."""

    DETERMINISTIC = "deterministic"       # pure algorithm — reproducible
    SIMULATED_TOOL = "simulated_tool"     # stand-in; NOT a real tool
    MODEL_INFERENCE = "model_inference"   # requires injected weights/backend
    EVALUATOR = "evaluator"               # scorer; not part of execution

    @property
    def is_simulated(self) -> bool:
        return self in {ComponentKind.SIMULATED_TOOL}


# ---------------------------------------------------------------------------
# Protocols (dependency-injection seams)
# ---------------------------------------------------------------------------

class CancelToken(Protocol):
    """Cooperative cancellation signal.

    Components are responsible for polling this token; this module cannot
    preempt a long-running synchronous ``invoke``.
    """

    def is_cancelled(self) -> bool: ...


class ExecutionComponent(Protocol):
    """Any callable that consumes a task and produces an output.

    Implementations MUST be side-effect-free with respect to this module's
    state.  ``invoke`` MAY raise; the orchestrator will capture the exception
    and mark the task as failed without aborting the run (unless cancelled
    or timed out).
    """

    name: str
    kind: ComponentKind

    def invoke(
        self,
        inputs: Mapping[str, Any],
        *,
        deadline_monotonic: Optional[float] = None,
    ) -> Any: ...


class Evaluator(Protocol):
    """Scores a component output against a reference.

    Kept strictly separate from execution so results remain auditable.
    """

    def evaluate(
        self,
        *,
        task_inputs: Mapping[str, Any],
        component_output: Any,
        reference: Any,
    ) -> Mapping[str, Any]: ...


# ---------------------------------------------------------------------------
# Dataclasses
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class ValidationIssue:
    code: str
    message: str
    path: str = ""


@dataclass(frozen=True)
class ValidationReport:
    ok: bool
    issues: Tuple[ValidationIssue, ...] = ()

    @classmethod
    def success(cls) -> "ValidationReport":
        return cls(ok=True)

    @classmethod
    def failure(cls, *issues: ValidationIssue) -> "ValidationReport":
        return cls(ok=False, issues=tuple(issues))

    def raise_if_invalid(self) -> None:
        if not self.ok:
            details = "; ".join(f"{i.path}:{i.code} — {i.message}" for i in self.issues)
            raise ValueError(f"Invalid experiment config: {details}")


@dataclass(frozen=True)
class TaskResult:
    task_id: str
    status: RunStatus
    output: Any = None
    evaluation: Optional[Mapping[str, Any]] = None
    error: Optional[str] = None
    elapsed_s: float = 0.0
    provenance: Mapping[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ExperimentResult:
    experiment: ExperimentId
    status: RunStatus
    run_id: str
    task_results: Tuple[TaskResult, ...]
    metadata: Mapping[str, Any]
    errors: Tuple[str, ...]
    provenance: Mapping[str, Any]
    elapsed_s: float


# ---------------------------------------------------------------------------
# Component registry (injected, never global)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class ComponentRegistry:
    components: Mapping[str, ExecutionComponent] = field(default_factory=dict)

    def has(self, name: str) -> bool:
        return name in self.components

    def get(self, name: str) -> ExecutionComponent:
        try:
            return self.components[name]
        except KeyError as exc:
            raise KeyError(f"Unknown component {name!r}; registered: "
                           f"{sorted(self.components)}") from exc


# ---------------------------------------------------------------------------
# Reference implementations
# ---------------------------------------------------------------------------

class IdentityComponent:
    """Deterministic reference component: returns inputs unchanged.

    Used only as a safe default for smoke tests.  Callers are expected to
    register real (or explicitly marked simulated) components.
    """

    name = "identity"
    kind = ComponentKind.DETERMINISTIC

    def invoke(
        self,
        inputs: Mapping[str, Any],
        *,
        deadline_monotonic: Optional[float] = None,
    ) -> Any:
        return {"echo": dict(inputs)}


class NoOpEvaluator:
    """Placeholder evaluator.  Explicitly reports that no metric was computed."""

    def evaluate(
        self,
        *,
        task_inputs: Mapping[str, Any],
        component_output: Any,
        reference: Any,
    ) -> Mapping[str, Any]:
        return {
            "score": None,
            "metric": None,
            "placeholder": True,
            "note": "NoOpEvaluator — real metric not implemented",
        }


# ---------------------------------------------------------------------------
# Internal: coercion helpers
# ---------------------------------------------------------------------------

def _coerce_experiment_id(value: Any) -> Optional[ExperimentId]:
    if isinstance(value, ExperimentId):
        return value
    if isinstance(value, str):
        try:
            return ExperimentId(value)
        except ValueError:
            return None
    return None


def _is_plain_int(x: Any) -> bool:
    return isinstance(x, int) and not isinstance(x, bool)


def _config_fingerprint(config: Mapping[str, Any]) -> str:
    """Stable, JSON-serializable hash of the config (for provenance)."""
    try:
        blob = json.dumps(config, sort_keys=True, separators=(",", ":"), default=str)
    except (TypeError, ValueError):
        blob = repr(sorted((repr(k), repr(v)) for k, v in config.items()))
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------
# PROJECT-SPECIFIC SCHEMA
# -----------------------
# Experiment A expects:
#
#   {
#     "tasks": [
#         {
#           "task_id":  "<unique non-empty string>",
#           "inputs":   { ... arbitrary JSON-compatible mapping ... },
#           "reference": <any>            # optional, used only by evaluator
#         },
#         ...
#     ],
#     "component": "<registered component name>",   # optional, default "identity"
#     "metadata":  { ... }                          # optional, copied verbatim
#   }
#
# If the real benchmark schema differs, update only this function and
# ``_run_experiment_a`` below; nothing else depends on the schema.

def validate_experiment_config(
    experiment: Any,
    config: Any,
) -> ValidationReport:
    """Validate experiment id + config.  Pure; no side effects."""
    experiment_id = _coerce_experiment_id(experiment)
    if experiment_id is None:
        return ValidationReport.failure(
            ValidationIssue("invalid_experiment", f"Unknown experiment id: {experiment!r}")
        )

    if experiment_id not in DECLARED_EXPERIMENTS:
        return ValidationReport.failure(
            ValidationIssue("unsupported_experiment",
                            f"Experiment {experiment_id.value!r} is not declared")
        )

    if not isinstance(config, Mapping):
        return ValidationReport.failure(
            ValidationIssue("config_not_mapping",
                            f"Config must be a mapping, got {type(config).__name__}",
                            path="config")
        )

    # Only Experiment A has a defined schema today.
    if experiment_id is ExperimentId.A:
        return _validate_experiment_a_config(config)

    return ValidationReport.failure(
        ValidationIssue(
            "not_implemented",
            f"Experiment {experiment_id.value} has no validated schema yet",
        )
    )


def _validate_experiment_a_config(config: Mapping[str, Any]) -> ValidationReport:
    issues: list[ValidationIssue] = []

    tasks = config.get("tasks")
    if not isinstance(tasks, Sequence) or isinstance(tasks, (str, bytes)):
        issues.append(ValidationIssue(
            "tasks_missing_or_invalid",
            "Field 'tasks' must be a list",
            path="tasks",
        ))
        return ValidationReport.failure(*issues)

    if len(tasks) == 0:
        issues.append(ValidationIssue(
            "tasks_empty",
            "Field 'tasks' must contain at least one task",
            path="tasks",
        ))

    seen_ids: set[str] = set()
    for i, task in enumerate(tasks):
        path = f"tasks[{i}]"
        if not isinstance(task, Mapping):
            issues.append(ValidationIssue(
                "task_not_mapping",
                f"Task must be a mapping, got {type(task).__name__}",
                path=path,
            ))
            continue

        task_id = task.get("task_id")
        if not isinstance(task_id, str) or not task_id:
            issues.append(ValidationIssue(
                "task_id_invalid",
                "task_id must be a non-empty string",
                path=f"{path}.task_id",
            ))
        elif task_id in seen_ids:
            issues.append(ValidationIssue(
                "task_id_duplicate",
                f"Duplicate task_id {task_id!r}",
                path=f"{path}.task_id",
            ))
        else:
            seen_ids.add(task_id)

        inputs = task.get("inputs")
        if not isinstance(inputs, Mapping):
            issues.append(ValidationIssue(
                "inputs_invalid",
                "inputs must be a mapping",
                path=f"{path}.inputs",
            ))

    component = config.get("component", "identity")
    if not isinstance(component, str) or not component:
        issues.append(ValidationIssue(
            "component_invalid",
            "component must be a non-empty string",
            path="component",
        ))

    metadata = config.get("metadata", {})
    if not isinstance(metadata, Mapping):
        issues.append(ValidationIssue(
            "metadata_invalid",
            "metadata must be a mapping",
            path="metadata",
        ))

    return (
        ValidationReport.success()
        if not issues
        else ValidationReport.failure(*issues)
    )


# ---------------------------------------------------------------------------
# Experiment A runner
# ---------------------------------------------------------------------------

def _run_experiment_a(
    config: Mapping[str, Any],
    *,
    components: ComponentRegistry,
    evaluator: Evaluator,
    cancel_token: Optional[CancelToken],
    timeout_s: Optional[float],
    run_id: str,
    started_monotonic: float,
    seed: int,
) -> ExperimentResult:
    deadline = None if timeout_s is None else started_monotonic + timeout_s
    component_name = config.get("component", "identity")

    # Validate that the requested component exists *before* iterating tasks.
    if not components.has(component_name):
        elapsed = time.monotonic() - started_monotonic
        err = f"component {component_name!r} is not registered"
        return ExperimentResult(
            experiment=ExperimentId.A,
            status=RunStatus.INVALID_INPUT,
            run_id=run_id,
            task_results=(),
            metadata=dict(config.get("metadata", {})),
            errors=(err,),
            provenance=_provenance(config, component_name, seed, run_id),
            elapsed_s=elapsed,
        )

    component = components.get(component_name)
    task_results: list[TaskResult] = []
    errors: list[str] = []
    cancelled = False
    timed_out = False

    for task in config["tasks"]:
        # Cooperative cancellation and timeout checks between tasks.
        if cancel_token is not None and cancel_token.is_cancelled():
            cancelled = True
            break
        if deadline is not None and time.monotonic() >= deadline:
            timed_out = True
            break

        task_id: str = task["task_id"]
        inputs: Mapping[str, Any] = task["inputs"]
        reference = task.get("reference")
        has_reference = "reference" in task

        t0 = time.monotonic()
        try:
            output = component.invoke(inputs, deadline_monotonic=deadline)
            output_error: Optional[str] = None
            task_status = RunStatus.SUCCESS
        except TimeoutError as exc:
            output = None
            output_error = f"TimeoutError: {exc}"
            task_status = RunStatus.TIMEOUT
            timed_out = True
        except Exception as exc:  # noqa: BLE001 — capture, do not abort batch
            output = None
            output_error = f"{type(exc).__name__}: {exc}"
            task_status = RunStatus.FAILED

        elapsed = time.monotonic() - t0

        # Post-invocation deadline enforcement (cooperative).
        if task_status is RunStatus.SUCCESS and deadline is not None and time.monotonic() > deadline:
            task_status = RunStatus.TIMEOUT
            output_error = output_error or "deadline exceeded after invoke"
            timed_out = True

        evaluation: Optional[Mapping[str, Any]] = None
        if has_reference and task_status is RunStatus.SUCCESS:
            try:
                evaluation = dict(evaluator.evaluate(
                    task_inputs=inputs,
                    component_output=output,
                    reference=reference,
                ))
            except Exception as exc:  # noqa: BLE001
                output_error = f"evaluator: {type(exc).__name__}: {exc}"
                task_status = RunStatus.FAILED

        if output_error is not None:
            errors.append(f"task {task_id}: {output_error}")

        task_results.append(TaskResult(
            task_id=task_id,
            status=task_status,
            output=output,
            evaluation=evaluation,
            error=output_error,
            elapsed_s=elapsed,
            provenance={
                "component": component_name,
                "component_kind": component.kind.value,
                "component_is_simulated": component.kind.is_simulated,
                "seed": seed,
            },
        ))

        if task_status is RunStatus.TIMEOUT:
            break  # stop on first hard timeout

    status = _aggregate_status(task_results, cancelled, timed_out)
    return ExperimentResult(
        experiment=ExperimentId.A,
        status=status,
        run_id=run_id,
        task_results=tuple(task_results),
        metadata=dict(config.get("metadata", {})),
        errors=tuple(errors),
        provenance=_provenance(config, component_name, seed, run_id),
        elapsed_s=time.monotonic() - started_monotonic,
    )


def _aggregate_status(
    task_results: Sequence[TaskResult],
    cancelled: bool,
    timed_out: bool,
) -> RunStatus:
    if cancelled:
        return RunStatus.CANCELLED
    if timed_out:
        return RunStatus.TIMEOUT
    if not task_results:
        return RunStatus.FAILED
    if all(r.status is RunStatus.SUCCESS for r in task_results):
        return RunStatus.SUCCESS
    if any(r.status is RunStatus.SUCCESS for r in task_results):
        return RunStatus.PARTIAL
    return RunStatus.FAILED


def _provenance(
    config: Mapping[str, Any],
    component_name: str,
    seed: int,
    run_id: str,
) -> Mapping[str, Any]:
    return {
        "module": "logic.py",
        "run_id": run_id,
        "seed": seed,
        "config_hash": _config_fingerprint(config),
        "component": component_name,
    }


# ---------------------------------------------------------------------------
# Experiment stubs (B / C / D)
# ---------------------------------------------------------------------------

def _run_experiment_stub(experiment: ExperimentId) -> ExperimentResult:
    raise NotImplementedError(
        f"Experiment {experiment.value} has no implementation; "
        "this module intentionally does not simulate results."
    )


# ---------------------------------------------------------------------------
# Public orchestrator
# ---------------------------------------------------------------------------

def run_experiment(
    experiment: "ExperimentId | str",
    config: Mapping[str, Any],
    *,
    components: Optional[ComponentRegistry] = None,
    evaluator: Optional[Evaluator] = None,
    cancel_token: Optional[CancelToken] = None,
    timeout_s: Optional[float] = None,
    seed: int = 0,
    run_id: Optional[str] = None,
) -> ExperimentResult:
    """Run a supported experiment end-to-end.

    Guarantees
    ----------
    * Never mutates global state.
    * Never executes caller-supplied code.
    * Never reports ``SUCCESS`` when any task failed, timed out, or was
      cancelled (partial failures surface as ``PARTIAL``).
    * Validation failures return a structured ``ExperimentResult`` rather
      than raising, so callers can audit inputs.
    * ``NotImplementedError`` is raised only for declared-but-unimplemented
      experiments (B/C/D) — never silently reported as success.
    """
    started = time.monotonic()
    run_id = run_id or uuid.uuid4().hex
    experiment_id = _coerce_experiment_id(experiment)

    # ----- Reject unknown / unsupported identifiers ------------------------
    if experiment_id is None:
        return ExperimentResult(
            experiment=ExperimentId.A,  # neutral placeholder for typing
            status=RunStatus.INVALID_INPUT,
            run_id=run_id,
            task_results=(),
            metadata={},
            errors=(f"Unknown experiment id: {experiment!r}",),
            provenance={"module": "logic.py", "run_id": run_id},
            elapsed_s=time.monotonic() - started,
        )

    if experiment_id not in SUPPORTED_EXPERIMENTS:
        if experiment_id in DECLARED_EXPERIMENTS:
            # Declared but not implemented: raise — do not fake a result.
            _run_experiment_stub(experiment_id)
        return ExperimentResult(
            experiment=experiment_id,
            status=RunStatus.UNSUPPORTED,
            run_id=run_id,
            task_results=(),
            metadata={},
            errors=(f"Experiment {experiment_id.value} is not supported",),
            provenance={"module": "logic.py", "run_id": run_id},
            elapsed_s=time.monotonic() - started,
        )

    # ----- Validate config -------------------------------------------------
    report = validate_experiment_config(experiment_id, config)
    if not report.ok:
        errors = tuple(
            f"{issue.path}:{issue.code}: {issue.message}"
            for issue in report.issues
        )
        return ExperimentResult(
            experiment=experiment_id,
            status=RunStatus.INVALID_INPUT,
            run_id=run_id,
            task_results=(),
            metadata={},
            errors=errors,
            provenance={"module": "logic.py", "run_id": run_id},
            elapsed_s=time.monotonic() - started,
        )

    if not _is_plain_int(seed):
        return ExperimentResult(
            experiment=experiment_id,
            status=RunStatus.INVALID_INPUT,
            run_id=run_id,
            task_results=(),
            metadata={},
            errors=("seed must be an int",),
            provenance={"module": "logic.py", "run_id": run_id},
            elapsed_s=time.monotonic() - started,
        )

    if timeout_s is not None and (not isinstance(timeout_s, (int, float)) or timeout_s <= 0):
        return ExperimentResult(
            experiment=experiment_id,
            status=RunStatus.INVALID_INPUT,
            run_id=run_id,
            task_results=(),
            metadata={},
            errors=("timeout_s must be a positive number",),
            provenance={"module": "logic.py", "run_id": run_id},
            elapsed_s=time.monotonic() - started,
        )

    # ----- Default injection -----------------------------------------------
    components = components or ComponentRegistry({"identity": IdentityComponent()})
    evaluator = evaluator or NoOpEvaluator()

    # ----- Dispatch --------------------------------------------------------
    if experiment_id is ExperimentId.A:
        return _run_experiment_a(
            config,
            components=components,
            evaluator=evaluator,
            cancel_token=cancel_token,
            timeout_s=float(timeout_s) if timeout_s is not None else None,
            run_id=run_id,
            started_monotonic=started,
            seed=seed,
        )

    # Defensive: unsupported experiments were already filtered above.
    raise AssertionError(f"Unhandled experiment: {experiment_id}")
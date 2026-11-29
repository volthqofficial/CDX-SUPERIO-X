"""
data_validation.py — validation utilities for SUPERIO-X-BENCHMARK.

Purpose
-------
Provide deterministic, dependency-light validation for benchmark inputs,
test definitions, execution reports, imported result files, and experiment
metadata.

Design notes
------------
* All JSON is treated as untrusted input. No code is ever executed.
* Fatal errors and warnings are separated.
* Invalid numeric values (NaN, inf, -inf) are rejected, never silently repaired.
* Missing optional metadata produces warnings, not silent zero-filling.
* The module is intentionally schema-agnostic at the field-name level: it
  validates structure, types, ranges, identifiers, timestamps, and metric
  shapes. Project-specific field maps are supplied via ``SchemaSpec`` so that
  the real JSON registries can be aligned without rewriting validation logic.
* If ``jsonschema`` is installed, it is used only as an optional accelerator
  for structural checks. All other validation is standard-library only.

Integration points
------------------
This module is expected to be imported by:
* benchmark input loaders (``load_benchmark_inputs``)
* test-definition loaders (``load_test_definitions``)
* execution-report writers/readers (``load_execution_report``)
* imported-result parsers (``load_imported_results``)
* experiment metadata services (``load_experiment_metadata``)

See ``__main__`` at the bottom for representative validation cases.
"""

from __future__ import annotations

import json
import math
import os
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping, Sequence

# ---------------------------------------------------------------------------
# Optional dependency handling
# ---------------------------------------------------------------------------

try:
    import jsonschema as _jsonschema  # type: ignore

    _HAS_JSONSCHEMA = True
except ImportError:  # pragma: no cover - optional
    _jsonschema = None
    _HAS_JSONSCHEMA = False


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

MAX_PAYLOAD_BYTES: int = 16 * 1024 * 1024
"""Hard upper bound for untrusted JSON payloads (16 MiB)."""

ALLOWED_EXTENSIONS: frozenset[str] = frozenset({".json", ".jsonl"})
"""File extensions accepted by ``safe_load_json``."""

IDENTIFIER_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$")
"""Conservative identifier pattern: alphanumeric, dot, underscore, hyphen."""

TIMESTAMP_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$"
)
"""ISO-8601-like timestamp pattern. Prefer ``datetime.fromisoformat`` when possible."""


# ---------------------------------------------------------------------------
# Result types
# ---------------------------------------------------------------------------


class Severity(str, Enum):
    """Validation issue severity."""

    FATAL = "fatal"
    WARNING = "warning"


@dataclass(frozen=True)
class ValidationIssue:
    """A single actionable validation finding."""

    severity: Severity
    field: str
    message: str
    record_id: str | None = None
    code: str | None = None

    def __str__(self) -> str:  # pragma: no cover - cosmetic
        rid = f" [{self.record_id}]" if self.record_id else ""
        return f"{self.severity.value.upper()}{rid}: {self.field}: {self.message}"


@dataclass
class ValidationResult:
    """Aggregated validation outcome for one record or one batch."""

    issues: list[ValidationIssue] = field(default_factory=list)

    @property
    def fatal_errors(self) -> list[ValidationIssue]:
        return [i for i in self.issues if i.severity is Severity.FATAL]

    @property
    def warnings(self) -> list[ValidationIssue]:
        return [i for i in self.issues if i.severity is Severity.WARNING]

    @property
    def is_valid(self) -> bool:
        """True only when no fatal errors are present."""
        return not self.fatal_errors

    def add_fatal(self, field: str, message: str, **kwargs: Any) -> None:
        self.issues.append(
            ValidationIssue(Severity.FATAL, field, message, **kwargs)
        )

    def add_warning(self, field: str, message: str, **kwargs: Any) -> None:
        self.issues.append(
            ValidationIssue(Severity.WARNING, field, message, **kwargs)
        )

    def raise_if_fatal(self, context: str = "") -> None:
        """Raise ``ValueError`` if any fatal error exists."""
        if self.fatal_errors:
            lines = [str(i) for i in self.fatal_errors]
            prefix = f"{context}: " if context else ""
            raise ValueError(prefix + "; ".join(lines))


# ---------------------------------------------------------------------------
# Schema specification (lightweight, project-specific field mapping)
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class SchemaSpec:
    """
    Declarative mapping of project-specific field names.

    This allows the validation logic to remain stable while field names
    differ between benchmark inputs, test definitions, reports, imported
    results, and experiment metadata.
    """

    required_fields: tuple[str, ...] = ()
    optional_fields: tuple[str, ...] = ()
    identifier_field: str | None = None
    timestamp_field: str | None = None
    metrics_field: str | None = None
    categories_field: str | None = None
    dataset_field: str | None = None
    allowed_categories: frozenset[str] | None = None


# Default specs are deliberately minimal. They should be tightened once the
# real JSON registries are inspected. They do not contradict common benchmark
# shapes and do not invent required fields that are absent in typical reports.
BENCHMARK_INPUT_SPEC = SchemaSpec(
    required_fields=("input_id",),
    optional_fields=("category", "dataset", "prompt", "metadata"),
    identifier_field="input_id",
    dataset_field="dataset",
    categories_field="category",
)

TEST_DEFINITION_SPEC = SchemaSpec(
    required_fields=("test_id", "input_id"),
    optional_fields=("expected_output", "timeout_s", "weight", "metadata"),
    identifier_field="test_id",
)

EXECUTION_REPORT_SPEC = SchemaSpec(
    required_fields=("run_id", "test_id", "status"),
    optional_fields=(
        "started_at",
        "finished_at",
        "duration_s",
        "metrics",
        "error",
        "metadata",
    ),
    identifier_field="run_id",
    timestamp_field="finished_at",
    metrics_field="metrics",
)

IMPORTED_RESULT_SPEC = SchemaSpec(
    required_fields=("run_id", "test_id", "score"),
    optional_fields=("metrics", "finished_at", "metadata", "model_id"),
    identifier_field="run_id",
    timestamp_field="finished_at",
    metrics_field="metrics",
)

EXPERIMENT_METADATA_SPEC = SchemaSpec(
    required_fields=("experiment_id", "created_at"),
    optional_fields=("description", "owner", "tags", "dataset_id", "model_id"),
    identifier_field="experiment_id",
    timestamp_field="created_at",
    dataset_field="dataset_id",
)


# ---------------------------------------------------------------------------
# Safe I/O helpers
# ---------------------------------------------------------------------------


def validate_path(path: str | os.PathLike[str], base_dir: str | os.PathLike[str] | None = None) -> Path:
    """
    Resolve *path* and reject traversal or unsupported extensions.

    Parameters
    ----------
    path:
        Candidate path to a JSON/JSONL payload.
    base_dir:
        If provided, the resolved path must remain inside this directory.

    Returns
    -------
    pathlib.Path
        Resolved, safe path.

    Raises
    ------
    ValueError
        If the path escapes *base_dir* or has an unsupported extension.
    """
    candidate = Path(path).expanduser()
    if candidate.suffix.lower() not in ALLOWED_EXTENSIONS:
        raise ValueError(
            f"unsupported file extension {candidate.suffix!r}; "
            f"allowed: {sorted(ALLOWED_EXTENSIONS)}"
        )

    resolved = candidate.resolve()
    if base_dir is not None:
        base = Path(base_dir).resolve()
        try:
            resolved.relative_to(base)
        except ValueError as exc:
            raise ValueError(
                f"path escapes allowed base directory: {resolved} not under {base}"
            ) from exc

    return resolved


def safe_load_json(
    source: str | os.PathLike[str] | bytes,
    *,
    base_dir: str | os.PathLike[str] | None = None,
    max_bytes: int = MAX_PAYLOAD_BYTES,
) -> Any:
    """
    Load JSON from an untrusted path or byte payload with size and path checks.

    Parameters
    ----------
    source:
        File path, bytes, or already-decoded JSON-compatible object.
    base_dir:
        Optional containment directory for path-based sources.
    max_bytes:
        Maximum accepted payload size in bytes.

    Returns
    -------
    Any
        Parsed JSON value.

    Raises
    ------
    ValueError
        On unsafe paths, oversized payloads, invalid JSON, or unsupported types.
    """
    if isinstance(source, (bytes, bytearray)):
        raw = bytes(source)
        if len(raw) > max_bytes:
            raise ValueError(
                f"payload exceeds maximum size of {max_bytes} bytes ({len(raw)} bytes)"
            )
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError(f"invalid JSON payload: {exc}") from exc

    if isinstance(source, (str, os.PathLike)):
        safe_path = validate_path(source, base_dir=base_dir)
        size = safe_path.stat().st_size
        if size > max_bytes:
            raise ValueError(
                f"file {safe_path} exceeds maximum size of {max_bytes} bytes ({size} bytes)"
            )
        try:
            with safe_path.open("r", encoding="utf-8") as fh:
                return json.load(fh)
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError(f"invalid JSON file {safe_path}: {exc}") from exc

    # Already-decoded object: accept and let structural validation handle it.
    if isinstance(source, (dict, list)):
        return source

    raise TypeError(
        f"unsupported source type {type(source).__name__}; expected path, bytes, dict, or list"
    )


# ---------------------------------------------------------------------------
# Primitive validators
# ---------------------------------------------------------------------------


def _is_non_empty_string(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _validate_identifier(
    value: Any, field: str, result: ValidationResult, *, record_id: str | None = None
) -> None:
    if not _is_non_empty_string(value):
        result.add_fatal(field, "must be a non-empty string", record_id=record_id)
        return
    if not IDENTIFIER_RE.match(value):
        result.add_fatal(
            field,
            f"invalid identifier {value!r}; expected pattern {IDENTIFIER_RE.pattern}",
            record_id=record_id,
        )


def _validate_timestamp(
    value: Any, field: str, result: ValidationResult, *, record_id: str | None = None
) -> None:
    if value is None:
        result.add_warning(field, "optional timestamp is missing", record_id=record_id)
        return
    if not isinstance(value, str):
        result.add_fatal(field, "timestamp must be a string", record_id=record_id)
        return
    if not TIMESTAMP_RE.match(value):
        result.add_fatal(
            field,
            f"timestamp {value!r} does not match ISO-8601-like pattern",
            record_id=record_id,
        )
        return
    # Deeper parse when possible.
    normalised = value.replace(" ", "T")
    if normalised.endswith("Z"):
        normalised = normalised[:-1] + "+00:00"
    try:
        datetime.fromisoformat(normalised)
    except ValueError as exc:
        result.add_fatal(
            field,
            f"timestamp {value!r} is not parseable: {exc}",
            record_id=record_id,
        )


def _validate_finite_number(
    value: Any, field: str, result: ValidationResult, *, record_id: str | None = None
) -> None:
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        result.add_fatal(field, "must be a number", record_id=record_id)
        return
    if not math.isfinite(value):
        result.add_fatal(
            field,
            f"non-finite numeric value {value!r} is not allowed",
            record_id=record_id,
        )


def _validate_metric_value(
    value: Any,
    field: str,
    result: ValidationResult,
    *,
    record_id: str | None = None,
    depth: int = 0,
) -> None:
    """Recursively validate a metric structure, rejecting non-finite numbers."""
    if depth > 8:
        result.add_fatal(field, "metric nesting exceeds maximum depth", record_id=record_id)
        return

    if isinstance(value, Mapping):
        for key, child in value.items():
            if not isinstance(key, str) or not key.strip():
                result.add_fatal(
                    f"{field}.<key>",
                    f"metric key must be a non-empty string, got {key!r}",
                    record_id=record_id,
                )
                continue
            _validate_metric_value(
                child,
                f"{field}.{key}",
                result,
                record_id=record_id,
                depth=depth + 1,
            )
        return

    if isinstance(value, Sequence) and not isinstance(value, (str, bytes, bytearray)):
        for idx, child in enumerate(value):
            _validate_metric_value(
                child,
                f"{field}[{idx}]",
                result,
                record_id=record_id,
                depth=depth + 1,
            )
        return

    if isinstance(value, bool):
        result.add_fatal(
            field,
            "boolean values are not accepted as metric numbers",
            record_id=record_id,
        )
        return

    if isinstance(value, (int, float)):
        if not math.isfinite(value):
            result.add_fatal(
                field,
                f"non-finite numeric value {value!r} is not allowed",
                record_id=record_id,
            )
        return

    if value is None:
        result.add_fatal(
            field,
            "null values are not accepted as metric values; omit the field instead",
            record_id=record_id,
        )
        return

    result.add_fatal(
        field,
        f"unsupported metric value type {type(value).__name__}; "
        "expected number, mapping, or sequence",
        record_id=record_id,
    )


def _validate_required_fields(
    record: Mapping[str, Any],
    spec: SchemaSpec,
    result: ValidationResult,
    *,
    record_id: str | None = None,
) -> None:
    for field_name in spec.required_fields:
        if field_name not in record or record[field_name] is None:
            result.add_fatal(
                field_name,
                f"required field {field_name!r} is missing or null",
                record_id=record_id,
            )


def _validate_optional_fields(
    record: Mapping[str, Any],
    spec: SchemaSpec,
    result: ValidationResult,
    *,
    record_id: str | None = None,
) -> None:
    for field_name in spec.optional_fields:
        if field_name not in record:
            result.add_warning(
                field_name,
                f"optional field {field_name!r} is absent; downstream consumers "
                "must not treat this as zero or success",
                record_id=record_id,
            )


# ---------------------------------------------------------------------------
# Public validators
# ---------------------------------------------------------------------------


def validate_benchmark_input(
    record: Any, *, spec: SchemaSpec = BENCHMARK_INPUT_SPEC
) -> ValidationResult:
    """
    Validate one benchmark input record.

    Rejects malformed structures, unsafe identifiers, missing required fields,
    and inconsistent dataset metadata. Missing optional metadata produces
    warnings.
    """
    result = ValidationResult()
    if not isinstance(record, Mapping):
        result.add_fatal("<record>", "benchmark input must be a JSON object")
        return result

    rid = record.get(spec.identifier_field) if spec.identifier_field else None
    record_id = rid if isinstance(rid, str) else None

    _validate_required_fields(record, spec, result, record_id=record_id)
    _validate_optional_fields(record, spec, result, record_id=record_id)

    if spec.identifier_field and spec.identifier_field in record:
        _validate_identifier(
            record[spec.identifier_field], spec.identifier_field, result, record_id=record_id
        )

    # Dataset metadata (optional; warn if absent, validate if present).
    if spec.dataset_field and spec.dataset_field in record:
        dataset = record[spec.dataset_field]
        if not isinstance(dataset, Mapping):
            result.add_fatal(
                spec.dataset_field,
                "dataset metadata must be an object",
                record_id=record_id,
            )
        else:
            for key in ("name", "version"):
                if key not in dataset:
                    result.add_warning(
                        f"{spec.dataset_field}.{key}",
                        f"dataset metadata is missing {key!r}",
                        record_id=record_id,
                    )

    # Category reference (if present).
    if spec.categories_field and spec.categories_field in record:
        category = record[spec.categories_field]
        if not isinstance(category, str):
            result.add_fatal(
                spec.categories_field,
                "category reference must be a string",
                record_id=record_id,
            )
        elif spec.allowed_categories is not None and category not in spec.allowed_categories:
            result.add_fatal(
                spec.categories_field,
                f"category {category!r} is not in allowed set "
                f"{sorted(spec.allowed_categories)}",
                record_id=record_id,
            )

    # Reject unexpected top-level structures that look like accidental nesting.
    for key, value in record.items():
        if key in spec.required_fields or key in spec.optional_fields:
            continue
        if isinstance(value, (dict, list)) and key not in spec.optional_fields:
            # Unknown structured fields are permitted but flagged for review.
            result.add_warning(
                key,
                "unknown structured field; confirm against the registry schema",
                record_id=record_id,
            )

    return result


def validate_test_definition(
    record: Any, *, spec: SchemaSpec = TEST_DEFINITION_SPEC
) -> ValidationResult:
    """Validate one test-definition record."""
    result = ValidationResult()
    if not isinstance(record, Mapping):
        result.add_fatal("<record>", "test definition must be a JSON object")
        return result

    rid = record.get(spec.identifier_field) if spec.identifier_field else None
    record_id = rid if isinstance(rid, str) else None

    _validate_required_fields(record, spec, result, record_id=record_id)
    _validate_optional_fields(record, spec, result, record_id=record_id)

    for field_name in (spec.identifier_field, "input_id"):
        if field_name and field_name in record:
            _validate_identifier(record[field_name], field_name, result, record_id=record_id)

    if "timeout_s" in record and record["timeout_s"] is not None:
        _validate_finite_number("timeout_s", "timeout_s", result, record_id=record_id)
        if isinstance(record["timeout_s"], (int, float)) and record["timeout_s"] <= 0:
            result.add_fatal("timeout_s", "timeout must be positive", record_id=record_id)

    if "weight" in record and record["weight"] is not None:
        _validate_finite_number("weight", "weight", result, record_id=record_id)
        if isinstance(record["weight"], (int, float)) and record["weight"] < 0:
            result.add_fatal("weight", "weight must be non-negative", record_id=record_id)

    return result


def validate_execution_report(
    record: Any, *, spec: SchemaSpec = EXECUTION_REPORT_SPEC
) -> ValidationResult:
    """Validate one execution-report record."""
    result = ValidationResult()
    if not isinstance(record, Mapping):
        result.add_fatal("<record>", "execution report must be a JSON object")
        return result

    rid = record.get(spec.identifier_field) if spec.identifier_field else None
    record_id = rid if isinstance(rid, str) else None

    _validate_required_fields(record, spec, result, record_id=record_id)
    _validate_optional_fields(record, spec, result, record_id=record_id)

    if spec.identifier_field and spec.identifier_field in record:
        _validate_identifier(
            record[spec.identifier_field], spec.identifier_field, result, record_id=record_id
        )
    if "test_id" in record:
        _validate_identifier(record["test_id"], "test_id", result, record_id=record_id)

    if spec.timestamp_field and spec.timestamp_field in record:
        _validate_timestamp(
            record[spec.timestamp_field], spec.timestamp_field, result, record_id=record_id
        )
    if "started_at" in record and record["started_at"] is not None:
        _validate_timestamp("started_at", "started_at", result, record_id=record_id)

    if "duration_s" in record and record["duration_s"] is not None:
        _validate_finite_number("duration_s", "duration_s", result, record_id=record_id)
        if isinstance(record["duration_s"], (int, float)) and record["duration_s"] < 0:
            result.add_fatal(
                "duration_s", "duration must be non-negative", record_id=record_id
            )

    if spec.metrics_field and spec.metrics_field in record:
        _validate_metric_value(
            record[spec.metrics_field], spec.metrics_field, result, record_id=record_id
        )

    if "status" in record:
        status = record["status"]
        if not isinstance(status, str) or status.upper() not in {
            "PASS",
            "FAIL",
            "TIMEOUT",
            "ERROR",
            "SKIPPED",
            "RUNNING",
        }:
            result.add_fatal(
                "status",
                f"unsupported status {status!r}; expected one of "
                "PASS, FAIL, TIMEOUT, ERROR, SKIPPED, RUNNING",
                record_id=record_id,
            )

    return result


def validate_imported_result(
    record: Any, *, spec: SchemaSpec = IMPORTED_RESULT_SPEC
) -> ValidationResult:
    """
    Validate one imported result record.

    Imported results are treated as untrusted external input. Scores must be
    finite numbers and are never coerced from ``None`` or missing fields.
    """
    result = ValidationResult()
    if not isinstance(record, Mapping):
        result.add_fatal("<record>", "imported result must be a JSON object")
        return result

    rid = record.get(spec.identifier_field) if spec.identifier_field else None
    record_id = rid if isinstance(rid, str) else None

    _validate_required_fields(record, spec, result, record_id=record_id)
    _validate_optional_fields(record, spec, result, record_id=record_id)

    if spec.identifier_field and spec.identifier_field in record:
        _validate_identifier(
            record[spec.identifier_field], spec.identifier_field, result, record_id=record_id
        )
    if "test_id" in record:
        _validate_identifier(record["test_id"], "test_id", result, record_id=record_id)

    if "score" in record:
        _validate_finite_number("score", "score", result, record_id=record_id)

    if spec.timestamp_field and spec.timestamp_field in record:
        _validate_timestamp(
            record[spec.timestamp_field], spec.timestamp_field, result, record_id=record_id
        )

    if spec.metrics_field and spec.metrics_field in record:
        _validate_metric_value(
            record[spec.metrics_field], spec.metrics_field, result, record_id=record_id
        )

    # Detect accidental identity mismatches early.
    if "run_id" in record and "test_id" in record:
        if str(record["run_id"]) == str(record["test_id"]):
            result.add_warning(
                "run_id/test_id",
                "run_id and test_id are identical; confirm this is intentional",
                record_id=record_id,
            )

    return result


def validate_experiment_metadata(
    record: Any, *, spec: SchemaSpec = EXPERIMENT_METADATA_SPEC
) -> ValidationResult:
    """Validate one experiment-metadata record."""
    result = ValidationResult()
    if not isinstance(record, Mapping):
        result.add_fatal("<record>", "experiment metadata must be a JSON object")
        return result

    rid = record.get(spec.identifier_field) if spec.identifier_field else None
    record_id = rid if isinstance(rid, str) else None

    _validate_required_fields(record, spec, result, record_id=record_id)
    _validate_optional_fields(record, spec, result, record_id=record_id)

    if spec.identifier_field and spec.identifier_field in record:
        _validate_identifier(
            record[spec.identifier_field], spec.identifier_field, result, record_id=record_id
        )

    if spec.timestamp_field and spec.timestamp_field in record:
        _validate_timestamp(
            record[spec.timestamp_field], spec.timestamp_field, result, record_id=record_id
        )

    if spec.dataset_field and spec.dataset_field in record:
        dataset_id = record[spec.dataset_field]
        if not _is_non_empty_string(dataset_id):
            result.add_fatal(
                spec.dataset_field,
                "dataset identifier must be a non-empty string",
                record_id=record_id,
            )

    return result


# ---------------------------------------------------------------------------
# Batch validation
# ---------------------------------------------------------------------------


def validate_batch(
    records: Iterable[Any],
    validator: Callable[[Any], ValidationResult],
    *,
    source_name: str = "<batch>",
) -> ValidationResult:
    """
    Validate an iterable of records using *validator*.

    Record-level issues are prefixed with the record index so that the
    relevant record can be identified actionably.
    """
    aggregate = ValidationResult()
    for index, record in enumerate(records):
        result = validator(record)
        for issue in result.issues:
            aggregate.issues.append(
                ValidationIssue(
                    severity=issue.severity,
                    field=f"{source_name}[{index}].{issue.field}",
                    message=issue.message,
                    record_id=issue.record_id,
                    code=issue.code,
                )
            )
    return aggregate


# ---------------------------------------------------------------------------
# Representative validation cases
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    # Case 1: valid benchmark input
    valid_input = {
        "input_id": "BENCH-001",
        "category": "reasoning",
        "dataset": {"name": "superio-x", "version": "2026.1"},
    }
    result = validate_benchmark_input(valid_input)
    assert result.is_valid, result.issues

    # Case 2: missing required field
    invalid_input = {"category": "reasoning"}
    result = validate_benchmark_input(invalid_input)
    assert not result.is_valid
    assert any(i.field == "input_id" for i in result.fatal_errors)

    # Case 3: non-finite score in imported result
    imported = {"run_id": "run-1", "test_id": "test-1", "score": float("nan")}
    result = validate_imported_result(imported)
    assert not result.is_valid
    assert any("non-finite" in i.message for i in result.fatal_errors)

    # Case 4: missing optional metadata produces warning, not fatal
    report = {"run_id": "run-1", "test_id": "test-1", "status": "PASS"}
    result = validate_execution_report(report)
    assert result.is_valid
    assert result.warnings  # missing started_at / finished_at are warnings

    # Case 5: unsafe path is rejected
    try:
        validate_path("/tmp/../../etc/passwd", base_dir="/tmp/benchmark")
        raise AssertionError("expected ValueError")
    except ValueError:
        pass

    print("representative validation cases passed")
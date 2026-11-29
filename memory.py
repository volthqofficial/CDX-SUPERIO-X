"""
memory.py — explicit experiment memory for SUPERIO-X-BENCHMARK.

Storage contract
----------------
All records are JSON files under a single root directory. Each record is
addressed by a stable identifier. Writes are atomic. Reads are side-effect
free. Historical results are append-only: supersede a result by creating a
new result with a `supersedes` field.

Schema versions
---------------
SCHEMA_VERSION = 1
Records carrying a different major schema version are rejected on read and
write unless `allow_incompatible=True` is passed to a read method (write
rejects incompatible versions unconditionally).

Provenance
----------
Every persisted record carries:
  - id
  - schema_version
  - created_at (ISO-8601 UTC)
  - updated_at (ISO-8601 UTC, may equal created_at)
  - provenance (free-form dict; required to contain at least "source")
"""

from __future__ import annotations

import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

__all__ = [
    "MemoryStore",
    "MemoryError",
    "RecordNotFoundError",
    "DuplicateRecordError",
    "SchemaMismatchError",
    "StorageError",
    "ValidationError",
    "SCHEMA_VERSION",
]

SCHEMA_VERSION = 1

# ---------------------------------------------------------------------------
# Errors
# ---------------------------------------------------------------------------

class MemoryError(Exception):
    """Base class for all memory-layer errors."""


class RecordNotFoundError(MemoryError):
    """Raised when a requested identifier does not exist."""


class DuplicateRecordError(MemoryError):
    """Raised when creating a record whose identifier already exists."""


class SchemaMismatchError(MemoryError):
    """Raised when a record's schema version is incompatible."""


class StorageError(MemoryError):
    """Raised for filesystem-level failures (permissions, IO, etc.)."""


class ValidationError(MemoryError):
    """Raised when a record fails structural or safety validation."""


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
_SENSITIVE_KEY_RE = re.compile(
    r"(email|phone|ssn|password|token|secret|address|dob|credit.?card)",
    re.IGNORECASE,
)

_DOMAINS = ("experiments", "results", "models", "trainings", "runners")


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _validate_id(identifier: str, kind: str = "record") -> str:
    if not isinstance(identifier, str) or not identifier:
        raise ValidationError(f"{kind} id must be a non-empty string")
    if not _ID_RE.match(identifier):
        raise ValidationError(
            f"invalid {kind} id {identifier!r}: only letters, digits, '.', '_', '-' allowed"
        )
    return identifier


def _reject_sensitive(data: Any, path: str = "$") -> None:
    """Recursively reject dict keys that look like sensitive user data."""
    if isinstance(data, dict):
        for key, value in data.items():
            if _SENSITIVE_KEY_RE.search(str(key)):
                raise ValidationError(
                    f"sensitive key {key!r} found at {path}; memory must not retain user PII"
                )
            _reject_sensitive(value, f"{path}.{key}")
    elif isinstance(data, list):
        for index, item in enumerate(data):
            _reject_sensitive(item, f"{path}[{index}]")


def _require_keys(record: Dict[str, Any], keys: Iterable[str], kind: str) -> None:
    missing = [key for key in keys if key not in record]
    if missing:
        raise ValidationError(f"{kind} is missing required field(s): {', '.join(missing)}")


def _check_schema(record: Dict[str, Any], kind: str) -> None:
    if record.get("schema_version") != SCHEMA_VERSION:
        raise SchemaMismatchError(
            f"{kind} has schema_version={record.get('schema_version')!r}, "
            f"expected {SCHEMA_VERSION}"
        )


# ---------------------------------------------------------------------------
# MemoryStore
# ---------------------------------------------------------------------------

class MemoryStore:
    """
    Explicit, local-JSON memory for SUPERIO-X-BENCHMARK.

    Parameters
    ----------
    root_dir:
        Directory that will contain the memory tree. Created if it does not
        exist. Defaults to ``./.superio_x_memory``.
    readonly:
        When True, every write method raises ``StorageError``. Read methods
        remain available.
    """

    def __init__(self, root_dir: str | os.PathLike[str] = "./.superio_x_memory",
                 readonly: bool = False) -> None:
        self.root = Path(root_dir).expanduser().resolve()
        self.readonly = bool(readonly)
        try:
            for domain in _DOMAINS:
                (self.root / domain).mkdir(parents=True, exist_ok=True)
            (self.root / "_meta").mkdir(parents=True, exist_ok=True)
            self._ensure_schema_marker()
        except OSError as exc:
            raise StorageError(f"cannot initialise memory root {self.root}: {exc}") from exc

    # -- storage primitives -------------------------------------------------

    def _ensure_schema_marker(self) -> None:
        marker = self.root / "_meta" / "schema.json"
        if marker.exists():
            return
        payload = {
            "schema_version": SCHEMA_VERSION,
            "created_at": _utc_now(),
            "description": "SUPERIO-X-BENCHMARK memory schema marker",
        }
        self._atomic_write(marker, payload)

    def _path_for(self, domain: str, record_id: str) -> Path:
        if domain not in _DOMAINS:
            raise ValidationError(f"unknown memory domain {domain!r}")
        _validate_id(record_id, domain[:-1])
        path = (self.root / domain / f"{record_id}.json").resolve()
        # Defence-in-depth: ensure the resolved path stays under the domain dir.
        domain_root = (self.root / domain).resolve()
        if domain_root not in path.parents and path.parent != domain_root:
            raise ValidationError(f"unsafe path for {domain}/{record_id!r}")
        return path

    def _atomic_write(self, path: Path, payload: Dict[str, Any]) -> None:
        if self.readonly:
            raise StorageError("MemoryStore is read-only")
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp_name = tempfile.mkstemp(
                prefix=f".{path.name}.", suffix=".tmp", dir=str(path.parent)
            )
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(payload, handle, indent=2, ensure_ascii=False, sort_keys=True)
                handle.write("\n")
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(tmp_name, path)
        except OSError as exc:
            raise StorageError(f"failed to write {path}: {exc}") from exc

    def _read_json(self, path: Path, kind: str) -> Dict[str, Any]:
        if not path.exists():
            raise RecordNotFoundError(f"{kind} not found: {path.name}")
        try:
            with path.open("r", encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, json.JSONDecodeError) as exc:
            raise StorageError(f"cannot read {kind} {path.name}: {exc}") from exc
        if not isinstance(data, dict):
            raise StorageError(f"{kind} {path.name} is not a JSON object")
        return data

    def _list_records(self, domain: str) -> List[Dict[str, Any]]:
        directory = self.root / domain
        records: List[Dict[str, Any]] = []
        for path in sorted(directory.glob("*.json")):
            try:
                record = self._read_json(path, domain[:-1])
                if record.get("schema_version") == SCHEMA_VERSION:
                    records.append(record)
            except MemoryError:
                # Malformed or incompatible records are skipped in listings;
                # use get_* for explicit error surfacing.
                continue
        return records

    # -- generic validation -------------------------------------------------

    def _prepare_record(self, domain: str, record: Dict[str, Any]) -> Dict[str, Any]:
        _reject_sensitive(record)
        now = _utc_now()
        prepared = dict(record)
        prepared["schema_version"] = SCHEMA_VERSION
        prepared.setdefault("created_at", now)
        prepared["updated_at"] = now
        provenance = prepared.get("provenance")
        if not isinstance(provenance, dict) or "source" not in provenance:
            raise ValidationError(
                "record.provenance must be a dict containing at least 'source'"
            )
        return prepared

    def _assert_writable(self) -> None:
        if self.readonly:
            raise StorageError("MemoryStore is read-only; write operations are disabled")

    # =======================================================================
    # READ-ONLY OPERATIONS
    # =======================================================================

    def get_experiment(self, experiment_id: str) -> Dict[str, Any]:
        """Retrieve one experiment record by stable id."""
        path = self._path_for("experiments", experiment_id)
        record = self._read_json(path, "experiment")
        _check_schema(record, "experiment")
        return record

    def list_experiments(self) -> List[Dict[str, Any]]:
        """List all readable experiment records (malformed records skipped)."""
        return self._list_records("experiments")

    def get_result(self, result_id: str) -> Dict[str, Any]:
        """Retrieve one historical result by stable id."""
        path = self._path_for("results", result_id)
        record = self._read_json(path, "result")
        _check_schema(record, "result")
        return record

    def list_results(self, experiment_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        List historical results, optionally filtered by experiment_id.
        Results are returned in file-name order; sort explicitly if needed.
        """
        records = self._list_records("results")
        if experiment_id is not None:
            records = [r for r in records if r.get("experiment_id") == experiment_id]
        return records

    def get_model(self, model_id: str) -> Dict[str, Any]:
        """Retrieve one model-registry entry (metadata only)."""
        path = self._path_for("models", model_id)
        record = self._read_json(path, "model")
        _check_schema(record, "model")
        return record

    def list_models(self) -> List[Dict[str, Any]]:
        return self._list_records("models")

    def get_training(self, training_id: str) -> Dict[str, Any]:
        """Retrieve one training-registry entry (metadata only)."""
        path = self._path_for("trainings", training_id)
        record = self._read_json(path, "training")
        _check_schema(record, "training")
        return record

    def list_trainings(self, model_id: Optional[str] = None) -> List[Dict[str, Any]]:
        records = self._list_records("trainings")
        if model_id is not None:
            records = [r for r in records if r.get("model_id") == model_id]
        return records

    def get_runner(self, runner_id: str) -> Dict[str, Any]:
        """Retrieve one runner-interface descriptor."""
        path = self._path_for("runners", runner_id)
        record = self._read_json(path, "runner")
        _check_schema(record, "runner")
        return record

    def list_runners(self) -> List[Dict[str, Any]]:
        return self._list_records("runners")

    # =======================================================================
    # EXPLICIT WRITE OPERATIONS
    # =======================================================================

    def create_experiment(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """
        Persist a new experiment. ``record`` must contain ``id`` and
        ``provenance``; ``name`` and ``config`` are strongly recommended.
        Fails if the identifier already exists.
        """
        self._assert_writable()
        _require_keys(record, ("id",), "experiment")
        experiment_id = _validate_id(record["id"], "experiment")
        prepared = self._prepare_record("experiments", record)
        path = self._path_for("experiments", experiment_id)
        if path.exists():
            raise DuplicateRecordError(f"experiment already exists: {experiment_id}")
        self._atomic_write(path, prepared)
        return prepared

    def update_experiment(
        self,
        experiment_id: str,
        patch: Dict[str, Any],
        *,
        allow_overwrite: bool = False,
    ) -> Dict[str, Any]:
        """
        Explicitly update an experiment's metadata.

        By default the method refuses to overwrite existing keys whose names
        are not in ``patch``. Pass ``allow_overwrite=True`` to merge patch keys
        over the existing record. Historical result records are never touched
        by this method.
        """
        self._assert_writable()
        if not allow_overwrite:
            raise ValidationError(
                "update_experiment requires allow_overwrite=True; "
                "silent mutation of experiment metadata is not permitted"
            )
        _validate_id(experiment_id, "experiment")
        existing = self.get_experiment(experiment_id)
        merged = {**existing, **patch}
        merged["id"] = experiment_id
        prepared = self._prepare_record("experiments", merged)
        self._atomic_write(self._path_for("experiments", experiment_id), prepared)
        return prepared

    def create_result(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """
        Persist a new historical result. Must contain ``id``, ``experiment_id``,
        ``metrics``, and ``provenance``. To supersede an existing result, include
        ``supersedes`` pointing at the old result_id; the old record is left
        untouched.
        """
        self._assert_writable()
        _require_keys(record, ("id", "experiment_id", "metrics"), "result")
        result_id = _validate_id(record["id"], "result")
        _validate_id(record["experiment_id"], "experiment")
        if not isinstance(record["metrics"], dict):
            raise ValidationError("result.metrics must be a dict")
        prepared = self._prepare_record("results", record)
        path = self._path_for("results", result_id)
        if path.exists():
            raise DuplicateRecordError(f"result already exists: {result_id}")
        self._atomic_write(path, prepared)
        return prepared

    def create_model(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Register a model entry (metadata only; never stores weights)."""
        self._assert_writable()
        _require_keys(record, ("id",), "model")
        model_id = _validate_id(record["id"], "model")
        prepared = self._prepare_record("models", record)
        path = self._path_for("models", model_id)
        if path.exists():
            raise DuplicateRecordError(f"model already exists: {model_id}")
        self._atomic_write(path, prepared)
        return prepared

    def create_training(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Register a training run (metadata only; does not execute training)."""
        self._assert_writable()
        _require_keys(record, ("id", "model_id"), "training")
        training_id = _validate_id(record["id"], "training")
        _validate_id(record["model_id"], "model")
        prepared = self._prepare_record("trainings", record)
        path = self._path_for("trainings", training_id)
        if path.exists():
            raise DuplicateRecordError(f"training already exists: {training_id}")
        self._atomic_write(path, prepared)
        return prepared

    def create_runner(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Register a runner-interface descriptor."""
        self._assert_writable()
        _require_keys(record, ("id",), "runner")
        runner_id = _validate_id(record["id"], "runner")
        prepared = self._prepare_record("runners", record)
        path = self._path_for("runners", runner_id)
        if path.exists():
            raise DuplicateRecordError(f"runner already exists: {runner_id}")
        self._atomic_write(path, prepared)
        return prepared

    def delete_record(self, domain: str, record_id: str, *, confirm: bool = False) -> None:
        """
        Explicitly delete a record. Deletion is disabled unless ``confirm=True``.
        Experiments should normally be archived by setting a status field rather
        than deleted; this method exists for controlled cleanup only.
        """
        self._assert_writable()
        if not confirm:
            raise ValidationError(
                "delete_record requires confirm=True; deletion is never implicit"
            )
        path = self._path_for(domain, record_id)
        if not path.exists():
            raise RecordNotFoundError(f"{domain}/{record_id} not found")
        try:
            path.unlink()
        except OSError as exc:
            raise StorageError(f"failed to delete {path}: {exc}") from exc
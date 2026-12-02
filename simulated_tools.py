"""simulated_tools.py

Deterministic, offline tool simulations for SUPERIO-X-BENCHMARK.

Design invariants
-----------------
* Every result carries ``simulation.is_simulated == True`` and explicit
  ``provenance`` making clear it was NOT produced by a live external service.
* No shell execution, network I/O, filesystem access, or dynamic code eval.
* Deterministic by default. Seeded variation (``rand.bytes``) is opt-in and
  per-call; no global RNG is consulted.
* No module-level mutable state; all state lives on ``ToolRegistry`` instances.
* Failure modes (invalid args, missing args, unknown tool, unavailable tool,
  simulated timeouts, forced errors) are first-class and testable.
"""

from __future__ import annotations

import ast
import hashlib
import math
import re
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Tuple

__all__ = [
    "TOOL_VERSION",
    "SIMULATION_SOURCE",
    "DEFAULT_CLOCK_UTC",
    "ERROR_CODES",
    "SimulatedToolError",
    "ToolSpec",
    "ToolResult",
    "ToolContext",
    "ToolRegistry",
    "build_default_registry",
    "build_empty_registry",
    "DEFAULT_TABLES",
    "DEFAULT_CORPUS",
    "self_test",
]

TOOL_VERSION = "1.0.0"
SIMULATION_SOURCE = "simulated_tools"
DEFAULT_CLOCK_UTC = "2024-01-01T00:00:00+00:00"

ERROR_CODES = frozenset({
    "INVALID_ARGUMENTS",
    "MISSING_ARGUMENT",
    "UNSUPPORTED_OPERATION",
    "RESOURCE_UNAVAILABLE",
    "TOOL_UNAVAILABLE",
    "TIMEOUT",
    "EXECUTION_ERROR",
})

SIMULATION_NOTICE = (
    "Synthetic result from a controlled simulation. "
    "NOT data from a live external service."
)

# ---------------------------------------------------------------------------
# Errors and data types
# ---------------------------------------------------------------------------


class SimulatedToolError(Exception):
    """Internal exception raised by tool handlers; surfaced as structured error."""

    def __init__(self, code: str, message: str, details: Optional[Mapping[str, Any]] = None):
        super().__init__(message)
        self.code = str(code)
        self.message = str(message)
        self.details = dict(details or {})


@dataclass(frozen=True)
class ToolSpec:
    tool_id: str
    version: str
    description: str
    input_schema: Mapping[str, Any]
    output_schema: Mapping[str, Any]
    tags: Tuple[str, ...] = ()
    simulated_latency_ms: int = 0
    deterministic: bool = True


@dataclass(frozen=True)
class ToolContext:
    now_utc: str
    seed: Optional[int]
    tables: Mapping[str, Mapping[str, Any]]
    corpus: Sequence[Mapping[str, Any]]


@dataclass(frozen=True)
class ToolResult:
    tool: str
    version: str
    ok: bool
    data: Optional[Mapping[str, Any]]
    error: Optional[Mapping[str, Any]]
    simulation: Mapping[str, Any]
    provenance: Mapping[str, Any]
    latency_ms: int
    seed: Optional[int]
    generated_at: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "tool": self.tool,
            "version": self.version,
            "ok": self.ok,
            "data": dict(self.data) if self.data is not None else None,
            "error": dict(self.error) if self.error is not None else None,
            "simulation": dict(self.simulation),
            "provenance": dict(self.provenance),
            "latency_ms": self.latency_ms,
            "seed": self.seed,
            "generated_at": self.generated_at,
        }


# ---------------------------------------------------------------------------
# Argument validators
# ---------------------------------------------------------------------------


def _require_mapping(args: Any) -> Mapping[str, Any]:
    if not isinstance(args, Mapping):
        raise SimulatedToolError(
            "INVALID_ARGUMENTS",
            "arguments must be a JSON object",
            {"got": type(args).__name__},
        )
    return args


def _require_str(
    args: Mapping[str, Any],
    key: str,
    *,
    max_len: int = 4096,
    min_len: int = 0,
    allow_empty: bool = True,
) -> str:
    if key not in args:
        raise SimulatedToolError(
            "MISSING_ARGUMENT", f"missing required argument '{key}'", {"argument": key}
        )
    v = args[key]
    if not isinstance(v, str):
        raise SimulatedToolError(
            "INVALID_ARGUMENTS",
            f"'{key}' must be a string",
            {"argument": key, "got": type(v).__name__},
        )
    if len(v) > max_len:
        raise SimulatedToolError(
            "INVALID_ARGUMENTS",
            f"'{key}' exceeds max length {max_len}",
            {"argument": key, "length": len(v)},
        )
    if len(v) < min_len:
        raise SimulatedToolError(
            "INVALID_ARGUMENTS",
            f"'{key}' is shorter than {min_len}",
            {"argument": key, "length": len(v)},
        )
    if not allow_empty and v == "":
        raise SimulatedToolError(
            "INVALID_ARGUMENTS", f"'{key}' must be non-empty", {"argument": key}
        )
    return v


def _require_int(
    args: Mapping[str, Any],
    key: str,
    *,
    minimum: Optional[int] = None,
    maximum: Optional[int] = None,
) -> int:
    if key not in args:
        raise SimulatedToolError(
            "MISSING_ARGUMENT", f"missing required argument '{key}'", {"argument": key}
        )
    v = args[key]
    if isinstance(v, bool) or not isinstance(v, int):
        raise SimulatedToolError(
            "INVALID_ARGUMENTS",
            f"'{key}' must be an integer",
            {"argument": key, "got": type(v).__name__},
        )
    if minimum is not None and v < minimum:
        raise SimulatedToolError(
            "INVALID_ARGUMENTS",
            f"'{key}' must be >= {minimum}",
            {"argument": key, "value": v, "minimum": minimum},
        )
    if maximum is not None and v > maximum:
        raise SimulatedToolError(
            "INVALID_ARGUMENTS",
            f"'{key}' must be <= {maximum}",
            {"argument": key, "value": v, "maximum": maximum},
        )
    return v


# ---------------------------------------------------------------------------
# Safe arithmetic evaluator (no eval / exec / imports / attribute access)
# ---------------------------------------------------------------------------

_TOKEN_RE = re.compile(r"[A-Za-z0-9_]+")

_MAX_EXPR_LEN = 512
_MAX_EXPR_NODES = 256
_MAX_EXPR_DEPTH = 32
_MAX_POW_EXPONENT = 16
_MAX_BASE_FOR_POW = 1_000_000.0
_MAX_ABS_RESULT = 1e15


def _tokenize(text: str) -> List[str]:
    return [t.lower() for t in _TOKEN_RE.findall(text or "")]


def _safe_eval_node(node: ast.AST, depth: int = 0, budget: Optional[List[int]] = None) -> Any:
    if budget is None:
        budget = [0]
    budget[0] += 1
    if budget[0] > _MAX_EXPR_NODES:
        raise SimulatedToolError("UNSUPPORTED_OPERATION", "expression is too complex")
    if depth > _MAX_EXPR_DEPTH:
        raise SimulatedToolError("UNSUPPORTED_OPERATION", "expression nesting is too deep")

    if isinstance(node, ast.Expression):
        return _safe_eval_node(node.body, depth + 1, budget)

    if isinstance(node, ast.Constant):
        v = node.value
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            raise SimulatedToolError(
                "UNSUPPORTED_OPERATION", "only numeric literals are allowed"
            )
        return v

    if isinstance(node, ast.UnaryOp):
        v = _safe_eval_node(node.operand, depth + 1, budget)
        if isinstance(node.op, ast.UAdd):
            return +v
        if isinstance(node.op, ast.USub):
            return -v
        raise SimulatedToolError(
            "UNSUPPORTED_OPERATION",
            f"unary operator {type(node.op).__name__} is not allowed",
        )

    if isinstance(node, ast.BinOp):
        a = _safe_eval_node(node.left, depth + 1, budget)
        b = _safe_eval_node(node.right, depth + 1, budget)
        op = node.op
        try:
            if isinstance(op, ast.Add):
                r = a + b
            elif isinstance(op, ast.Sub):
                r = a - b
            elif isinstance(op, ast.Mult):
                r = a * b
            elif isinstance(op, ast.Div):
                r = a / b
            elif isinstance(op, ast.FloorDiv):
                r = a // b
            elif isinstance(op, ast.Mod):
                r = a % b
            elif isinstance(op, ast.Pow):
                if not (isinstance(b, int) and 0 <= b <= _MAX_POW_EXPONENT):
                    raise SimulatedToolError(
                        "UNSUPPORTED_OPERATION",
                        f"exponent must be an integer in [0, {_MAX_POW_EXPONENT}]",
                    )
                if abs(a) > _MAX_BASE_FOR_POW:
                    raise SimulatedToolError(
                        "UNSUPPORTED_OPERATION",
                        f"base must be <= {_MAX_BASE_FOR_POW:g} for exponentiation",
                    )
                r = a ** b
            else:
                raise SimulatedToolError(
                    "UNSUPPORTED_OPERATION",
                    f"binary operator {type(op).__name__} is not allowed",
                )
        except ZeroDivisionError as exc:
            raise SimulatedToolError(
                "EXECUTION_ERROR",
                "division by zero",
                {"operation": type(op).__name__},
            ) from exc

        if isinstance(r, float) and (math.isnan(r) or math.isinf(r)):
            raise SimulatedToolError("UNSUPPORTED_OPERATION", "result is not finite")
        if abs(r) > _MAX_ABS_RESULT:
            raise SimulatedToolError(
                "UNSUPPORTED_OPERATION",
                f"result magnitude exceeds {_MAX_ABS_RESULT:g}",
            )
        return r

    raise SimulatedToolError(
        "UNSUPPORTED_OPERATION",
        f"AST node '{type(node).__name__}' is not allowed",
    )


# ---------------------------------------------------------------------------
# Tool handlers (pure functions of args + context)
# ---------------------------------------------------------------------------


def _tool_calc_eval(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    args = _require_mapping(args)
    expr = _require_str(args, "expr", max_len=_MAX_EXPR_LEN, allow_empty=False)
    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError as exc:
        raise SimulatedToolError(
            "INVALID_ARGUMENTS",
            f"invalid expression syntax: {exc.msg}",
            {"offset": exc.offset, "lineno": exc.lineno},
        ) from exc
    result = _safe_eval_node(tree)
    return {
        "expr": expr,
        "result": result,
        "result_type": "int" if isinstance(result, int) and not isinstance(result, bool) else "float",
    }


def _tool_lookup_structured(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    args = _require_mapping(args)
    table = _require_str(args, "table", max_len=128, allow_empty=False)
    key = _require_str(args, "key", max_len=256, allow_empty=False)
    if table not in ctx.tables:
        raise SimulatedToolError(
            "RESOURCE_UNAVAILABLE",
            f"table '{table}' is not configured in this registry",
            {"table": table, "available_tables": sorted(ctx.tables.keys())},
        )
    tbl = ctx.tables[table]
    if key in tbl:
        return {"table": table, "key": key, "found": True, "value": tbl[key]}
    return {"table": table, "key": key, "found": False, "value": None}


def _score_doc(query_tokens: List[str], query_lower: str, doc: Mapping[str, Any]) -> Tuple[int, str]:
    text = str(doc.get("text", ""))
    tokens = _tokenize(text)
    if not tokens:
        return 0, str(doc.get("id", ""))
    counts: Dict[str, int] = {}
    for t in tokens:
        counts[t] = counts.get(t, 0) + 1
    score = sum(counts.get(t, 0) for t in query_tokens)
    if query_lower and query_lower in text.lower():
        score += 5  # exact phrase bonus
    return score, str(doc.get("id", ""))


def _tool_search_mock(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    args = _require_mapping(args)
    query = _require_str(args, "query", max_len=1024, allow_empty=False)
    top_k = 5
    if "top_k" in args:
        top_k = _require_int(args, "top_k", minimum=1, maximum=50)
    min_score = 0
    if "min_score" in args:
        min_score = _require_int(args, "min_score", minimum=0, maximum=1000)

    q_tokens = _tokenize(query)
    if not q_tokens:
        raise SimulatedToolError(
            "INVALID_ARGUMENTS", "query must contain at least one alphanumeric token"
        )
    q_lower = query.lower().strip()

    scored: List[Tuple[int, str, Mapping[str, Any]]] = []
    for doc in ctx.corpus:
        score, doc_id = _score_doc(q_tokens, q_lower, doc)
        if score <= 0 or score < min_score:
            continue
        scored.append((score, doc_id, doc))

    scored.sort(key=lambda item: (-item[0], item[1]))
    results = [
        {
            "doc_id": doc_id,
            "score": score,
            "title": str(doc.get("title", "")),
            "text": str(doc.get("text", "")),
        }
        for score, doc_id, doc in scored[:top_k]
    ]
    return {"query": query, "matched": len(scored), "top_k": top_k, "results": results}


def _snippet(text: str, query_tokens: List[str], radius: int = 80) -> str:
    lower = text.lower()
    best_idx = -1
    for tok in query_tokens:
        idx = lower.find(tok)
        if idx >= 0 and (best_idx < 0 or idx < best_idx):
            best_idx = idx
    if best_idx < 0:
        return text[: radius * 2]
    start = max(0, best_idx - radius)
    end = min(len(text), best_idx + radius)
    return ("..." if start > 0 else "") + text[start:end] + ("..." if end < len(text) else "")


def _tool_kb_retrieve(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    args = _require_mapping(args)
    if args.get("id") is not None:
        doc_id = _require_str(args, "id", max_len=128, allow_empty=False)
        for doc in ctx.corpus:
            if doc.get("id") == doc_id:
                return {
                    "mode": "by_id",
                    "found": True,
                    "entry": {
                        "id": doc_id,
                        "title": str(doc.get("title", "")),
                        "text": str(doc.get("text", "")),
                    },
                }
        return {"mode": "by_id", "found": False, "entry": None}

    query = _require_str(args, "query", max_len=1024, allow_empty=False)
    top_k = 3
    if "top_k" in args:
        top_k = _require_int(args, "top_k", minimum=1, maximum=20)
    q_tokens = _tokenize(query)
    if not q_tokens:
        raise SimulatedToolError(
            "INVALID_ARGUMENTS", "query must contain at least one alphanumeric token"
        )
    q_lower = query.lower().strip()

    scored: List[Tuple[int, str, Mapping[str, Any]]] = []
    for doc in ctx.corpus:
        score, doc_id = _score_doc(q_tokens, q_lower, doc)
        if score <= 0:
            continue
        scored.append((score, doc_id, doc))

    scored.sort(key=lambda item: (-item[0], item[1]))
    results = []
    for score, doc_id, doc in scored[:top_k]:
        text = str(doc.get("text", ""))
        results.append(
            {
                "id": doc_id,
                "score": score,
                "title": str(doc.get("title", "")),
                "snippet": _snippet(text, q_tokens),
            }
        )
    return {"mode": "search", "query": query, "results": results}


_STR_OPS = frozenset({"upper", "lower", "reverse", "split", "tokenize", "count_tokens"})


def _tool_strings_transform(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    args = _require_mapping(args)
    op = _require_str(args, "op", max_len=32, allow_empty=False).lower()
    if op not in _STR_OPS:
        raise SimulatedToolError(
            "UNSUPPORTED_OPERATION",
            f"unknown string op '{op}'",
            {"supported": sorted(_STR_OPS)},
        )
    text = _require_str(args, "text", max_len=20_000)
    if op == "upper":
        return {"op": op, "result": text.upper()}
    if op == "lower":
        return {"op": op, "result": text.lower()}
    if op == "reverse":
        return {"op": op, "result": text[::-1]}
    if op == "split":
        sep = args.get("sep", " ")
        if not isinstance(sep, str):
            raise SimulatedToolError("INVALID_ARGUMENTS", "'sep' must be a string")
        if sep == "":
            raise SimulatedToolError("INVALID_ARGUMENTS", "'sep' must be non-empty")
        return {"op": op, "result": text.split(sep)}
    if op == "tokenize":
        return {"op": op, "result": _tokenize(text)}
    return {"op": op, "result": len(_tokenize(text))}


def _tool_clock_now(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    try:
        dt = datetime.fromisoformat(ctx.now_utc.replace("Z", "+00:00"))
        epoch_s = int(dt.timestamp())
    except Exception as exc:
        raise SimulatedToolError(
            "EXECUTION_ERROR", "configured clock is not a valid ISO-8601 timestamp"
        ) from exc
    return {"utc": ctx.now_utc, "epoch_s": epoch_s}


def _tool_rand_bytes(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    args = _require_mapping(args)
    length = _require_int(args, "length", minimum=1, maximum=4096)
    seed = ctx.seed if ctx.seed is not None else 0
    payload = f"{seed}:{length}".encode("utf-8")
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hashlib.blake2b(
            payload + counter.to_bytes(8, "big"), digest_size=64
        ).digest()
        out.extend(block)
        counter += 1
    return {"length": length, "seed": seed, "hex": bytes(out[:length]).hex()}


def _tool_fail_always(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    args = _require_mapping(args)
    code = args.get("code", "EXECUTION_ERROR")
    message = args.get("message", "intentional simulated failure")
    if not isinstance(code, str) or not code:
        raise SimulatedToolError("INVALID_ARGUMENTS", "'code' must be a non-empty string")
    if not isinstance(message, str):
        raise SimulatedToolError("INVALID_ARGUMENTS", "'message' must be a string")
    raise SimulatedToolError(code, message, {"simulated_failure": True})


def _tool_delay_simulate(args: Mapping[str, Any], ctx: ToolContext) -> Mapping[str, Any]:
    args = _require_mapping(args)
    duration_ms = _require_int(args, "duration_ms", minimum=0, maximum=60_000)
    outcome = args.get("outcome", "ok")
    if outcome not in ("ok", "timeout"):
        raise SimulatedToolError(
            "INVALID_ARGUMENTS", "'outcome' must be 'ok' or 'timeout'"
        )
    if outcome == "timeout":
        raise SimulatedToolError(
            "TIMEOUT",
            f"simulated timeout after {duration_ms} ms",
            {"duration_ms": duration_ms},
        )
    return {
        "duration_ms": duration_ms,
        "outcome": "ok",
        "note": "No real delay was performed; this is a simulation.",
    }


# ---------------------------------------------------------------------------
# Built-in specs
# ---------------------------------------------------------------------------


def _spec(
    tool_id: str,
    version: str,
    description: str,
    input_schema: Mapping[str, Any],
    output_schema: Mapping[str, Any],
    *,
    tags: Tuple[str, ...] = (),
    simulated_latency_ms: int = 0,
) -> ToolSpec:
    return ToolSpec(
        tool_id=tool_id,
        version=version,
        description=description,
        input_schema=input_schema,
        output_schema=output_schema,
        tags=tags,
        simulated_latency_ms=simulated_latency_ms,
        deterministic=True,
    )


_BUILTIN_SPECS: Dict[str, ToolSpec] = {
    "calc.eval": _spec(
        "calc.eval",
        "1.0.0",
        "Evaluate a restricted arithmetic expression. Supports +, -, *, /, //, %, **, parentheses, and unary +/-. No variables, calls, or imports.",
        {
            "type": "object",
            "properties": {"expr": {"type": "string", "minLength": 1, "maxLength": 512}},
            "required": ["expr"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "expr": {"type": "string"},
                "result": {"type": "number"},
                "result_type": {"type": "string", "enum": ["int", "float"]},
            },
            "required": ["expr", "result", "result_type"],
        },
        tags=("math", "deterministic"),
        simulated_latency_ms=1,
    ),
    "lookup.structured": _spec(
        "lookup.structured",
        "1.0.0",
        "Look up a key in a caller-provided in-memory table. Tables are supplied to the registry; nothing is fetched externally.",
        {
            "type": "object",
            "properties": {
                "table": {"type": "string", "minLength": 1, "maxLength": 128},
                "key": {"type": "string", "minLength": 1, "maxLength": 256},
            },
            "required": ["table", "key"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "table": {"type": "string"},
                "key": {"type": "string"},
                "found": {"type": "boolean"},
                "value": {},
            },
            "required": ["table", "key", "found"],
        },
        tags=("lookup", "deterministic"),
        simulated_latency_ms=2,
    ),
    "search.mock": _spec(
        "search.mock",
        "1.0.0",
        "Deterministic keyword search over a caller-provided in-memory corpus. Ranking is (score desc, doc_id asc). Not a live search engine.",
        {
            "type": "object",
            "properties": {
                "query": {"type": "string", "minLength": 1, "maxLength": 1024},
                "top_k": {"type": "integer", "minimum": 1, "maximum": 50, "default": 5},
                "min_score": {"type": "integer", "minimum": 0, "maximum": 1000},
            },
            "required": ["query"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "matched": {"type": "integer"},
                "top_k": {"type": "integer"},
                "results": {"type": "array"},
            },
            "required": ["query", "matched", "top_k", "results"],
        },
        tags=("search", "deterministic", "corpus"),
        simulated_latency_ms=50,
    ),
    "kb.retrieve": _spec(
        "kb.retrieve",
        "1.0.0",
        "Retrieve from a caller-provided in-memory knowledge base by 'id' or by 'query'. Returns snippets; not a live retrieval service.",
        {
            "type": "object",
            "properties": {
                "id": {"type": "string", "minLength": 1, "maxLength": 128},
                "query": {"type": "string", "minLength": 1, "maxLength": 1024},
                "top_k": {"type": "integer", "minimum": 1, "maximum": 20, "default": 3},
            },
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "mode": {"type": "string", "enum": ["by_id", "search"]},
                "found": {"type": "boolean"},
                "entry": {"type": ["object", "null"]},
                "results": {"type": "array"},
            },
        },
        tags=("retrieval", "deterministic", "corpus"),
        simulated_latency_ms=40,
    ),
    "strings.transform": _spec(
        "strings.transform",
        "1.0.0",
        "Apply a deterministic string transformation (upper, lower, reverse, split, tokenize, count_tokens).",
        {
            "type": "object",
            "properties": {
                "op": {
                    "type": "string",
                    "enum": sorted(_STR_OPS),
                },
                "text": {"type": "string", "maxLength": 20000},
                "sep": {"type": "string", "minLength": 1},
            },
            "required": ["op", "text"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"op": {"type": "string"}, "result": {}},
            "required": ["op", "result"],
        },
        tags=("strings", "deterministic"),
        simulated_latency_ms=1,
    ),
    "clock.now": _spec(
        "clock.now",
        "1.0.0",
        "Return the registry-configured virtual clock. Fixed by default; overridable per call. Not the real system time.",
        {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "utc": {"type": "string"},
                "epoch_s": {"type": "integer"},
            },
            "required": ["utc", "epoch_s"],
        },
        tags=("time", "deterministic"),
        simulated_latency_ms=0,
    ),
    "rand.bytes": _spec(
        "rand.bytes",
        "1.0.0",
        "Return deterministic pseudo-random bytes derived from the per-call seed (blake2b). Same seed + length => same output.",
        {
            "type": "object",
            "properties": {
                "length": {"type": "integer", "minimum": 1, "maximum": 4096},
            },
            "required": ["length"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "length": {"type": "integer"},
                "seed": {"type": "integer"},
                "hex": {"type": "string"},
            },
            "required": ["length", "seed", "hex"],
        },
        tags=("random", "seeded", "test"),
        simulated_latency_ms=5,
    ),
    "fail.always": _spec(
        "fail.always",
        "1.0.0",
        "Test-only tool that always returns a structured error. Useful for exercising failure-handling paths.",
        {
            "type": "object",
            "properties": {
                "code": {"type": "string"},
                "message": {"type": "string"},
            },
            "additionalProperties": False,
        },
        {"type": "object", "properties": {}},
        tags=("test", "error-injection"),
        simulated_latency_ms=0,
    ),
    "delay.simulate": _spec(
        "delay.simulate",
        "1.0.0",
        "Test-only tool that reports a simulated latency; with outcome='timeout' it raises TIMEOUT. Does not actually sleep.",
        {
            "type": "object",
            "properties": {
                "duration_ms": {"type": "integer", "minimum": 0, "maximum": 60000},
                "outcome": {"type": "string", "enum": ["ok", "timeout"], "default": "ok"},
            },
            "required": ["duration_ms"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "duration_ms": {"type": "integer"},
                "outcome": {"type": "string"},
                "note": {"type": "string"},
            },
        },
        tags=("test", "timeout"),
        simulated_latency_ms=0,
    ),
    "tool.unavailable": _spec(
        "tool.unavailable",
        "1.0.0",
        "Test-only tool that is registered but deliberately unavailable. Calls always return TOOL_UNAVAILABLE.",
        {"type": "object", "properties": {}, "additionalProperties": False},
        {"type": "object", "properties": {}},
        tags=("test", "unavailable"),
        simulated_latency_ms=0,
    ),
}


_BUILTIN_HANDLERS: Dict[str, Callable[[Mapping[str, Any], ToolContext], Mapping[str, Any]]] = {
    "calc.eval": _tool_calc_eval,
    "lookup.structured": _tool_lookup_structured,
    "search.mock": _tool_search_mock,
    "kb.retrieve": _tool_kb_retrieve,
    "strings.transform": _tool_strings_transform,
    "clock.now": _tool_clock_now,
    "rand.bytes": _tool_rand_bytes,
    "fail.always": _tool_fail_always,
    "delay.simulate": _tool_delay_simulate,
    # "tool.unavailable" intentionally has no handler.
}


# ---------------------------------------------------------------------------
# Default synthetic data (clearly labeled)
# ---------------------------------------------------------------------------

DEFAULT_TABLES: Dict[str, Dict[str, Any]] = {
    "users": {
        "u1": {"id": "u1", "name": "Ada", "role": "admin"},
        "u2": {"id": "u2", "name": "Ben", "role": "viewer"},
    },
    "config": {
        "feature.flags": ["beta"],
        "limits.rate": 100,
    },
}

DEFAULT_CORPUS: List[Dict[str, str]] = [
    {
        "id": "kb-001",
        "title": "Simulated billing FAQ",
        "text": "Invoices are generated monthly in this simulation. Refunds described here are synthetic and are never processed against a real account.",
    },
    {
        "id": "kb-002",
        "title": "Simulated account help",
        "text": "Users can reset passwords from the account page in this simulated environment. No real credentials are involved.",
    },
    {
        "id": "kb-003",
        "title": "Simulated shipping note",
        "text": "Shipping timelines shown here are synthetic and provided only for benchmark evaluation. They do not reflect a real carrier.",
    },
]


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------


class ToolRegistry:
    """Deterministic tool dispatcher. Instantiate per experiment, never global."""

    def __init__(
        self,
        *,
        now_utc: str = DEFAULT_CLOCK_UTC,
        seed: int = 0,
        tables: Optional[Mapping[str, Mapping[str, Any]]] = None,
        corpus: Optional[Sequence[Mapping[str, Any]]] = None,
        include_test_tools: bool = True,
    ) -> None:
        self._now = now_utc
        self._seed = seed
        self._tables: Dict[str, Mapping[str, Any]] = dict(tables if tables is not None else DEFAULT_TABLES)
        self._corpus: List[Mapping[str, Any]] = list(
            corpus if corpus is not None else DEFAULT_CORPUS
        )
        self._specs: Dict[str, ToolSpec] = {}
        self._handlers: Dict[str, Callable[[Mapping[str, Any], ToolContext], Mapping[str, Any]]] = {}
        self._unavailable: Dict[str, str] = {}
        self._register_builtins(include_test_tools)

    # -- registration -------------------------------------------------------

    def _register_builtins(self, include_test_tools: bool) -> None:
        for tool_id, spec in _BUILTIN_SPECS.items():
            is_test_tool = "test" in spec.tags
            if is_test_tool and not include_test_tools:
                continue
            self._specs[tool_id] = spec
            handler = _BUILTIN_HANDLERS.get(tool_id)
            if handler is not None:
                self._handlers[tool_id] = handler
        if include_test_tools:
            self._unavailable["tool.unavailable"] = (
                "This tool is intentionally unavailable for benchmark testing."
            )

    def register(
        self,
        spec: ToolSpec,
        handler: Callable[[Mapping[str, Any], ToolContext], Mapping[str, Any]],
    ) -> None:
        """Register a custom simulated tool. Rejects re-registration."""
        if spec.tool_id in self._specs:
            raise ValueError(f"tool '{spec.tool_id}' is already registered")
        if spec.tool_id in self._unavailable:
            raise ValueError(f"tool '{spec.tool_id}' is marked unavailable")
        self._specs[spec.tool_id] = spec
        self._handlers[spec.tool_id] = handler

    def mark_unavailable(self, tool_id: str, reason: str) -> None:
        if tool_id not in self._specs:
            raise ValueError(f"unknown tool '{tool_id}'")
        self._unavailable[tool_id] = str(reason)
        self._handlers.pop(tool_id, None)

    # -- introspection ------------------------------------------------------

    def list_tools(self) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        for tool_id in sorted(self._specs.keys()):
            spec = self._specs[tool_id]
            out.append(
                {
                    "tool_id": spec.tool_id,
                    "version": spec.version,
                    "description": spec.description,
                    "input_schema": dict(spec.input_schema),
                    "output_schema": dict(spec.output_schema),
                    "tags": list(spec.tags),
                    "deterministic": spec.deterministic,
                    "simulated_latency_ms": spec.simulated_latency_ms,
                    "available": tool_id not in self._unavailable,
                    "unavailable_reason": self._unavailable.get(tool_id),
                }
            )
        return out

    def get_spec(self, tool_id: str) -> ToolSpec:
        if tool_id not in self._specs:
            raise KeyError(tool_id)
        return self._specs[tool_id]

    # -- dispatch -----------------------------------------------------------

    def call(
        self,
        tool_id: str,
        arguments: Optional[Mapping[str, Any]] = None,
        *,
        seed: Optional[int] = None,
        now_utc: Optional[str] = None,
        timeout_ms: Optional[int] = None,
    ) -> ToolResult:
        args: Any = {} if arguments is None else arguments
        effective_now = now_utc or self._now
        effective_seed = self._seed if seed is None else seed

        # Unavailable / unknown tools
        if tool_id in self._unavailable:
            return self._error_result(
                tool_id,
                "TOOL_UNAVAILABLE",
                self._unavailable[tool_id],
                {"tool_id": tool_id},
                now=effective_now,
            )
        if tool_id not in self._specs:
            return self._error_result(
                tool_id,
                "TOOL_UNAVAILABLE",
                f"unknown tool '{tool_id}'",
                {"tool_id": tool_id, "known_tools": sorted(self._specs.keys())},
                now=effective_now,
            )
        spec = self._specs[tool_id]

        # Argument shape check (per-tool checks run inside the handler)
        if not isinstance(args, Mapping):
            return self._error_result(
                tool_id,
                "INVALID_ARGUMENTS",
                "arguments must be a JSON object",
                {"got": type(args).__name__},
                now=effective_now,
            )

        # Deterministic timeout gate: no real sleeping.
        if timeout_ms is not None and spec.simulated_latency_ms > timeout_ms:
            return self._error_result(
                tool_id,
                "TIMEOUT",
                f"declared latency {spec.simulated_latency_ms} ms exceeds timeout {timeout_ms} ms",
                {"declared_latency_ms": spec.simulated_latency_ms, "timeout_ms": timeout_ms},
                now=effective_now,
                latency_ms=spec.simulated_latency_ms,
            )

        ctx = ToolContext(
            now_utc=effective_now,
            seed=effective_seed,
            tables=self._tables,
            corpus=self._corpus,
        )

        handler = self._handlers.get(tool_id)
        if handler is None:
            return self._error_result(
                tool_id,
                "TOOL_UNAVAILABLE",
                f"tool '{tool_id}' has no handler",
                {"tool_id": tool_id},
                now=effective_now,
            )

        try:
            data = handler(dict(args), ctx)
        except SimulatedToolError as exc:
            return self._error_result(
                tool_id,
                exc.code,
                exc.message,
                exc.details,
                now=effective_now,
                seed=effective_seed,
                latency_ms=spec.simulated_latency_ms,
            )
        except Exception as exc:  # defensive: never leak raw tracebacks
            return self._error_result(
                tool_id,
                "EXECUTION_ERROR",
                f"handler raised {type(exc).__name__}",
                {"exception": type(exc).__name__},
                now=effective_now,
                seed=effective_seed,
                latency_ms=spec.simulated_latency_ms,
            )

        return self._ok_result(tool_id, data, spec, effective_now, effective_seed)

    # -- result builders ----------------------------------------------------

    def _sim_block(self, spec: Optional[ToolSpec], seed: Optional[int]) -> Dict[str, Any]:
        block: Dict[str, Any] = {
            "is_simulated": True,
            "source": SIMULATION_SOURCE,
            "benchmark": "SUPERIO-X",
            "notice": SIMULATION_NOTICE,
            "deterministic": bool(spec.deterministic) if spec else False,
        }
        if spec is not None:
            block["tags"] = list(spec.tags)
        if seed is not None:
            block["seed"] = seed
        return block

    def _provenance_block(
        self, spec: Optional[ToolSpec], now_utc: str
    ) -> Dict[str, Any]:
        return {
            "module": SIMULATION_SOURCE,
            "module_version": TOOL_VERSION,
            "tool_version": spec.version if spec else "unknown",
            "origin": "controlled_simulation",
            "live_service": False,
            "generated_at": now_utc,
        }

    def _ok_result(
        self,
        tool_id: str,
        data: Mapping[str, Any],
        spec: ToolSpec,
        now_utc: str,
        seed: Optional[int],
    ) -> ToolResult:
        return ToolResult(
            tool=tool_id,
            version=spec.version,
            ok=True,
            data=dict(data),
            error=None,
            simulation=self._sim_block(spec, seed),
            provenance=self._provenance_block(spec, now_utc),
            latency_ms=spec.simulated_latency_ms,
            seed=seed,
            generated_at=now_utc,
        )

    def _error_result(
        self,
        tool_id: str,
        code: str,
        message: str,
        details: Optional[Mapping[str, Any]] = None,
        *,
        now: Optional[str] = None,
        seed: Optional[int] = None,
        latency_ms: Optional[int] = None,
    ) -> ToolResult:
        spec = self._specs.get(tool_id)
        gen = now or self._now
        lat = latency_ms if latency_ms is not None else (spec.simulated_latency_ms if spec else 0)
        return ToolResult(
            tool=tool_id,
            version=spec.version if spec else "unknown",
            ok=False,
            data=None,
            error={
                "code": code,
                "message": message,
                "details": dict(details or {}),
            },
            simulation=self._sim_block(spec, seed),
            provenance=self._provenance_block(spec, gen),
            latency_ms=lat,
            seed=seed,
            generated_at=gen,
        )


# ---------------------------------------------------------------------------
# Factories
# ---------------------------------------------------------------------------


def build_default_registry(**kwargs: Any) -> ToolRegistry:
    return ToolRegistry(**kwargs)


def build_empty_registry(
    *,
    now_utc: str = DEFAULT_CLOCK_UTC,
    seed: int = 0,
    tables: Optional[Mapping[str, Mapping[str, Any]]] = None,
    corpus: Optional[Sequence[Mapping[str, Any]]] = None,
) -> ToolRegistry:
    """Registry with no built-in tools; caller registers only what is needed."""
    reg = ToolRegistry(
        now_utc=now_utc,
        seed=seed,
        tables=tables if tables is not None else {},
        corpus=corpus if corpus is not None else [],
        include_test_tools=False,
    )
    return reg


# ---------------------------------------------------------------------------
# Self-test / example cases (executable documentation)
# ---------------------------------------------------------------------------


def self_test() -> List[Dict[str, Any]]:
    """Run representative scenarios. Returns a report (no asserts)."""
    reg = build_default_registry()
    checks: List[Dict[str, Any]] = []

    def check(name: str, fn: Callable[[], bool]) -> None:
        try:
            ok = bool(fn())
        except Exception as exc:  # pragma: no cover
            ok = False
            checks.append({"name": name, "passed": False, "error": repr(exc)})
            return
        checks.append({"name": name, "passed": ok})

    # calc.eval
    r = reg.call("calc.eval", {"expr": "2 + 3 * 4"})
    check("calc.eval basic", lambda: r.ok and r.data["result"] == 14)

    r = reg.call("calc.eval", {"expr": "(-2) ** 3"})
    check("calc.eval unary/pow", lambda: r.ok and r.data["result"] == -8)

    r = reg.call("calc.eval", {"expr": "1/0"})
    check("calc.eval div-by-zero", lambda: (not r.ok) and r.error["code"] == "EXECUTION_ERROR")

    r = reg.call("calc.eval", {"expr": "__import__('os').system('id')"})
    check("calc.eval rejects code", lambda: (not r.ok) and r.error["code"] == "UNSUPPORTED_OPERATION")

    r = reg.call("calc.eval", {"expr": "2+*3"})
    check("calc.eval syntax error", lambda: (not r.ok) and r.error["code"] == "INVALID_ARGUMENTS")

    r = reg.call("calc.eval", {})
    check("calc.eval missing arg", lambda: (not r.ok) and r.error["code"] == "MISSING_ARGUMENT")

    # lookup.structured
    r = reg.call("lookup.structured", {"table": "users", "key": "u1"})
    check("lookup found", lambda: r.ok and r.data["found"] is True and r.data["value"]["name"] == "Ada")

    r = reg.call("lookup.structured", {"table": "users", "key": "nope"})
    check("lookup missing key", lambda: r.ok and r.data["found"] is False)

    r = reg.call("lookup.structured", {"table": "missing", "key": "x"})
    check("lookup missing table", lambda: (not r.ok) and r.error["code"] == "RESOURCE_UNAVAILABLE")

    # search.mock
    r = reg.call("search.mock", {"query": "refund", "top_k": 5})
    check("search rank", lambda: r.ok and len(r.data["results"]) >= 1 and r.data["results"][0]["doc_id"] == "kb-001")

    r = reg.call("search.mock", {"query": "refund"}, timeout_ms=10)
    check("search timeout gate", lambda: (not r.ok) and r.error["code"] == "TIMEOUT")

    # kb.retrieve
    r = reg.call("kb.retrieve", {"id": "kb-002"})
    check("kb by id", lambda: r.ok and r.data["found"] and r.data["entry"]["id"] == "kb-002")

    r = reg.call("kb.retrieve", {"query": "shipping"})
    check("kb search", lambda: r.ok and r.data["mode"] == "search" and len(r.data["results"]) >= 1)

    # strings.transform
    r = reg.call("strings.transform", {"op": "reverse", "text": "abc"})
    check("strings reverse", lambda: r.ok and r.data["result"] == "cba")

    r = reg.call("strings.transform", {"op": "nope", "text": "x"})
    check("strings unknown op", lambda: (not r.ok) and r.error["code"] == "UNSUPPORTED_OPERATION")

    # clock.now
    r = reg.call("clock.now", {})
    check("clock fixed", lambda: r.ok and r.data["utc"] == DEFAULT_CLOCK_UTC)
    r2 = reg.call("clock.now", {}, now_utc="2025-06-01T12:00:00+00:00")
    check("clock override", lambda: r2.ok and r2.data["utc"].startswith("2025-06-01"))

    # rand.bytes determinism
    a = reg.call("rand.bytes", {"length": 8}, seed=7)
    b = reg.call("rand.bytes", {"length": 8}, seed=7)
    c = reg.call("rand.bytes", {"length": 8}, seed=8)
    check("rand deterministic", lambda: a.ok and b.ok and a.data["hex"] == b.data["hex"])
    check("rand seed-sensitive", lambda: a.data["hex"] != c.data["hex"])

    # fail.always
    r = reg.call("fail.always", {"code": "EXECUTION_ERROR", "message": "boom"})
    check("fail.always", lambda: (not r.ok) and r.error["code"] == "EXECUTION_ERROR" and r.error["details"]["simulated_failure"])

    # tool.unavailable
    r = reg.call("tool.unavailable", {})
    check("tool unavailable", lambda: (not r.ok) and r.error["code"] == "TOOL_UNAVAILABLE")

    # delay.simulate
    r = reg.call("delay.simulate", {"duration_ms": 100, "outcome": "timeout"})
    check("delay timeout", lambda: (not r.ok) and r.error["code"] == "TIMEOUT")
    r = reg.call("delay.simulate", {"duration_ms": 100})
    check("delay ok", lambda: r.ok and r.data["duration_ms"] == 100)

    # provenance / simulation flags always present
    r = reg.call("calc.eval", {"expr": "1+1"})
    check(
        "simulation flag",
        lambda: r.simulation.get("is_simulated") is True
        and r.provenance.get("live_service") is False,
    )
    # ensure no raw eval surface
    check("no shell tools exposed", lambda: "shell" not in {t["tool_id"] for t in reg.list_tools()})

    return checks
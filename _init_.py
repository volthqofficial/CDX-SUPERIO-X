"""SUPERIO-X-BENCHMARK: root package marker (side-effect free).

The repository is an executable benchmark project.  ``runner.py`` is the
entry point; root-level modules (``logic``, ``memory``, ``simulated_tools``,
``evaluation``) are imported by the runner via absolute imports resolved
from the project directory.

This file exists only so that tooling that expects a package boundary
(pytest rootdir collection, editable installs, static analyzers) can treat
the repository root as a package.  It deliberately performs no imports,
defines no public API, and triggers no initialization.

Do NOT re-export project modules here:

* Re-exporting ``logic``, ``memory``, ``simulated_tools`` or ``evaluation``
  would create circular imports (``runner`` <-> those modules) and would
  execute module-level setup (tool registration, state construction,
  possible file or network I/O) at package import time.
* ``evaluation`` is not on every code path; eagerly importing it from the
  package root would slow down or break lightweight runs.

Import what you need directly from its defining module, e.g.::

    from logic import ...
    from memory import ...
    from simulated_tools import ...

To execute the benchmark, run ``python runner.py`` (or its CLI entry point)
from the repository root.
"""

__all__ = []
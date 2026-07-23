"""Timeout-bounded local Python checker.

This is appropriate for a local classroom demo, not a production sandbox.
Production use must isolate each execution in a locked-down container or VM.
"""

from __future__ import annotations

import ast
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

try:
    from .tasks import TASKS, TEST_CASES
except ImportError:
    from tasks import TASKS, TEST_CASES


BLOCKED_MODULES = {
    "os", "sys", "subprocess", "socket", "requests", "pathlib", "shutil",
    "ctypes", "multiprocessing", "urllib", "http", "ftplib", "pickle",
}
BLOCKED_NAMES = {
    "open", "eval", "exec", "compile", "__import__", "globals", "locals",
    "vars", "getattr", "setattr", "delattr", "input", "breakpoint",
}
BLOCKED_ATTRIBUTES = {
    "system", "popen", "spawn", "fork", "remove", "unlink", "rmdir",
    "write_text", "write_bytes", "connect", "request", "urlopen",
}
SAFE_BUILTINS = [
    "abs", "all", "any", "bool", "dict", "enumerate", "float", "int",
    "isinstance", "len", "list", "max", "min", "range", "round", "set",
    "sorted", "str", "sum", "tuple", "zip", "print",
]


class UnsafeCodeError(ValueError):
    """Raised when static inspection finds a blocked capability."""


def validate_code(code: str) -> ast.AST:
    if not code.strip():
        raise ValueError("Add Python code before running the checker.")
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        location = f"line {exc.lineno}" if exc.lineno else "the submitted code"
        raise SyntaxError(f"Syntax error at {location}: {exc.msg}") from exc

    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            modules = []
            if isinstance(node, ast.Import):
                modules = [alias.name.split(".")[0] for alias in node.names]
            elif node.module:
                modules = [node.module.split(".")[0]]
            blocked = next((name for name in modules if name in BLOCKED_MODULES), None)
            if blocked:
                raise UnsafeCodeError(f"Unsafe code rejected: importing '{blocked}' is not allowed.")
            raise UnsafeCodeError("Imports are disabled in this local assessment runner.")
        if isinstance(node, ast.Name) and node.id in BLOCKED_NAMES:
            raise UnsafeCodeError(f"Unsafe code rejected: '{node.id}' is not available.")
        if isinstance(node, ast.Attribute):
            if node.attr.startswith("__") or node.attr in BLOCKED_ATTRIBUTES:
                raise UnsafeCodeError(f"Unsafe code rejected: attribute '{node.attr}' is not allowed.")
    return tree


def _runner_source(task_id: int, encoded_code: str) -> str:
    tests = repr(TEST_CASES.get(task_id, []))
    function_name = repr(TASKS[task_id - 1]["expected_function"])
    return f"""
import base64
import builtins
import contextlib
import io
import json
import traceback

code = base64.b64decode({encoded_code!r}).decode("utf-8")
allowed = {SAFE_BUILTINS!r}
safe_builtins = {{name: getattr(builtins, name) for name in allowed}}
namespace = {{"__builtins__": safe_builtins}}
payload = {{"results": [], "error": None}}
try:
    stream = io.StringIO()
    with contextlib.redirect_stdout(stream):
        exec(compile(code, "<student-code>", "exec"), namespace, namespace)
    if {task_id} == 1:
        output = stream.getvalue()
        payload["results"] = [
            {{"name": "Exact output", "passed": output.rstrip("\\n") == "CodeProof AI is watching the process.", "visible": True, "expected": "CodeProof AI is watching the process.", "actual": output.rstrip("\\n"), "message": "Passed" if output.rstrip("\\n") == "CodeProof AI is watching the process." else "Output did not match exactly."}},
            {{"name": "Trailing newline", "passed": output.endswith("\\n") and output.count("\\n") == 1, "visible": True, "expected": "one trailing newline", "actual": repr(output[-2:]), "message": "Passed" if output.endswith("\\n") and output.count("\\n") == 1 else "Expected exactly one newline."}},
        ]
    else:
        function_name = {function_name}
        function = namespace.get(function_name)
        if not callable(function):
            raise NameError(f"Required function '{{function_name}}' was not found.")
        tests = {tests}
        for name, args, expected, visible in tests:
            try:
                actual = function(*args)
                passed = actual == expected
                payload["results"].append({{"name": name, "passed": passed, "visible": visible, "expected": repr(expected) if visible else None, "actual": repr(actual) if visible else None, "message": "Passed" if passed else "Result did not match expected behaviour."}})
            except Exception as exc:
                payload["results"].append({{"name": name, "passed": False, "visible": visible, "expected": repr(expected) if visible else None, "actual": None, "message": f"{{type(exc).__name__}}: {{exc}}"}})
except Exception as exc:
    payload["error"] = f"{{type(exc).__name__}}: {{exc}}"
print(json.dumps(payload))
"""


def check_submission(task_id: int, code: str, timeout_seconds: float = 2.0) -> dict[str, Any]:
    started = time.perf_counter()
    if task_id < 1 or task_id > len(TASKS):
        return _error_result(task_id, "Unknown task.", started)
    try:
        validate_code(code)
    except (ValueError, SyntaxError, UnsafeCodeError) as exc:
        return _error_result(task_id, str(exc), started)

    encoded = base64.b64encode(code.encode("utf-8")).decode("ascii")
    runner = _runner_source(task_id, encoded)
    try:
        with tempfile.TemporaryDirectory(prefix="codeproof_") as directory:
            path = Path(directory) / "runner.py"
            path.write_text(runner, encoding="utf-8")
            runner_env = {
                "PYTHONIOENCODING": "utf-8",
                "SYSTEMROOT": os.environ.get("SYSTEMROOT", r"C:\Windows"),
                "TEMP": directory,
                "TMP": directory,
            }
            completed = subprocess.run(
                [sys.executable, "-I", "-S", str(path)],
                capture_output=True,
                text=True,
                timeout=timeout_seconds,
                cwd=directory,
                env=runner_env,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        if completed.returncode != 0:
            message = completed.stderr.strip().splitlines()[-1] if completed.stderr.strip() else "Execution failed."
            return _error_result(task_id, f"Runtime error: {message}", started)
        payload = json.loads(completed.stdout.strip().splitlines()[-1])
    except subprocess.TimeoutExpired:
        return _error_result(task_id, f"Timeout error: execution exceeded {timeout_seconds:.1f} seconds.", started)
    except (json.JSONDecodeError, OSError) as exc:
        return _error_result(task_id, f"Checker error: {exc}", started)

    results = payload.get("results", [])
    passed = sum(1 for item in results if item.get("passed"))
    total = TASKS[task_id - 1]["total_tests"]
    return {
        "task_id": task_id,
        "passed_tests": passed,
        "failed_tests": total - passed,
        "total_tests": total,
        "correctness_score": round(passed / total * 100, 2),
        "execution_time_ms": round((time.perf_counter() - started) * 1000, 2),
        "test_results": results,
        "error": payload.get("error"),
    }


def _error_result(task_id: int, message: str, started: float) -> dict[str, Any]:
    total = TASKS[task_id - 1]["total_tests"] if 1 <= task_id <= len(TASKS) else 0
    return {
        "task_id": task_id,
        "passed_tests": 0,
        "failed_tests": total,
        "total_tests": total,
        "correctness_score": 0.0,
        "execution_time_ms": round((time.perf_counter() - started) * 1000, 2),
        "test_results": [],
        "error": message,
    }

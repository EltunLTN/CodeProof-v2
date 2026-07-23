"""Dependency-light JSON API for Sherlock AI."""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from checker import check_submission
from ml_model import EVALUATION_PATH, predict, train_model
from scoring import final_score, is_high_confidence_full_paste
from tasks import TASKS

DATA_DIR = BACKEND_DIR / "data"
ATTEMPTS_PATH = DATA_DIR / "attempts.json"


def load_attempts() -> list[dict[str, Any]]:
    if not ATTEMPTS_PATH.exists():
        return []
    try:
        attempts = json.loads(ATTEMPTS_PATH.read_text(encoding="utf-8"))
        titles = {int(task["id"]): str(task["title"]) for task in TASKS}
        for attempt in attempts:
            task_id = int(attempt.get("taskId", 0) or 0)
            if task_id in titles:
                attempt["task"] = titles[task_id]
        return attempts
    except (json.JSONDecodeError, OSError):
        return []


def save_attempt(attempt: dict[str, Any]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    attempts = load_attempts()
    attempt.setdefault("timestamp", datetime.now(timezone.utc).isoformat())
    attempts.insert(0, attempt)
    ATTEMPTS_PATH.write_text(json.dumps(attempts[:100], indent=2), encoding="utf-8")


def analytics() -> dict[str, Any]:
    attempts = load_attempts()
    if not attempts:
        return {"total_sessions": 0, "average_correctness": 0, "average_risk": 0, "average_final_score": 0, "risk_distribution": {"low": 0, "moderate": 0, "high": 0, "very_high": 0}, "attempts": []}
    average = lambda key: round(sum(float(item.get(key, 0)) for item in attempts) / len(attempts), 2)
    return {
        "total_sessions": len(attempts),
        "average_correctness": average("correctness"),
        "average_risk": average("risk"),
        "average_final_score": average("finalScore"),
        "risk_distribution": {
            "low": sum(float(item.get("risk", 0)) < 30 for item in attempts),
            "moderate": sum(30 <= float(item.get("risk", 0)) < 60 for item in attempts),
            "high": sum(60 <= float(item.get("risk", 0)) < 80 for item in attempts),
            "very_high": sum(float(item.get("risk", 0)) >= 80 for item in attempts),
        },
        "attempts": attempts[:30],
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "SherlockAI/1.0"

    def _headers(self, status: int = 200) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def _json(self, payload: Any, status: int = 200) -> None:
        self._headers(status)
        self.wfile.write(json.dumps(payload).encode("utf-8"))

    def _body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length > 1_000_000:
            raise ValueError("Request body is too large.")
        return json.loads(self.rfile.read(length) or b"{}")

    def do_OPTIONS(self) -> None:
        self._headers(204)

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path == "/api/health":
            self._json({"status": "ok", "service": "Sherlock AI local API"})
        elif path == "/api/tasks":
            self._json(TASKS)
        elif path == "/api/analytics":
            self._json(analytics())
        elif path == "/api/model-evaluation":
            self._json(json.loads(EVALUATION_PATH.read_text(encoding="utf-8")))
        else:
            self._json({"error": "Not found"}, 404)

    def do_POST(self) -> None:
        try:
            body = self._body()
            path = urlparse(self.path).path
            if path == "/api/check":
                self._json(check_submission(int(body.get("task_id", 0)), str(body.get("code", ""))))
            elif path == "/api/risk":
                duration = float(body.get("session_duration_seconds", 0))
                changes = float(body.get("number_of_code_changes", 0))
                if (
                    duration < 15
                    and changes < 5
                    and not is_high_confidence_full_paste(body)
                ):
                    self._json({"error": "Not enough activity data yet."}, 422)
                else:
                    self._json(predict(body))
            elif path == "/api/final-score":
                self._json(final_score(float(body.get("correctness_score", 0)), float(body.get("risk_score", 0))))
            elif path == "/api/attempts":
                save_attempt(body)
                self._json({"saved": True}, 201)
            else:
                self._json({"error": "Not found"}, 404)
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            self._json({"error": str(exc)}, 400)
        except Exception as exc:
            self._json({"error": f"Internal API error: {exc}"}, 500)

    def log_message(self, message: str, *args: Any) -> None:
        print(f"[api] {message % args}")


def main() -> None:
    print("Preparing the explainable Random Forest model...")
    evaluation = train_model()
    print(f"Validation accuracy: {evaluation['accuracy']:.1%} | F1: {evaluation['f1_score']:.1%}")
    server = ThreadingHTTPServer(("127.0.0.1", 8000), Handler)
    print("Sherlock AI API running at http://127.0.0.1:8000")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Sherlock AI API.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

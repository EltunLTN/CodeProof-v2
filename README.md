# Sherlock AI

**Evaluate the code. Understand the process.**

Sherlock AI is a presentation-ready code-forensics assessment demo. Every code submission leaves a trace: the product verifies Python correctness and separately models the behavioural pattern of the coding session. The result is an explainable case report for an instructor—not an automatic accusation.

> This demo does not prove academic misconduct. It only identifies patterns that may require instructor review.

## Problem statement

Traditional autograders answer “does the code pass?” but not “how did the solution develop?” A solution can be correct while the surrounding behaviour still warrants a conversation, and a paste event can be completely legitimate after substantial editing and testing.

Sherlock AI keeps those questions separate:

1. A timeout-bounded Python checker measures correctness.
2. Aggregate editor events become 18 behavioural features.
3. A Random Forest classifies the session as `normal`, `assisted`, or `suspicious`.
4. Class probabilities become a continuous risk signal.
5. The UI explains the strongest behavioural indicators and keeps the instructor in control.

## Product capabilities

- Five real Python tasks: two short, one medium, and two long.
- Python editor with line numbers, syntax colouring, Tab indentation, reset, and saved drafts.
- Visible and hidden test cases with structured errors and execution timing.
- Aggregate typing, paste, deletion, focus, timing, and code-growth tracking.
- Reproducible Random Forest trained on 1,000 synthetic sessions.
- Explainable risk results, fairness notice, and score formula.
- Normal, assisted, and suspicious presentation simulations.
- Local persistence for drafts, results, scores, and recent attempts.
- Instructor analytics with averages, risk distribution, recent attempts, and global feature importance.
- Responsive light/dark interface inspired by a modern education dashboard.

## Architecture

```text
Browser (React + vinext)
  ├─ task workspace and editor
  ├─ aggregate behaviour tracker
  ├─ localStorage persistence
  ├─ browser demo fallback for hosted previews
  └─ JSON calls to http://127.0.0.1:8000
          │
Python standard-library API
  ├─ AST safety checks
  ├─ isolated temporary subprocess + timeout
  ├─ task test definitions
  ├─ Random Forest inference
  └─ local attempt analytics
```

The frontend remains demonstrable when the local API is offline by using a clearly labelled browser demo validator and a deterministic risk fallback. Start the Python API for real Python execution and trained-model inference.

## Application flow

```text
Student writes code
→ Activity events are recorded
→ Behaviour features are extracted
→ Python checker evaluates correctness
→ ML model predicts behaviour risk
→ Final score is calculated
→ Instructor receives an explainable report
```

## Quick start on Windows

Prerequisites:

- Node.js 22.13 or newer
- Python 3.11 or newer
- npm

Install once:

```powershell
npm install
python -m pip install -r backend\requirements.txt
```

Open two PowerShell terminals in this folder.

Terminal 1 — Python checker and ML API:

```powershell
python backend\server.py
```

Terminal 2 — web application:

```powershell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The API is available at `http://127.0.0.1:8000`.

The first API start trains and saves the model if it is missing. To retrain explicitly:

```powershell
python backend\train_model.py
```

## Tests

Frontend contract tests:

```powershell
npm test
```

Backend checker, scoring, synthetic data, and model tests:

```powershell
python -m unittest discover -s backend\tests -v
```

Production-style frontend build:

```powershell
npm run build
```

The backend suite covers correct and wrong solutions for all five tasks, syntax errors, runtime errors, timeouts, unsafe imports, filesystem access, empty code, risk mappings, explanation generation, score examples, synthetic dataset shape, and prediction schema.

## The five tasks

Task definitions and hidden test cases live in [`backend/tasks.py`](backend/tasks.py). Student-facing metadata lives in [`lib/tasks.ts`](lib/tasks.ts).

| Task | Size | Points | Tests |
|---|---:|---:|---:|
| Hello, Sherlock | Short | 10 | 2 |
| Even or Odd | Short | 15 | 5 |
| Count Word Frequency | Medium | 20 | 5 |
| Student Result Analyzer | Long | 25 | 6 |
| Simple Inventory Manager | Long | 30 | 8 |

## Python checker

The checker is implemented in [`backend/checker.py`](backend/checker.py).

It:

- validates syntax with `ast.parse`;
- rejects imports and dangerous names/attributes;
- provides only a small built-in function allowlist to student code;
- writes a temporary runner;
- starts an isolated Python process with `-I -S`;
- applies a strict timeout;
- captures stdout or calls the required function;
- returns structured visible/hidden test results.

This is a reasonable local educational demo guardrail, not a production security boundary. A production deployment must execute untrusted code inside a hardened, resource-limited container or microVM with no network, read-only filesystems, process limits, memory limits, and audited syscall controls.

## Behaviour feature definitions

Feature extraction is performed live through [`lib/behaviour.ts`](lib/behaviour.ts) and [`components/SherlockApp.tsx`](components/SherlockApp.tsx). Native clipboard events and editor transaction analysis are deduplicated, starter code is excluded, and synchronous refs ensure the model receives the newest evidence. Only aggregate events are stored; individual keys are never recorded.

| Feature | Definition |
|---|---|
| `session_duration_seconds` | Active seconds accumulated while a task is open |
| `total_characters_typed` | Positive character deltas not attributed to paste |
| `total_characters_pasted` | Positive character deltas attributed to paste |
| `paste_count` | Number of paste events |
| `largest_paste_size` | Largest single pasted block |
| `deletion_count` | Number of changes that reduced code length |
| `deleted_character_count` | Total removed characters |
| `checker_run_count` | Checker executions |
| `focus_loss_count` | Editor blur events |
| `number_of_code_changes` | Aggregate input-change events |
| `average_typing_speed` | Typed characters divided by session seconds |
| `paste_ratio` | Pasted / max(typed + pasted, 1) |
| `edit_ratio_after_paste` | Changed characters / max(pasted characters, 1) |
| `code_growth_consistency` | Gradual-growth score reduced by large instant insertions |
| `time_before_first_run` | Seconds from task opening to the first check |
| `final_code_length` | Current code length |
| `large_paste_event_count` | Paste events of at least 100 characters |
| `burst_typing_event_count` | Large typed deltas occurring within a short interval |

## Why this is a machine learning project

Behavioural session data is converted into numeric features. A supervised Random Forest classifier learns overlapping patterns in labelled synthetic sessions. Its class probabilities are converted into a continuous risk score, and predictions are explained with readable behavioural indicators. The correctness score and probability-based risk score are then combined into the final evaluation.

The model code is in [`backend/ml_model.py`](backend/ml_model.py), the training entry point is [`backend/train_model.py`](backend/train_model.py), and the saved model is [`backend/model/sherlock_rf.joblib`](backend/model/sherlock_rf.joblib). A narrow deterministic safeguard returns 100% behaviour risk only for a high-confidence initial full-solution paste (at least 100 characters, at least 90% paste ratio, first run within 20 seconds, and almost no follow-up editing).

### Synthetic training data

The fixed seed is `42`. The generator creates:

- 400 normal sessions;
- 300 assisted sessions;
- 300 suspicious sessions.

Distributions overlap and include noise. Duration, paste behaviour, edits, checker usage, growth consistency, and timing vary within every class to avoid perfect hand-authored boundaries. Data is split into stratified training and validation partitions. Accuracy, weighted precision, recall, F1, confusion matrix, and global feature importance are saved to `backend/model/evaluation.json`.

### Model output

The model returns probabilities for `normal`, `assisted`, and `suspicious`.

```text
risk_score =
  0 × P(normal)
  + 50 × P(assisted)
  + 100 × P(suspicious)
```

Risk levels:

- 0–29: Low Risk
- 30–59: Moderate Risk
- 60–79: High Risk
- 80–100: Very High Risk

At least 15 seconds of activity or 5 code changes are required before a real-session prediction is requested.

## Correctness and final score formulas

Correctness:

```text
correctness_score = passed_tests / total_tests × 100
```

Combined evaluation, implemented in [`backend/scoring.py`](backend/scoring.py) and mirrored in [`lib/scoring.ts`](lib/scoring.ts):

```text
risk_penalty = correctness_score × risk_score × 0.0035
final_score = correctness_score − risk_penalty
```

Equivalent:

```text
final_score = correctness_score × (1 − 0.35 × risk_score / 100)
```

The result is clamped to 0–100. No reduction occurs before a checker result exists.

## Fairness and ethical considerations

- Paste activity alone never sets the score to 100.
- Sustained time, substantial edits, gradual growth, corrections, and repeated tests can reduce risk.
- Multiple suspicious indicators together increase risk.
- Synthetic data does not represent a real population and can encode design assumptions.
- A classifier may be wrong, especially for students using accessibility tools, templates, pair programming, or alternative workflows.
- Risk is a prioritization signal, not a disciplinary conclusion.
- Students and instructors should be able to inspect the feature values and explanation.

**A high risk score does not prove misconduct. It indicates that the submission may require additional review.**

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Service status |
| GET | `/api/tasks` | Task metadata |
| POST | `/api/check` | Execute a task checker |
| POST | `/api/risk` | Predict risk from 18 features |
| POST | `/api/final-score` | Calculate the combined score |
| POST | `/api/attempts` | Save a local attempt |
| GET | `/api/analytics` | Retrieve aggregate analytics |
| GET | `/api/model-evaluation` | Retrieve validation metrics |

## Demo scenarios

The UI includes three clearly labelled simulation buttons:

- **Normal:** 12 minutes, 4% paste ratio, 7 checker runs, many edits, gradual growth.
- **Assisted:** 6 minutes, 42% paste ratio, 4 checker runs, pasted blocks plus manual edits.
- **Suspicious:** 35 seconds, 94% paste ratio, 780-character paste, one checker run, almost no edits.

The exact probabilities are learned and may change after retraining, but ordering should remain logically consistent.

## Presentation demo flow

1. Open Task 1.
2. Type the print statement manually.
3. Wait briefly or make five edits, then run the checker.
4. Show high correctness and a low behavioural risk.
5. Open another task.
6. Use **Simulate Suspicious Session** to represent an immediate full-solution paste.
7. Run the checker.
8. Show high correctness alongside high behavioural risk.
9. Open the score formula and explain the reduced final score.
10. Open Analytics and finish with the human-decision notice.

## Screenshots

For a report or slide deck, capture:

1. The Task 1 workspace before execution.
2. A passed checker report with low risk.
3. The suspicious simulation with its explanation card.
4. The instructor analytics view.

## Project structure

```text
sherlock-ai/
├── app/                       React route, layout, and global design system
├── components/                Interactive product UI and event tracker
├── lib/                       Tasks, scoring, simulations, API client, types
├── backend/
│   ├── checker.py             Python execution and safety checks
│   ├── ml_model.py            Synthetic data, training, inference
│   ├── scoring.py             Risk levels, explanations, final score
│   ├── server.py              Local JSON API
│   ├── tasks.py               Canonical tasks, tests, solutions
│   ├── train_model.py         Reproducible training command
│   ├── model/                 Saved model and evaluation metrics
│   └── tests/                 Backend test suite
├── scripts/                   Cross-platform vinext runner
├── tests/                     Frontend contract tests
└── README.md
```

## Limitations

- The training data is synthetic and cannot validate real-world academic-integrity decisions.
- Browser fallback validation is intentionally lightweight; run the local Python service for genuine execution.
- Browser storage is device-local and has no multi-user identity or synchronization.
- The local Python runner is not a production sandbox.
- Analytics represent local attempts, not a real class roster.
- Production use would require authentication, consent and retention policies, accessibility review, institutional governance, secure isolated runners, and a model validated on representative real data.

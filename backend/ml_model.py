"""Synthetic data generation and explainable Random Forest prediction."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import train_test_split

try:
    from .scoring import explain, is_high_confidence_full_paste, risk_level
except ImportError:
    from scoring import explain, is_high_confidence_full_paste, risk_level


FEATURES = [
    "session_duration_seconds",
    "total_characters_typed",
    "total_characters_pasted",
    "paste_count",
    "largest_paste_size",
    "deletion_count",
    "deleted_character_count",
    "checker_run_count",
    "focus_loss_count",
    "number_of_code_changes",
    "average_typing_speed",
    "paste_ratio",
    "edit_ratio_after_paste",
    "code_growth_consistency",
    "time_before_first_run",
    "final_code_length",
    "large_paste_event_count",
    "burst_typing_event_count",
]
CLASSES = ["normal", "assisted", "suspicious"]
MODEL_DIR = Path(__file__).resolve().parent / "model"
MODEL_PATH = MODEL_DIR / "sherlock_rf.joblib"
EVALUATION_PATH = MODEL_DIR / "evaluation.json"


def _bounded(rng: np.random.Generator, mean: float, std: float, low: float, high: float, size: int) -> np.ndarray:
    return np.clip(rng.normal(mean, std, size), low, high)


def generate_synthetic_data(seed: int = 42) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    rows: list[list[float]] = []
    labels: list[str] = []
    profiles = [
        ("normal", 400, dict(duration=(620, 190, 150, 1300), typed=(520, 170, 120, 1100), pasted=(25, 38, 0, 170), paste_count=(1.0, 1.0, 0, 5), largest=(18, 28, 0, 120), deletions=(30, 13, 6, 70), deleted_chars=(135, 70, 20, 390), runs=(6, 2, 2, 12), focus=(3, 2, 0, 9), changes=(84, 25, 25, 160), speed=(0.9, .28, .25, 2), ratio=(.07, .07, 0, .32), edit=(1.25, .5, .35, 3), consistency=(.82, .12, .42, 1), first=(210, 75, 55, 500), length=(520, 190, 100, 1200), large=(.15, .35, 0, 2), bursts=(5, 3, 0, 14))),
        ("assisted", 300, dict(duration=(340, 130, 80, 850), typed=(330, 140, 70, 850), pasted=(260, 130, 40, 680), paste_count=(3, 1.4, 1, 7), largest=(145, 80, 35, 430), deletions=(17, 9, 2, 48), deleted_chars=(85, 50, 8, 260), runs=(4, 1.5, 1, 9), focus=(3, 2, 0, 10), changes=(47, 19, 12, 110), speed=(1.25, .4, .35, 2.8), ratio=(.43, .14, .12, .74), edit=(.56, .28, .1, 1.4), consistency=(.58, .17, .18, .88), first=(105, 48, 25, 290), length=(590, 210, 150, 1250), large=(1.3, .8, 0, 4), bursts=(4, 2.5, 0, 12))),
        ("suspicious", 300, dict(duration=(55, 42, 12, 220), typed=(60, 55, 0, 240), pasted=(650, 260, 180, 1400), paste_count=(1.5, .8, 1, 4), largest=(560, 270, 140, 1300), deletions=(2, 2.5, 0, 14), deleted_chars=(10, 14, 0, 70), runs=(1.3, .7, 1, 4), focus=(1, 1.2, 0, 5), changes=(7, 5, 1, 28), speed=(1.7, .65, .2, 4), ratio=(.88, .1, .55, 1), edit=(.06, .07, 0, .3), consistency=(.16, .13, 0, .52), first=(22, 15, 4, 78), length=(720, 280, 210, 1450), large=(1.5, .7, 1, 4), bursts=(1.4, 1.3, 0, 6))),
    ]
    order = ["duration", "typed", "pasted", "paste_count", "largest", "deletions", "deleted_chars", "runs", "focus", "changes", "speed", "ratio", "edit", "consistency", "first", "length", "large", "bursts"]
    for label, count, config in profiles:
        columns = [_bounded(rng, *config[name], count) for name in order]
        matrix = np.column_stack(columns)
        # Add overlapping cases so the model does not learn perfect boundaries.
        noise_rows = rng.choice(count, size=max(12, count // 12), replace=False)
        matrix[noise_rows, 11] = np.clip(matrix[noise_rows, 11] + rng.normal(0, .18, len(noise_rows)), 0, 1)
        rows.extend(matrix.tolist())
        labels.extend([label] * count)
    labels_array = np.asarray(labels)
    # Six percent label ambiguity represents legitimate workflow variation and
    # keeps validation performance from implying unrealistically clean classes.
    ambiguous = rng.choice(len(labels_array), size=int(len(labels_array) * 0.06), replace=False)
    for index in ambiguous:
        alternatives = [label for label in CLASSES if label != labels_array[index]]
        labels_array[index] = rng.choice(alternatives)
    return np.asarray(rows, dtype=float), labels_array


def train_model(force: bool = False) -> dict[str, Any]:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    if MODEL_PATH.exists() and EVALUATION_PATH.exists() and not force:
        return json.loads(EVALUATION_PATH.read_text(encoding="utf-8"))
    x, y = generate_synthetic_data()
    x_train, x_valid, y_train, y_valid = train_test_split(
        x, y, test_size=0.22, random_state=42, stratify=y
    )
    model = RandomForestClassifier(
        n_estimators=240,
        max_depth=10,
        min_samples_leaf=3,
        class_weight="balanced",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(x_train, y_train)
    predicted = model.predict(x_valid)
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_valid, predicted, labels=CLASSES, average="weighted", zero_division=0
    )
    evaluation = {
        "model": "Random Forest Classifier",
        "samples": len(y),
        "train_samples": len(y_train),
        "validation_samples": len(y_valid),
        "accuracy": round(float(accuracy_score(y_valid, predicted)), 4),
        "precision": round(float(precision), 4),
        "recall": round(float(recall), 4),
        "f1_score": round(float(f1), 4),
        "confusion_matrix": confusion_matrix(y_valid, predicted, labels=CLASSES).tolist(),
        "labels": CLASSES,
        "feature_importance": sorted(
            [{"feature": name, "importance": round(float(value), 5)} for name, value in zip(FEATURES, model.feature_importances_)],
            key=lambda item: item["importance"],
            reverse=True,
        ),
    }
    joblib.dump({"model": model, "features": FEATURES}, MODEL_PATH)
    EVALUATION_PATH.write_text(json.dumps(evaluation, indent=2), encoding="utf-8")
    return evaluation


def predict(features: dict[str, Any]) -> dict[str, Any]:
    if is_high_confidence_full_paste(features):
        return {
            "predicted_class": "suspicious",
            "probabilities": {"normal": 0.0, "assisted": 0.0, "suspicious": 1.0},
            "risk_score": 100.0,
            "risk_level": "Very High Risk",
            "explanations": explain(features),
            "feature_values": {
                name: float(features.get(name, 0) or 0) for name in FEATURES
            },
        }
    if not MODEL_PATH.exists():
        train_model()
    bundle = joblib.load(MODEL_PATH)
    model = bundle["model"]
    vector = np.asarray([[float(features.get(name, 0) or 0) for name in FEATURES]])
    raw = model.predict_proba(vector)[0]
    probabilities = {label: 0.0 for label in CLASSES}
    for label, probability in zip(model.classes_, raw):
        probabilities[str(label)] = float(probability)
    risk = 50 * probabilities["assisted"] + 100 * probabilities["suspicious"]
    predicted_class = max(probabilities, key=probabilities.get)
    return {
        "predicted_class": predicted_class,
        "probabilities": {key: round(value, 4) for key, value in probabilities.items()},
        "risk_score": round(risk, 2),
        "risk_level": risk_level(risk),
        "explanations": explain(features),
        "feature_values": {name: float(features.get(name, 0) or 0) for name in FEATURES},
    }

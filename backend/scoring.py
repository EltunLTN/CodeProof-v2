"""Risk mappings, explanations, and combined score formula."""

from __future__ import annotations

from typing import Mapping


def is_high_confidence_full_paste(features: Mapping[str, object]) -> bool:
    """Deterministic safeguard for an immediate, untouched full-solution paste.

    The Random Forest remains the general classifier. This narrow rule covers
    the one workflow where waiting for a minimum session duration would discard
    the strongest available evidence.
    """
    return (
        bool(features.get("initial_full_solution_paste", False))
        and float(features.get("paste_ratio", 0) or 0) >= 0.9
        and float(features.get("largest_paste_size", 0) or 0) >= 100
        and 0 < float(features.get("time_before_first_run", 0) or 0) <= 20
        and float(features.get("checker_run_count", 0) or 0) <= 1
        and float(features.get("edit_ratio_after_paste", 0) or 0) < 0.05
        and float(features.get("meaningful_manual_edit_count", 0) or 0) <= 1
    )


def risk_level(risk: float) -> str:
    if risk < 30:
        return "Low Risk"
    if risk < 60:
        return "Moderate Risk"
    if risk < 80:
        return "High Risk"
    return "Very High Risk"


def recommendation(risk: float) -> str:
    if risk < 30:
        return "No review required"
    if risk < 60:
        return "Optional review"
    if risk < 80:
        return "Instructor review recommended"
    return "Strong review recommended"


def final_score(correctness: float, risk: float) -> dict:
    penalty = correctness * risk * 0.0035
    score = max(0.0, min(100.0, correctness - penalty))
    return {
        "correctness_score": round(correctness, 2),
        "risk_score": round(risk, 2),
        "risk_penalty": round(penalty, 2),
        "final_score": round(score, 2),
        "recommendation": recommendation(risk),
    }


def explain(features: Mapping[str, float]) -> list[str]:
    reasons: list[str] = []
    if bool(features.get("initial_full_solution_paste", False)):
        reasons.append("The first meaningful action was a full-solution paste.")
    paste_ratio = float(features.get("paste_ratio", 0))
    pasted = float(features.get("total_characters_pasted", 0))
    if paste_ratio >= 0.7:
        reasons.append(f"{paste_ratio * 100:.0f}% of inserted code was pasted.")
    elif paste_ratio >= 0.3:
        reasons.append(f"{paste_ratio * 100:.0f}% of inserted code was pasted, followed by manual work.")
    else:
        reasons.append("Most code appeared through gradual typing.")

    largest = float(features.get("largest_paste_size", 0))
    if largest >= 120:
        reasons.append(f"A {largest:.0f}-character block was inserted at once.")
    first_run = float(features.get("time_before_first_run", 0))
    if 0 < first_run < 25:
        reasons.append(
            "The first checker run happened in under one second."
            if first_run < 1
            else f"The first checker run happened after only {first_run:.0f} seconds."
        )
    if pasted > 40 and float(features.get("edit_ratio_after_paste", 0)) < 0.12:
        reasons.append("Very few modifications were made after pasted content.")
    runs = float(features.get("checker_run_count", 0))
    if runs <= 1:
        reasons.append("The solution was tested only once.")
    elif runs >= 4:
        reasons.append("Multiple checker attempts and corrections reduced concern.")
    if float(features.get("code_growth_consistency", 0)) >= 0.7:
        reasons.append("Code growth was gradual and consistent.")
    if float(features.get("session_duration_seconds", 0)) >= 240:
        reasons.append("The session included sustained working time.")
    return reasons[:4]

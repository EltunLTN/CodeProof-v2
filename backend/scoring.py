"""Risk mappings, explanations, and combined score formula."""

from __future__ import annotations

from typing import Mapping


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
        reasons.append(f"The first checker run happened after only {first_run:.0f} seconds.")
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

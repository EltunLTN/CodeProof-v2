import type { BehaviourFeatures, RiskResult } from "./types";
import { isHighConfidenceFullPaste } from "./behaviour";

export const riskLevel = (risk: number) =>
  risk < 30
    ? "Low Risk"
    : risk < 60
      ? "Moderate Risk"
      : risk < 80
        ? "High Risk"
        : "Very High Risk";

export const recommendation = (risk: number) =>
  risk < 30
    ? "No review required"
    : risk < 60
      ? "Optional review"
      : risk < 80
        ? "Instructor review recommended"
        : "Strong review recommended";

export function finalEvaluation(correctness: number, risk: number) {
  const riskPenalty = correctness * risk * 0.0035;
  const finalScore = Math.max(0, Math.min(100, correctness - riskPenalty));
  return { riskPenalty, finalScore, recommendation: recommendation(risk) };
}

export function explainRisk(features: BehaviourFeatures): string[] {
  const reasons: string[] = [];
  if (features.initial_full_solution_paste)
    reasons.push("The first meaningful action was a full-solution paste.");
  if (features.paste_ratio >= 0.7)
    reasons.push(`${Math.round(features.paste_ratio * 100)}% of inserted code was pasted.`);
  else if (features.paste_ratio >= 0.3)
    reasons.push(`${Math.round(features.paste_ratio * 100)}% of inserted code was pasted, followed by manual work.`);
  else reasons.push("Most code appeared through gradual typing.");

  if (features.largest_paste_size >= 120)
    reasons.push(`A ${Math.round(features.largest_paste_size)}-character block was inserted at once.`);
  if (features.time_before_first_run > 0 && features.time_before_first_run < 25)
    reasons.push(features.time_before_first_run < 1
      ? "The first checker run happened in under one second."
      : `The first checker run happened after ${Math.round(features.time_before_first_run)} seconds.`);
  if (features.edit_ratio_after_paste < 0.12 && features.total_characters_pasted > 40)
    reasons.push("Very few modifications were made after pasted content.");
  if (features.checker_run_count <= 1)
    reasons.push("The solution was tested only once.");
  if (features.checker_run_count >= 4)
    reasons.push("Multiple checker attempts and corrections reduced concern.");
  if (features.code_growth_consistency >= 0.7)
    reasons.push("Code growth was gradual and consistent.");
  if (features.session_duration_seconds >= 240)
    reasons.push("The session included sustained working time.");
  return reasons.slice(0, 4);
}

export function localRiskPrediction(features: BehaviourFeatures): RiskResult {
  if (isHighConfidenceFullPaste(features)) {
    return {
      predicted_class: "suspicious",
      probabilities: { normal: 0, assisted: 0, suspicious: 1 },
      risk_score: 100,
      risk_level: "Very High Risk",
      explanations: explainRisk(features),
      feature_values: features,
    };
  }
  const suspiciousSignals =
    features.paste_ratio * 44 +
    Math.min(features.largest_paste_size / 8, 25) +
    (features.session_duration_seconds < 45 ? 18 : 0) +
    (features.checker_run_count <= 1 ? 9 : 0) +
    (1 - features.edit_ratio_after_paste) * (features.paste_ratio > 0.25 ? 14 : 0) +
    (1 - features.code_growth_consistency) * 10;
  const reducers =
    Math.min(features.checker_run_count * 2.4, 12) +
    Math.min(features.session_duration_seconds / 45, 10) +
    Math.min(features.deleted_character_count / 20, 8);
  const risk = Math.max(2, Math.min(98, suspiciousSignals - reducers));
  const predicted_class = risk < 30 ? "normal" : risk < 65 ? "assisted" : "suspicious";
  const suspicious = Math.max(0.02, Math.min(0.96, risk / 100));
  const normal = Math.max(0.02, Math.min(0.96, (100 - risk) / 100));
  const assisted = Math.max(0.02, 1 - normal * 0.7 - suspicious * 0.7);
  const total = normal + assisted + suspicious;
  return {
    predicted_class,
    probabilities: {
      normal: normal / total,
      assisted: assisted / total,
      suspicious: suspicious / total,
    },
    risk_score: risk,
    risk_level: riskLevel(risk),
    explanations: explainRisk(features),
    feature_values: features,
  };
}

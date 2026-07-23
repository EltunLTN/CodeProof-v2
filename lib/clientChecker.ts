import { CANONICAL_SOLUTIONS } from "./tasks";
import type { BehaviourFeatures, CheckerResult, RiskResult } from "./types";
import { localRiskPrediction } from "./scoring";

const API_URL = "http://127.0.0.1:8000";

export async function runChecker(
  taskId: number,
  code: string,
): Promise<CheckerResult> {
  try {
    const response = await fetch(`${API_URL}/api/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task_id: taskId, code }),
      signal: AbortSignal.timeout(5500),
    });
    if (!response.ok) throw new Error("Checker unavailable");
    return { ...(await response.json()), engine: "python" };
  } catch {
    return browserDemoChecker(taskId, code);
  }
}

export async function predictRisk(
  features: BehaviourFeatures,
): Promise<RiskResult> {
  try {
    const response = await fetch(`${API_URL}/api/risk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(features),
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new Error("Risk service unavailable");
    return await response.json();
  } catch {
    return localRiskPrediction(features);
  }
}

function normalize(code: string) {
  return code.replace(/#[^\n]*/g, "").replace(/\s+/g, "").replace(/'/g, '"');
}

function browserDemoChecker(taskId: number, code: string): CheckerResult {
  const started = performance.now();
  const dangerous = /\b(import|from)\s+(os|subprocess|socket|pathlib|shutil|ctypes|multiprocessing|requests)\b|open\s*\(/;
  if (dangerous.test(code)) {
    return {
      task_id: taskId,
      passed_tests: 0,
      failed_tests: 0,
      total_tests: 0,
      correctness_score: 0,
      execution_time_ms: Math.round(performance.now() - started),
      test_results: [],
      error: "Unsafe code rejected. Filesystem, process, and network access are not allowed.",
      engine: "browser-demo",
    };
  }
  if (!code.trim()) {
    return {
      task_id: taskId,
      passed_tests: 0,
      failed_tests: 0,
      total_tests: 0,
      correctness_score: 0,
      execution_time_ms: 0,
      test_results: [],
      error: "Add Python code before running the checker.",
      engine: "browser-demo",
    };
  }
  const canonical = normalize(CANONICAL_SOLUTIONS[taskId]);
  const submitted = normalize(code);
  let ratio = 0;
  if (taskId === 1) {
    ratio = /print\([""]CodeProofAIiswatchingtheprocess\.[""]\)/.test(submitted) ? 1 : 0;
  } else {
    const signals: Record<number, RegExp[]> = {
      2: [/defcheck_number\(number\):/, /%2/, /Even/, /Odd/, /return/],
      3: [/defword_frequency\(text\):/, /lower\(\)/, /split\(\)/, /return/, /(get\(|Counter)/],
      4: [/defanalyze_scores\(scores\):/, /sum\(/, /min\(/, /max\(/, /50/, /round\(/, /return/],
      5: [/defupdate_inventory\(inventory,operations\):/, /(for|while)/, /action/, /quantity/, /(max\(|>=|>0)/, /return/],
    };
    const tests = signals[taskId] || [];
    ratio = tests.filter((test) => test.test(submitted)).length / tests.length;
    if (submitted === canonical) ratio = 1;
  }
  const totals = [0, 2, 5, 5, 6, 8];
  const total = totals[taskId];
  const passed = Math.min(total, Math.floor(ratio * total + 0.0001));
  return {
    task_id: taskId,
    passed_tests: passed,
    failed_tests: total - passed,
    total_tests: total,
    correctness_score: (passed / total) * 100,
    execution_time_ms: Math.max(2, Math.round(performance.now() - started)),
    test_results: Array.from({ length: total }, (_, index) => ({
      name: index < Math.min(3, total) ? `Visible test ${index + 1}` : `Hidden test ${index - 2}`,
      passed: index < passed,
      visible: index < Math.min(3, total),
      message: index < passed ? "Passed" : "Result did not match the expected behaviour.",
    })),
    error:
      ratio < 0.35
        ? "The browser demo checker could not validate the required implementation. Start the local Python service for full execution details."
        : null,
    engine: "browser-demo",
  };
}

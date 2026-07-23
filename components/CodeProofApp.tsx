"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { runChecker, predictRisk } from "../lib/clientChecker";
import { finalEvaluation, recommendation, riskLevel } from "../lib/scoring";
import { EMPTY_FEATURES, SIMULATIONS } from "../lib/simulations";
import { CANONICAL_SOLUTIONS, TASKS } from "../lib/tasks";
import type {
  Attempt,
  BehaviourFeatures,
  RiskResult,
  TaskProgress,
} from "../lib/types";

const ICONS = { tasks: "⌘", analytics: "◫", activity: "⌁", reports: "≡", settings: "⚙" };

function initialProgress(): Record<number, TaskProgress> {
  return Object.fromEntries(
    TASKS.map((task) => [
      task.id,
      { code: task.starterCode, status: "not-started", correctness: null, risk: null, finalScore: null },
    ]),
  );
}

function highlightPython(code: string) {
  const escaped = code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped
    .replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g, '<span class="tok-string">$1</span>')
    .replace(/\b(def|return|if|else|elif|for|while|in|not|and|or|pass|continue|True|False|None|is)\b/g, '<span class="tok-keyword">$1</span>')
    .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-number">$1</span>')
    .replace(/(#.*)$/gm, '<span class="tok-comment">$1</span>');
}

function formatTime(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function ScoreRing({ value, label, tone = "coral" }: { value: number | null; label: string; tone?: "coral" | "green" | "amber" }) {
  const shown = value ?? 0;
  return (
    <div className={`score-ring ${tone}`} style={{ "--score": shown } as React.CSSProperties}>
      <div className="score-ring-inner"><strong>{value === null ? "—" : shown.toFixed(1)}</strong><span>{label}</span></div>
    </div>
  );
}

function CodeEditor({ value, onChange, onPaste, onBlur }: {
  value: string;
  onChange: (value: string) => void;
  onPaste: (size: number) => void;
  onBlur: () => void;
}) {
  const highlightRef = useRef<HTMLPreElement>(null);
  const lines = Math.max(1, value.split("\n").length);
  return (
    <div className="editor-shell">
      <div className="editor-topbar">
        <div className="window-dots"><i /><i /><i /></div><span>solution.py</span><small>Python 3.11</small>
      </div>
      <div className="editor-body">
        <div className="line-numbers" aria-hidden="true">{Array.from({ length: lines }, (_, index) => <span key={index}>{index + 1}</span>)}</div>
        <pre ref={highlightRef} className="code-highlight" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `${highlightPython(value)}\n` }} />
        <textarea
          aria-label="Python code editor"
          data-testid="code-editor"
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onPaste={(event) => onPaste(event.clipboardData.getData("text").length)}
          onBlur={onBlur}
          onScroll={(event) => {
            if (highlightRef.current) {
              highlightRef.current.scrollTop = event.currentTarget.scrollTop;
              highlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Tab") {
              event.preventDefault();
              const editor = event.currentTarget;
              const start = editor.selectionStart;
              const end = editor.selectionEnd;
              onChange(`${value.slice(0, start)}    ${value.slice(end)}`);
              requestAnimationFrame(() => {
                editor.selectionStart = editor.selectionEnd = start + 4;
              });
            }
          }}
        />
      </div>
      <div className="editor-status"><span>Spaces: 4</span><span>UTF-8</span><span>Ln {lines}</span></div>
    </div>
  );
}

function AnalyticsView({ attempts }: { attempts: Attempt[] }) {
  const displayAttempts = attempts.length ? attempts : [
    { id: "a", taskId: 2, task: "Even or Odd", timestamp: "Demo record", correctness: 100, risk: 14, finalScore: 95.1, predictedClass: "normal", recommendation: "No review required" },
    { id: "b", taskId: 3, task: "Count Word Frequency", timestamp: "Demo record", correctness: 80, risk: 48, finalScore: 66.6, predictedClass: "assisted", recommendation: "Optional review" },
    { id: "c", taskId: 5, task: "Simple Inventory Manager", timestamp: "Demo record", correctness: 100, risk: 87, finalScore: 69.6, predictedClass: "suspicious", recommendation: "Strong review recommended" },
  ];
  const avg = (key: "correctness" | "risk" | "finalScore") => displayAttempts.reduce((sum, item) => sum + item[key], 0) / displayAttempts.length;
  const buckets = [
    { label: "Low", count: displayAttempts.filter((a) => a.risk < 30).length, color: "#1f9d65" },
    { label: "Moderate", count: displayAttempts.filter((a) => a.risk >= 30 && a.risk < 60).length, color: "#d78b18" },
    { label: "High", count: displayAttempts.filter((a) => a.risk >= 60 && a.risk < 80).length, color: "#e75a42" },
    { label: "Very high", count: displayAttempts.filter((a) => a.risk >= 80).length, color: "#bd2742" },
  ];
  const importance: Array<[string, number]> = [
    ["Paste ratio", 92], ["Session duration", 78], ["Largest paste", 71],
    ["Edit ratio after paste", 65], ["Code growth", 58], ["Checker runs", 44],
  ];
  return (
    <main className="analytics-page">
      <header className="page-heading">
        <div><p className="eyebrow">Instructor workspace</p><h1>Assessment analytics</h1><p>Review cohort patterns without treating a model signal as proof.</p></div>
        <span className="live-pill"><i /> Model online</span>
      </header>
      <section className="metric-grid">
        {[
          ["Total sessions", displayAttempts.length.toString(), "Recorded attempts"],
          ["Avg. correctness", `${avg("correctness").toFixed(1)}%`, "Test performance"],
          ["Avg. risk", `${avg("risk").toFixed(1)}%`, "Behaviour signal"],
          ["Avg. final score", `${avg("finalScore").toFixed(1)}%`, "Combined evaluation"],
        ].map(([label, value, detail]) => <article className="metric-card" key={label}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>)}
      </section>
      <section className="analytics-grid">
        <article className="panel chart-card">
          <div className="panel-heading"><div><span>Risk distribution</span><small>Current local dataset</small></div></div>
          <div className="bar-chart">{buckets.map((bucket) => <div className="bar-column" key={bucket.label}><strong>{bucket.count}</strong><div className="bar-track"><i style={{ height: `${Math.max(12, bucket.count * 35)}px`, background: bucket.color }} /></div><span>{bucket.label}</span></div>)}</div>
        </article>
        <article className="panel importance-card">
          <div className="panel-heading"><div><span>Global feature importance</span><small>Random Forest · synthetic validation data</small></div></div>
          <div className="importance-list">{importance.map(([label, amount]) => <div key={label}><span>{label}</span><div><i style={{ width: `${amount}%` }} /></div><strong>{amount}%</strong></div>)}</div>
          <p className="muted-note">Importance shows model influence across samples. It is not evidence about an individual student.</p>
        </article>
      </section>
      <article className="panel attempts-table">
        <div className="panel-heading"><div><span>Recent task attempts</span><small>Stored on this device</small></div></div>
        <div className="table-scroll"><table><thead><tr><th>Task</th><th>Correctness</th><th>Risk</th><th>Final</th><th>Class</th><th>Recommendation</th><th>Time</th></tr></thead>
          <tbody>{displayAttempts.map((attempt) => <tr key={attempt.id}><td>{attempt.task}</td><td>{attempt.correctness.toFixed(1)}%</td><td><span className={`risk-dot ${attempt.risk < 30 ? "low" : attempt.risk < 60 ? "moderate" : "high"}`} />{attempt.risk.toFixed(1)}%</td><td><strong>{attempt.finalScore.toFixed(1)}%</strong></td><td><span className="class-tag">{attempt.predictedClass}</span></td><td>{attempt.recommendation}</td><td>{attempt.timestamp}</td></tr>)}</tbody>
        </table></div>
      </article>
    </main>
  );
}

export default function CodeProofApp() {
  const [view, setView] = useState<"tasks" | "analytics">("tasks");
  const [taskId, setTaskId] = useState(1);
  const [progress, setProgress] = useState(initialProgress);
  const [features, setFeatures] = useState<Record<number, BehaviourFeatures>>(Object.fromEntries(TASKS.map((task) => [task.id, { ...EMPTY_FEATURES }])));
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [outputOpen, setOutputOpen] = useState(true);
  const [running, setRunning] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [modal, setModal] = useState<"how" | "formula" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const openedAt = useRef(0);
  const previousLength = useRef(TASKS[0].starterCode.length);
  const pendingPaste = useRef(0);
  const lastChangeAt = useRef(0);

  const task = TASKS[taskId - 1];
  const taskProgress = progress[taskId];
  const currentFeatures = features[taskId];
  const risk = taskProgress.risk;
  const correctness = taskProgress.correctness;
  const evaluation = correctness === null || risk === null ? null : finalEvaluation(correctness, risk);

  useEffect(() => {
    const now = Date.now();
    openedAt.current = now;
    lastChangeAt.current = now;
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem("codeproof-state-v1");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.progress) setProgress(parsed.progress);
          if (parsed.features) setFeatures(parsed.features);
          if (parsed.attempts) setAttempts(parsed.attempts);
        }
        const savedTheme = localStorage.getItem("codeproof-theme");
        if (savedTheme === "dark") setTheme("dark");
      } catch {}
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("codeproof-state-v1", JSON.stringify({ progress, features, attempts }));
  }, [progress, features, attempts, hydrated]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (hydrated) localStorage.setItem("codeproof-theme", theme);
  }, [theme, hydrated]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFeatures((current) => ({
        ...current,
        [taskId]: { ...current[taskId], session_duration_seconds: current[taskId].session_duration_seconds + 1 },
      }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [taskId]);

  useEffect(() => {
    const now = Date.now();
    openedAt.current = now;
    lastChangeAt.current = now;
  }, [taskId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const totalPoints = useMemo(() => TASKS.reduce((sum, item) => {
    const score = progress[item.id].finalScore;
    return sum + (score === null ? 0 : item.points * score / 100);
  }, 0), [progress]);

  function updateCode(code: string) {
    const delta = code.length - previousLength.current;
    const now = Date.now();
    const pasted = pendingPaste.current > 0 ? Math.max(delta, pendingPaste.current) : 0;
    const typed = delta > 0 && pasted === 0 ? delta : 0;
    const deleted = delta < 0 ? Math.abs(delta) : 0;
    const burst = typed >= 12 && now - lastChangeAt.current < 700 ? 1 : 0;
    setProgress((current) => ({ ...current, [taskId]: { ...current[taskId], code, status: current[taskId].status === "completed" ? "completed" : "in-progress" } }));
    setFeatures((current) => {
      const item = current[taskId];
      const inserted = item.total_characters_typed + item.total_characters_pasted + typed + pasted;
      const nextPasted = item.total_characters_pasted + pasted;
      return {
        ...current,
        [taskId]: {
          ...item,
          total_characters_typed: item.total_characters_typed + typed,
          total_characters_pasted: nextPasted,
          paste_count: item.paste_count + (pasted > 0 ? 1 : 0),
          largest_paste_size: Math.max(item.largest_paste_size, pasted),
          deletion_count: item.deletion_count + (deleted > 0 ? 1 : 0),
          deleted_character_count: item.deleted_character_count + deleted,
          number_of_code_changes: item.number_of_code_changes + 1,
          average_typing_speed: (item.total_characters_typed + typed) / Math.max(item.session_duration_seconds, 1),
          paste_ratio: nextPasted / Math.max(inserted, 1),
          edit_ratio_after_paste: (item.deleted_character_count + deleted + item.total_characters_typed + typed) / Math.max(nextPasted, 1),
          code_growth_consistency: pasted > 90 ? Math.max(0.05, item.code_growth_consistency - 0.18) : Math.min(1, item.code_growth_consistency + 0.015),
          final_code_length: code.length,
          large_paste_event_count: item.large_paste_event_count + (pasted >= 100 ? 1 : 0),
          burst_typing_event_count: item.burst_typing_event_count + burst,
        },
      };
    });
    pendingPaste.current = 0;
    previousLength.current = code.length;
    lastChangeAt.current = now;
  }

  async function handleRun() {
    setRunning(true);
    setOutputOpen(true);
    const elapsed = (Date.now() - openedAt.current) / 1000;
    const nextFeatures: BehaviourFeatures = {
      ...currentFeatures,
      checker_run_count: currentFeatures.checker_run_count + 1,
      time_before_first_run: currentFeatures.time_before_first_run || elapsed,
      final_code_length: taskProgress.code.length,
    };
    setFeatures((current) => ({ ...current, [taskId]: nextFeatures }));
    const checker = await runChecker(taskId, taskProgress.code);
    let riskResult: RiskResult | undefined;
    if (nextFeatures.session_duration_seconds >= 15 || nextFeatures.number_of_code_changes >= 5) riskResult = await predictRisk(nextFeatures);
    const riskScore = riskResult?.risk_score ?? null;
    const final = riskScore === null ? checker.correctness_score : finalEvaluation(checker.correctness_score, riskScore).finalScore;
    const completed = checker.correctness_score === 100;
    setProgress((current) => ({
      ...current,
      [taskId]: { ...current[taskId], checker, riskResult, correctness: checker.correctness_score, risk: riskScore, finalScore: final, status: completed ? "completed" : "in-progress" },
    }));
    const attempt: Attempt = {
      id: `${Date.now()}-${taskId}`, taskId, task: task.title, timestamp: new Date().toLocaleString(),
      correctness: checker.correctness_score, risk: riskScore ?? 0, finalScore: final,
      predictedClass: riskResult?.predicted_class ?? "insufficient-data",
      recommendation: riskScore === null ? "Collect more activity" : recommendation(riskScore),
    };
    setAttempts((current) => [attempt, ...current].slice(0, 30));
    fetch("http://127.0.0.1:8000/api/attempts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(attempt) }).catch(() => undefined);
    setRunning(false);
    setToast(completed ? "All tests passed — excellent work." : "Checker run complete.");
  }

  async function simulate(kind: "normal" | "assisted" | "suspicious") {
    const sample = { ...SIMULATIONS[kind], final_code_length: CANONICAL_SOLUTIONS[taskId].length };
    setFeatures((current) => ({ ...current, [taskId]: sample }));
    setProgress((current) => ({ ...current, [taskId]: { ...current[taskId], code: CANONICAL_SOLUTIONS[taskId], status: "in-progress" } }));
    previousLength.current = CANONICAL_SOLUTIONS[taskId].length;
    const result = await predictRisk(sample);
    setProgress((current) => ({ ...current, [taskId]: { ...current[taskId], risk: result.risk_score, riskResult: result } }));
    setToast(`${kind[0].toUpperCase()}${kind.slice(1)} session loaded.`);
  }

  function selectTask(id: number) {
    setTaskId(id);
    setView("tasks");
    previousLength.current = progress[id].code.length;
  }

  function resetCode() {
    previousLength.current = task.starterCode.length;
    setProgress((current) => ({
      ...current,
      [taskId]: { ...current[taskId], code: task.starterCode, checker: undefined, correctness: null, risk: null, finalScore: null, riskResult: undefined, status: "not-started" },
    }));
    setFeatures((current) => ({ ...current, [taskId]: { ...EMPTY_FEATURES } }));
    setToast("Starter code restored.");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand-mark" aria-label="CodeProof AI home" onClick={() => setView("tasks")}><span>&lt;/&gt;</span></button>
        <nav aria-label="Primary navigation">
          <button className={view === "tasks" ? "active" : ""} onClick={() => setView("tasks")} data-label="Tasks"><span>{ICONS.tasks}</span></button>
          <button className={view === "analytics" ? "active" : ""} onClick={() => setView("analytics")} data-label="Analytics"><span>{ICONS.analytics}</span></button>
          <button onClick={() => setModal("how")} data-label="Activity"><span>{ICONS.activity}</span></button>
          <button onClick={() => setToast("Reports are generated from completed attempts.")} data-label="Reports"><span>{ICONS.reports}</span></button>
          <button onClick={() => setToast("Preferences are saved on this device.")} data-label="Settings"><span>{ICONS.settings}</span></button>
        </nav>
        <div className="sidebar-bottom">
          <button onClick={() => setTheme(theme === "light" ? "dark" : "light")} data-label="Toggle theme"><span>{theme === "light" ? "☾" : "☀"}</span></button>
          <button className="avatar" data-label="Student profile">AS</button>
        </div>
      </aside>

      {view === "analytics" ? <AnalyticsView attempts={attempts} /> : (
        <>
          <main className="workspace">
            <header className="workspace-header">
              <div className="mobile-brand"><span>&lt;/&gt;</span><strong>CodeProof AI</strong></div>
              <div className="session-chip"><i /> Session active <strong>{formatTime(currentFeatures.session_duration_seconds)}</strong></div>
              <button className="text-button" onClick={() => setModal("how")}>How it works <span>↗</span></button>
            </header>
            <section className="task-hero">
              <div className="task-kicker"><span>Task {task.id} of 5</span><i />{task.points} points</div>
              <div className="title-row"><h1>{task.title}</h1><span className={`difficulty ${task.difficulty.toLowerCase()}`}>{task.difficulty}</span></div>
              <p className="task-description">{task.description}</p>
              {task.signature && <code className="signature">{task.signature}</code>}
              <div className="instruction-grid">
                <div><h2>Requirements</h2><ul>{task.requirements.map((item) => <li key={item}><span>✓</span>{item}</li>)}</ul></div>
                <div className="example-card"><div><span>Example</span><small>Visible reference</small></div><pre>{task.example}</pre></div>
              </div>
            </section>
            <section className="editor-section">
              <div className="section-heading">
                <div><h2>Your solution</h2><span>Activity is measured as aggregate events—never individual keystrokes.</span></div>
                <button className="ghost-button" onClick={resetCode}>↻ Reset code</button>
              </div>
              <CodeEditor
                value={taskProgress.code}
                onChange={updateCode}
                onPaste={(size) => { pendingPaste.current = size; }}
                onBlur={() => setFeatures((current) => ({ ...current, [taskId]: { ...current[taskId], focus_loss_count: current[taskId].focus_loss_count + 1 } }))}
              />
              <div className="editor-actions">
                <button className="primary-button" onClick={handleRun} disabled={running}>{running ? <><i className="spinner" /> Running tests…</> : <><span>▶</span> Run checker</>}</button>
                <button className="secondary-button" onClick={() => setOutputOpen(!outputOpen)}>{outputOpen ? "Hide" : "Show"} output</button>
                <button className="secondary-button" onClick={() => setProgress((current) => ({ ...current, [taskId]: { ...current[taskId], checker: undefined } }))}>Clear output</button>
                <span className="shortcut">Ctrl + Enter</span>
              </div>
              {outputOpen && (
                <div className="console">
                  <div className="console-header"><div><span>Output</span>{taskProgress.checker && <small className={taskProgress.checker.error ? "error" : "success"}>{taskProgress.checker.error ? "Issues found" : "Execution complete"}</small>}</div><span>{taskProgress.checker ? `${taskProgress.checker.execution_time_ms} ms` : "Ready"}</span></div>
                  {!taskProgress.checker ? <div className="console-empty"><span>›_</span><p>Run the checker to see test results and execution output.</p></div> : (
                    <div className="console-content">
                      {taskProgress.checker.error && <p className="console-error">{taskProgress.checker.error}</p>}
                      <div className="test-summary"><strong>{taskProgress.checker.passed_tests}/{taskProgress.checker.total_tests}</strong><span>tests passed</span><small>{taskProgress.checker.engine === "python" ? "Python execution service" : "Browser demo validation"}</small></div>
                      <div className="test-list">{taskProgress.checker.test_results.map((result, index) => <div key={`${result.name}-${index}`}><span className={result.passed ? "pass" : "fail"}>{result.passed ? "✓" : "×"}</span><strong>{result.name}</strong><small>{result.message || (result.passed ? "Passed" : "Failed")}</small>{!result.visible && <em>hidden</em>}</div>)}</div>
                    </div>
                  )}
                </div>
              )}
            </section>
            <section className="activity-section">
              <div className="section-heading"><div><h2>Coding activity</h2><span>Live, privacy-conscious session summary</span></div><span className="tracking-pill"><i /> Tracking</span></div>
              <div className="stat-grid">{[
                ["Time spent", formatTime(currentFeatures.session_duration_seconds), "◷"],
                ["Typed", `${currentFeatures.total_characters_typed} chars`, "T"],
                ["Pasted", `${currentFeatures.total_characters_pasted} chars`, "⎘"],
                ["Paste ratio", `${Math.round(currentFeatures.paste_ratio * 100)}%`, "◔"],
                ["Checker runs", currentFeatures.checker_run_count.toString(), "▶"],
                ["Edits", currentFeatures.number_of_code_changes.toString(), "✎"],
                ["Focus losses", currentFeatures.focus_loss_count.toString(), "◌"],
              ].map(([label, value, icon]) => <div className="stat-card" key={label}><span>{icon}</span><div><small>{label}</small><strong>{value}</strong></div></div>)}</div>
            </section>
            <section className="simulation-panel">
              <div><span className="demo-badge">Demo simulation</span><h2>Presentation scenarios</h2><p>Load a realistic behavioural profile to demonstrate how combined signals change the result.</p></div>
              <div className="simulation-actions">
                <button onClick={() => simulate("normal")}><i className="dot green" />Normal session</button>
                <button onClick={() => simulate("assisted")}><i className="dot amber" />Assisted session</button>
                <button onClick={() => simulate("suspicious")}><i className="dot red" />Suspicious session</button>
              </div>
            </section>
          </main>

          <aside className="results-panel">
            <section className="brand-panel"><div className="brand-lockup"><span>&lt;/&gt;</span><div><strong>CodeProof <em>AI</em></strong><small>Evaluate the code. Understand the process.</small></div></div></section>
            <section className="panel score-card">
              <div className="panel-heading"><div><span>Final evaluation</span><small>Correctness-led score</small></div><button aria-label="Score formula" onClick={() => setModal("formula")}>i</button></div>
              <ScoreRing value={evaluation?.finalScore ?? (correctness !== null && risk === null ? correctness : null)} label="final score" />
              <div className="score-breakdown">
                <div><span><i className="dot green" />Correctness</span><strong>{correctness === null ? "—" : `${correctness.toFixed(1)}%`}</strong></div>
                <div><span><i className="dot amber" />Behaviour risk</span><strong>{risk === null ? "—" : `${risk.toFixed(1)}%`}</strong></div>
                <div><span>Risk penalty</span><strong className="penalty">{evaluation ? `−${evaluation.riskPenalty.toFixed(1)}` : "—"}</strong></div>
              </div>
              {risk === null ? <div className="insufficient">Not enough activity data yet.<small>Interact for 15 seconds or make 5 code changes.</small></div> : <div className={`risk-banner ${risk < 30 ? "low" : risk < 60 ? "moderate" : "high"}`}><span>{riskLevel(risk)}</span><strong>{evaluation?.recommendation}</strong></div>}
            </section>
            {taskProgress.riskResult && (
              <section className="panel reasons-card">
                <div className="panel-heading"><div><span>Why this signal?</span><small>Top behavioural indicators</small></div></div>
                <ol>{taskProgress.riskResult.explanations.map((reason, index) => <li key={reason}><span>{index + 1}</span>{reason}</li>)}</ol>
                <p>A high score does not prove misconduct. It suggests the attempt may require review.</p>
              </section>
            )}
            <section className="panel task-list-card">
              <div className="panel-heading"><div><span>Tasks</span><small>{totalPoints.toFixed(1)} / 100 weighted points</small></div><strong>{progress[taskId].status.replace("-", " ")}</strong></div>
              <div className="overall-progress"><i style={{ width: `${totalPoints}%` }} /></div>
              <div className="task-list">{TASKS.map((item) => {
                const itemProgress = progress[item.id];
                return <button key={item.id} className={item.id === taskId ? "active" : ""} onClick={() => selectTask(item.id)}><span className={`task-status ${itemProgress.status}`}>{itemProgress.status === "completed" ? "✓" : item.id}</span><div><strong>{item.title}</strong><small>{item.difficulty} · {item.points} pts</small></div><em>{itemProgress.correctness === null ? "—" : `${Math.round(itemProgress.correctness)}%`}</em></button>;
              })}</div>
              <div className="task-navigation"><button disabled={taskId === 1} onClick={() => selectTask(taskId - 1)}>← Previous</button><button disabled={taskId === 5} onClick={() => selectTask(taskId + 1)}>Next →</button></div>
            </section>
            <section className="ethics-note"><span>⚖</span><p><strong>Human decision required</strong>Risk predictions are decision-support signals only. The final decision must be made by an instructor.</p></section>
          </aside>
        </>
      )}

      {modal && <div className="modal-backdrop" role="presentation" onMouseDown={() => setModal(null)}><div className="modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" onClick={() => setModal(null)}>×</button>
        {modal === "formula" ? <>
          <span className="modal-icon">ƒ</span><p className="eyebrow">Transparent calculation</p><h2>Final score formula</h2>
          <div className="formula-box">Final = Correctness × (1 − 0.35 × Risk / 100)</div>
          <p>Correctness remains the dominant signal. The risk adjustment can reduce a score by at most 35%, and no score is reduced until the checker runs.</p>
          <div className="formula-example"><span>Example</span><strong>90% correctness · 64% risk</strong><p>Penalty: 20.2 points → Final: 69.8%</p></div>
        </> : <>
          <span className="modal-icon">&lt;/&gt;</span><p className="eyebrow">Presentation overview</p><h2>How CodeProof AI works</h2>
          <div className="pipeline">{["Student writes code", "Activity events are recorded", "Behaviour features are extracted", "Python checker evaluates correctness", "ML model predicts behaviour risk", "Final score is calculated", "Instructor receives an explainable report"].map((step, index) => <div key={step}><span>{index + 1}</span><p>{step}</p>{index < 6 && <i>↓</i>}</div>)}</div>
          <div className="model-info"><strong>Random Forest Classifier</strong><span>18 behavioural features · 3 output classes</span><p>Trained on reproducible synthetic coding sessions for decision support—not automatic punishment.</p></div>
        </>}
      </div></div>}
      {toast && <div className="toast"><span>✓</span>{toast}</div>}
    </div>
  );
}

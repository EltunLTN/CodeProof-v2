"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { applyEditorTransaction } from "../lib/behaviour";
import { predictRisk, runChecker } from "../lib/clientChecker";
import { finalEvaluation, recommendation, riskLevel } from "../lib/scoring";
import { EMPTY_FEATURES, SIMULATIONS } from "../lib/simulations";
import { CANONICAL_SOLUTIONS, TASKS } from "../lib/tasks";
import type {
  ActivityEvent,
  Attempt,
  BehaviourFeatures,
  NativePasteSignal,
  RiskResult,
  TaskProgress,
} from "../lib/types";

const ICONS = { tasks: "⌘", analytics: "◫", activity: "⌁", reports: "≡", settings: "⚙" };
const STATE_KEY = "sherlock-state-v1";
const THEME_KEY = "sherlock-theme";

function initialProgress(): Record<number, TaskProgress> {
  return Object.fromEntries(TASKS.map((task) => [task.id, {
    code: task.starterCode,
    status: "not-started",
    correctness: null,
    risk: null,
    finalScore: null,
  }]));
}

function initialFeatures(): Record<number, BehaviourFeatures> {
  return Object.fromEntries(TASKS.map((task) => [task.id, { ...EMPTY_FEATURES }]));
}

function initialEvents(): Record<number, ActivityEvent[]> {
  return Object.fromEntries(TASKS.map((task) => [task.id, []]));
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
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function SherlockMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`sherlock-mark ${compact ? "compact" : ""}`} aria-hidden="true">
      <i className="lens"><b /><b /><b /><em>&lt;/&gt;</em></i><i className="handle" />
    </span>
  );
}

function ScoreRing({ value, label }: { value: number | null; label: string }) {
  const shown = value ?? 0;
  return (
    <div className="score-ring" style={{ "--score": shown } as React.CSSProperties}>
      <div className="score-ring-inner"><strong>{value === null ? "—" : shown.toFixed(1)}</strong><span>{label}</span></div>
    </div>
  );
}

type PasteCore = Omit<NativePasteSignal, "taskId" | "elapsedSeconds">;

function CodeEditor({
  value,
  pastePulse,
  onChange,
  onPaste,
  onKeyActivity,
  onBlur,
}: {
  value: string;
  pastePulse: boolean;
  onChange: (value: string) => void;
  onPaste: (signal: PasteCore) => void;
  onKeyActivity: () => void;
  onBlur: () => void;
}) {
  const highlightRef = useRef<HTMLPreElement>(null);
  const lines = Math.max(1, value.split("\n").length);
  return (
    <div className={`editor-shell ${pastePulse ? "paste-pulse" : ""}`}>
      <div className="editor-topbar">
        <div className="window-dots"><i /><i /><i /></div>
        <span>solution.py</span>
        <small>Python 3.11 · Evidence recording</small>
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
          onPaste={(event) => {
            const editor = event.currentTarget;
            const textLength = event.clipboardData.getData("text").length;
            const selected = editor.selectionEnd - editor.selectionStart;
            onPaste({
              id: crypto.randomUUID(),
              timestamp: Date.now(),
              textLength,
              previousCodeLength: value.length,
              expectedNewCodeLength: value.length - selected + textLength,
            });
          }}
          onBlur={onBlur}
          onScroll={(event) => {
            if (highlightRef.current) {
              highlightRef.current.scrollTop = event.currentTarget.scrollTop;
              highlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }
          }}
          onKeyDown={(event) => {
            if (!event.metaKey && !event.ctrlKey && !event.altKey) onKeyActivity();
            if (event.key === "Tab") {
              event.preventDefault();
              const editor = event.currentTarget;
              const start = editor.selectionStart;
              const end = editor.selectionEnd;
              onChange(`${value.slice(0, start)}    ${value.slice(end)}`);
              requestAnimationFrame(() => { editor.selectionStart = editor.selectionEnd = start + 4; });
            }
          }}
        />
      </div>
      <div className="editor-status"><span>Spaces: 4</span><span>UTF-8</span><span>Ln {lines}</span></div>
    </div>
  );
}

function AnalyticsView({ attempts }: { attempts: Attempt[] }) {
  const data = attempts.length ? attempts : [
    { id: "a", taskId: 2, task: "Even or Odd", timestamp: "Demo case", correctness: 100, risk: 14, finalScore: 95.1, predictedClass: "normal", recommendation: "No review required" },
    { id: "b", taskId: 3, task: "Count Word Frequency", timestamp: "Demo case", correctness: 80, risk: 48, finalScore: 66.6, predictedClass: "assisted", recommendation: "Optional review" },
    { id: "c", taskId: 5, task: "Simple Inventory Manager", timestamp: "Demo case", correctness: 100, risk: 100, finalScore: 65, predictedClass: "suspicious", recommendation: "Strong review recommended" },
  ];
  const avg = (key: "correctness" | "risk" | "finalScore") => data.reduce((sum, item) => sum + item[key], 0) / data.length;
  const buckets = [
    ["Low", data.filter((a) => a.risk < 30).length, "#16A66A"],
    ["Moderate", data.filter((a) => a.risk >= 30 && a.risk < 60).length, "#D98A17"],
    ["High", data.filter((a) => a.risk >= 60 && a.risk < 80).length, "#F05A67"],
    ["Very high", data.filter((a) => a.risk >= 80).length, "#E61946"],
  ] as const;
  return (
    <main className="analytics-page">
      <header className="page-heading">
        <div><p className="eyebrow">Sherlock intelligence desk</p><h1>Investigation analytics</h1><p>Review evidence patterns without treating a model signal as proof.</p></div>
        <span className="live-pill"><i /> Model online</span>
      </header>
      <section className="metric-grid">
        {[
          ["Case files", data.length.toString(), "Recorded investigations"],
          ["Avg. correctness", `${avg("correctness").toFixed(1)}%`, "Fact verification"],
          ["Avg. behaviour risk", `${avg("risk").toFixed(1)}%`, "Evidence signal"],
          ["Review recommended", data.filter((a) => a.risk >= 60).length.toString(), "Human decision required"],
        ].map(([label, value, detail]) => <article className="metric-card" key={label}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>)}
      </section>
      <section className="analytics-grid">
        <article className="panel chart-card">
          <div className="panel-heading"><div><span>Behaviour Analysis</span><small>Risk distribution across case files</small></div></div>
          <div className="bar-chart">{buckets.map(([label, count, color]) => <div className="bar-column" key={label}><strong>{count}</strong><div className="bar-track"><i style={{ height: `${Math.max(12, count * 42)}px`, background: color }} /></div><span>{label}</span></div>)}</div>
        </article>
        <article className="panel importance-card">
          <div className="panel-heading"><div><span>Evidence Signals</span><small>Random Forest · synthetic validation data</small></div></div>
          <div className="importance-list">{[
            ["Paste ratio", 92], ["Session duration", 78], ["Largest paste", 71],
            ["Edits after paste", 65], ["Code growth", 58], ["Checker runs", 44],
          ].map(([label, amount]) => <div key={label}><span>{label}</span><div><i style={{ width: `${amount}%` }} /></div><strong>{amount}%</strong></div>)}</div>
          <p className="muted-note">Importance describes aggregate model influence. It is not proof about an individual learner.</p>
        </article>
      </section>
      <article className="panel attempts-table">
        <div className="panel-heading"><div><span>Case Files</span><small>Stored on this device</small></div></div>
        <div className="table-scroll"><table><thead><tr><th>Task</th><th>Fact verification</th><th>Behaviour risk</th><th>Final</th><th>Deduction</th><th>Review recommendation</th><th>Time</th></tr></thead>
          <tbody>{data.map((attempt) => <tr key={attempt.id}><td>{attempt.task}</td><td>{attempt.correctness.toFixed(1)}%</td><td>{attempt.risk.toFixed(1)}%</td><td><strong>{attempt.finalScore.toFixed(1)}%</strong></td><td><span className="class-tag">{attempt.predictedClass}</span></td><td>{attempt.recommendation}</td><td>{attempt.timestamp}</td></tr>)}</tbody>
        </table></div>
      </article>
    </main>
  );
}

export default function SherlockApp() {
  const [view, setView] = useState<"tasks" | "analytics">("tasks");
  const [taskId, setTaskId] = useState(1);
  const [progress, setProgress] = useState(initialProgress);
  const [features, setFeatures] = useState(initialFeatures);
  const [events, setEvents] = useState(initialEvents);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [outputOpen, setOutputOpen] = useState(true);
  const [running, setRunning] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [modal, setModal] = useState<"how" | "formula" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pastePulse, setPastePulse] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const progressRef = useRef(progress);
  const featuresRef = useRef(features);
  const eventsRef = useRef(events);
  const openedAt = useRef(Date.now());
  const pendingPaste = useRef<NativePasteSignal | null>(null);
  const keyEvents = useRef(0);
  const lastChangeAt = useRef(Date.now());

  const task = TASKS[taskId - 1];
  const taskProgress = progress[taskId];
  const currentFeatures = features[taskId];
  const risk = taskProgress.risk;
  const correctness = taskProgress.correctness;
  const evaluation = correctness === null || risk === null ? null : finalEvaluation(correctness, risk);

  function commitProgress(next: Record<number, TaskProgress>) {
    progressRef.current = next;
    setProgress(next);
  }

  function commitFeatures(next: Record<number, BehaviourFeatures>) {
    featuresRef.current = next;
    setFeatures(next);
  }

  function pushEvent(event: ActivityEvent) {
    const next = { ...eventsRef.current, [event.taskId]: [...eventsRef.current[event.taskId], event].slice(-30) };
    eventsRef.current = next;
    setEvents(next);
  }

  function eventFor(type: ActivityEvent["type"], source: ActivityEvent["source"], added = 0, removed = 0): ActivityEvent {
    return {
      id: crypto.randomUUID(), type, source, taskId, charactersAdded: added, charactersRemoved: removed,
      currentCodeLength: progressRef.current[taskId].code.length,
      elapsedSeconds: (Date.now() - openedAt.current) / 1000,
      timestamp: Date.now(),
    };
  }

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem(STATE_KEY) ?? localStorage.getItem("codeproof-state-v1");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.progress) {
            const next = { ...initialProgress(), ...parsed.progress };
            progressRef.current = next;
            setProgress(next);
          }
          if (parsed.features) {
            const next = Object.fromEntries(TASKS.map((item) => [item.id, { ...EMPTY_FEATURES, ...parsed.features[item.id] }]));
            featuresRef.current = next;
            setFeatures(next);
          }
          if (parsed.attempts) {
            setAttempts(parsed.attempts.map((attempt: Attempt) => ({
              ...attempt,
              task: TASKS.find((item) => item.id === attempt.taskId)?.title ?? attempt.task,
            })));
          }
        }
        const savedTheme = localStorage.getItem(THEME_KEY) ?? localStorage.getItem("codeproof-theme");
        if (savedTheme === "dark") setTheme("dark");
      } catch {}
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (hydrated) localStorage.setItem(STATE_KEY, JSON.stringify({ progress, features, attempts }));
  }, [progress, features, attempts, hydrated]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (hydrated) localStorage.setItem(THEME_KEY, theme);
  }, [theme, hydrated]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const all = featuresRef.current;
      commitFeatures({ ...all, [taskId]: { ...all[taskId], session_duration_seconds: all[taskId].session_duration_seconds + 1 } });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [taskId]);

  useEffect(() => {
    openedAt.current = Date.now();
    lastChangeAt.current = Date.now();
    if (eventsRef.current[taskId].length === 0) pushEvent(eventFor("task-start", "system"));
  // eslint-disable-next-line react-hooks/exhaustive-deps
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
    const now = Date.now();
    const previousCode = progressRef.current[taskId].code;
    const result = applyEditorTransaction({
      features: featuresRef.current[taskId],
      previousCode,
      nextCode: code,
      starterCode: task.starterCode,
      nativePaste: pendingPaste.current,
      keyEvents: keyEvents.current,
      elapsedSeconds: (now - openedAt.current) / 1000,
      millisecondsSinceLastChange: now - lastChangeAt.current,
    });
    const nextProgress = {
      ...progressRef.current,
      [taskId]: {
        ...progressRef.current[taskId],
        code,
        status: progressRef.current[taskId].status === "completed" ? "completed" as const : "in-progress" as const,
      },
    };
    commitProgress(nextProgress);
    commitFeatures({ ...featuresRef.current, [taskId]: result.features });
    pushEvent({ ...eventFor(result.eventType, result.source, result.charactersAdded, result.charactersRemoved), currentCodeLength: code.length });
    pendingPaste.current = null;
    keyEvents.current = 0;
    lastChangeAt.current = now;
    if (result.pastePulse) {
      setPastePulse(true);
      window.setTimeout(() => setPastePulse(false), 900);
    }
  }

  async function handleRun() {
    setRunning(true);
    setOutputOpen(true);
    const elapsed = (Date.now() - openedAt.current) / 1000;
    const current = featuresRef.current[taskId];
    const nextFeatures: BehaviourFeatures = {
      ...current,
      checker_run_count: current.checker_run_count + 1,
      time_before_first_run: current.time_before_first_run || elapsed,
      final_code_length: progressRef.current[taskId].code.length,
    };
    commitFeatures({ ...featuresRef.current, [taskId]: nextFeatures });
    pushEvent(eventFor("checker-run", "checker"));
    const checker = await runChecker(taskId, progressRef.current[taskId].code);
    let riskResult: RiskResult | undefined;
    if (nextFeatures.initial_full_solution_paste || nextFeatures.session_duration_seconds >= 15 || nextFeatures.number_of_code_changes >= 5) {
      riskResult = await predictRisk(nextFeatures);
    }
    const riskScore = riskResult?.risk_score ?? null;
    const final = riskScore === null ? checker.correctness_score : finalEvaluation(checker.correctness_score, riskScore).finalScore;
    const passed = checker.correctness_score === 100;
    const nextProgress = {
      ...progressRef.current,
      [taskId]: {
        ...progressRef.current[taskId],
        checker,
        riskResult,
        correctness: checker.correctness_score,
        risk: riskScore,
        finalScore: final,
        status: (passed && (riskScore ?? 0) >= 60 ? "review-recommended" : passed ? "completed" : "in-progress") as TaskProgress["status"],
      },
    };
    commitProgress(nextProgress);
    pushEvent(eventFor(checker.error ? "error" : passed ? "passed" : "error", "checker"));
    const attempt: Attempt = {
      id: `${Date.now()}-${taskId}`, taskId, task: task.title, timestamp: new Date().toLocaleString(),
      correctness: checker.correctness_score, risk: riskScore ?? 0, finalScore: final,
      predictedClass: riskResult?.predicted_class ?? "insufficient-data",
      recommendation: riskScore === null ? "Collect more activity" : recommendation(riskScore),
    };
    setAttempts((items) => [attempt, ...items].slice(0, 30));
    fetch("http://127.0.0.1:8000/api/attempts", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(attempt),
    }).catch(() => undefined);
    setRunning(false);
    setToast(passed ? "Fact verification passed. Case report updated." : "Checker run complete.");
  }

  async function simulate(kind: "normal" | "assisted" | "suspicious") {
    const sample = { ...SIMULATIONS[kind], final_code_length: CANONICAL_SOLUTIONS[taskId].length };
    commitFeatures({ ...featuresRef.current, [taskId]: sample });
    commitProgress({ ...progressRef.current, [taskId]: { ...progressRef.current[taskId], code: CANONICAL_SOLUTIONS[taskId], status: "in-progress" } });
    const result = await predictRisk(sample);
    commitProgress({ ...progressRef.current, [taskId]: { ...progressRef.current[taskId], risk: result.risk_score, riskResult: result } });
    setToast(`${kind[0].toUpperCase()}${kind.slice(1)} evidence profile loaded.`);
  }

  function selectTask(id: number) {
    setTaskId(id);
    setView("tasks");
  }

  function resetCode() {
    commitProgress({ ...progressRef.current, [taskId]: {
      code: task.starterCode, checker: undefined, correctness: null, risk: null,
      finalScore: null, riskResult: undefined, status: "not-started",
    } });
    commitFeatures({ ...featuresRef.current, [taskId]: { ...EMPTY_FEATURES } });
    const nextEvents = { ...eventsRef.current, [taskId]: [] };
    eventsRef.current = nextEvents;
    setEvents(nextEvents);
    openedAt.current = Date.now();
    pushEvent(eventFor("reset", "system"));
    setToast("Starter code restored. Evidence counters reset.");
  }

  const timeline = events[taskId].slice(-6);
  const eventLabel: Record<ActivityEvent["type"], string> = {
    "task-start": "Investigation opened", typed: "Typed", edited: "Edited", deleted: "Deleted",
    paste: "Paste", "large-paste": "Large paste", "very-large-paste": "Very large paste",
    "checker-run": "Checker run", error: "Issues found", passed: "Fact verified", reset: "Reset",
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand-mark" aria-label="Sherlock AI home" onClick={() => setView("tasks")}><SherlockMark compact /></button>
        <nav aria-label="Primary navigation">
          <button className={view === "tasks" ? "active" : ""} onClick={() => setView("tasks")} data-label="Investigations"><span>{ICONS.tasks}</span></button>
          <button className={view === "analytics" ? "active" : ""} onClick={() => setView("analytics")} data-label="Analytics"><span>{ICONS.analytics}</span></button>
          <button onClick={() => setModal("how")} data-label="Evidence"><span>{ICONS.activity}</span></button>
          <button onClick={() => setToast("Case reports are generated from completed investigations.")} data-label="Reports"><span>{ICONS.reports}</span></button>
          <button onClick={() => setToast("Preferences are saved on this device.")} data-label="Settings"><span>{ICONS.settings}</span></button>
        </nav>
        <div className="sidebar-bottom">
          <button onClick={() => setTheme(theme === "light" ? "dark" : "light")} data-label="Toggle theme"><span>{theme === "light" ? "☾" : "☀"}</span></button>
          <button className="avatar" data-label="Instructor profile">AS</button>
        </div>
      </aside>

      {view === "analytics" ? <AnalyticsView attempts={attempts} /> : <>
        <main className="workspace">
          <header className="workspace-header">
            <div className="mobile-brand"><SherlockMark compact /><strong>Sherlock AI</strong></div>
            <div className="session-chip"><i /> Active Investigation <strong>{formatTime(currentFeatures.session_duration_seconds)}</strong><em>{timeline.length} clues</em></div>
            <button className="text-button" onClick={() => setModal("how")}>How it works <span>↗</span></button>
          </header>
          <section className="task-hero">
            <div className="task-kicker"><span>Case {task.id} of 5</span><i />{task.points} points</div>
            <div className="title-row"><h1>{task.title}</h1><span className={`difficulty ${task.difficulty.toLowerCase()}`}>{task.difficulty}</span></div>
            <p className="task-description">{task.description}</p>
            {task.signature && <code className="signature">{task.signature}</code>}
            <div className="instruction-grid">
              <div><h2>Fact Verification</h2><ul>{task.requirements.map((item) => <li key={item}><span>✓</span>{item}</li>)}</ul></div>
              <div className="example-card"><div><span>Visible Evidence</span><small>Reference</small></div><pre>{task.example}</pre></div>
            </div>
          </section>
          <section className="editor-section">
            <div className="section-heading">
              <div><h2>Evidence Workbench</h2><span>Aggregate activity events are recorded—never individual keystrokes.</span></div>
              <button className="ghost-button" onClick={resetCode}>↻ Reset case</button>
            </div>
            <CodeEditor
              value={taskProgress.code}
              pastePulse={pastePulse}
              onChange={updateCode}
              onPaste={(signal) => { pendingPaste.current = { ...signal, taskId, elapsedSeconds: (Date.now() - openedAt.current) / 1000 }; }}
              onKeyActivity={() => { keyEvents.current += 1; }}
              onBlur={() => {
                const all = featuresRef.current;
                commitFeatures({ ...all, [taskId]: { ...all[taskId], focus_loss_count: all[taskId].focus_loss_count + 1 } });
              }}
            />
            <div className="live-clues">
              <span><b>T</b>{currentFeatures.total_characters_typed} typed</span>
              <span><b>P</b>{currentFeatures.total_characters_pasted} pasted</span>
              <span><b>D</b>{currentFeatures.deleted_character_count} deleted</span>
              <span><b>R</b>{currentFeatures.checker_run_count} runs</span>
            </div>
            <div className="timeline-strip" aria-label="Investigation timeline">
              <strong>Investigation Timeline</strong>
              <div>{timeline.map((item) => <span className={item.type.includes("paste") ? "paste-event" : item.type === "passed" ? "pass-event" : ""} key={item.id}><i />{eventLabel[item.type]}{item.charactersAdded > 0 ? ` · ${item.charactersAdded}` : ""}</span>)}</div>
            </div>
            <div className="editor-actions">
              <button className="primary-button" onClick={handleRun} disabled={running}>{running ? <><i className="spinner" /> Verifying…</> : <><span>▶</span> Run fact checker</>}</button>
              <button className="secondary-button" onClick={() => setOutputOpen(!outputOpen)}>{outputOpen ? "Hide" : "Show"} output</button>
              <button className="secondary-button" onClick={() => commitProgress({ ...progressRef.current, [taskId]: { ...progressRef.current[taskId], checker: undefined } })}>Clear output</button>
              <span className="shortcut">Ctrl + Enter</span>
            </div>
            {outputOpen && <div className="console">
              <div className="console-header"><div><span>Fact Verification Output</span>{taskProgress.checker && <small className={taskProgress.checker.error ? "error" : "success"}>{taskProgress.checker.error ? "Issues found" : "Execution complete"}</small>}</div><span>{taskProgress.checker ? `${taskProgress.checker.execution_time_ms} ms` : "Ready"}</span></div>
              {!taskProgress.checker ? <div className="console-empty"><span>›_</span><p>Run the checker to verify facts and produce a case report.</p></div> : <div className="console-content">
                {taskProgress.checker.error && <p className="console-error">{taskProgress.checker.error}</p>}
                <div className="test-summary"><strong>{taskProgress.checker.passed_tests}/{taskProgress.checker.total_tests}</strong><span>tests passed</span><small>{taskProgress.checker.engine === "python" ? "Python execution service" : "Browser demo validation"}</small></div>
                <div className="test-list">{taskProgress.checker.test_results.map((result, index) => <div key={`${result.name}-${index}`}><span className={result.passed ? "pass" : "fail"}>{result.passed ? "✓" : "×"}</span><strong>{result.name}</strong><small>{result.message || (result.passed ? "Passed" : "Failed")}</small>{!result.visible && <em>hidden</em>}</div>)}</div>
              </div>}
            </div>}
          </section>
          <section className="activity-section">
            <div className="section-heading"><div><h2>Digital Clues</h2><span>Live, privacy-conscious behaviour summary</span></div><span className="tracking-pill"><i /> Recording</span></div>
            <div className="stat-grid">{[
              ["Time spent", formatTime(currentFeatures.session_duration_seconds), "E1"],
              ["Typed", `${currentFeatures.total_characters_typed} chars`, "E2"],
              ["Pasted", `${currentFeatures.total_characters_pasted} chars`, "E3"],
              ["Paste ratio", `${Math.round(currentFeatures.paste_ratio * 100)}%`, "E4"],
              ["Checker runs", currentFeatures.checker_run_count.toString(), "E5"],
              ["Code changes", currentFeatures.number_of_code_changes.toString(), "E6"],
              ["First action", currentFeatures.first_meaningful_action ?? "Waiting", "E7"],
            ].map(([label, value, evidence]) => <div className="stat-card" key={label}><span>{evidence}</span><div><small>{label}</small><strong>{value}</strong></div></div>)}</div>
          </section>
          <section className="simulation-panel">
            <div><span className="demo-badge">Forensic simulation</span><h2>Evidence profiles</h2><p>Load a reproducible profile to see how the Random Forest combines multiple signals.</p></div>
            <div className="simulation-actions">
              <button onClick={() => simulate("normal")}><i className="dot green" />Normal</button>
              <button onClick={() => simulate("assisted")}><i className="dot amber" />Assisted</button>
              <button onClick={() => simulate("suspicious")}><i className="dot red" />Suspicious</button>
            </div>
          </section>
        </main>

        <aside className="results-panel">
          <section className="brand-panel"><div className="brand-lockup"><SherlockMark /><div><strong>Sherlock <em>AI</em></strong><small>Every code submission leaves a trace.</small><small>Investigate the code. Understand the process.</small></div></div></section>
          <section className="panel score-card">
            <div className="panel-heading"><div><span>Case Report</span><small>Correctness-led final evaluation</small></div><button aria-label="Score formula" onClick={() => setModal("formula")}>i</button></div>
            <ScoreRing value={evaluation?.finalScore ?? (correctness !== null && risk === null ? correctness : null)} label="final score" />
            <div className="score-breakdown">
              <div><span><i className="evidence-id blue">E</i>Fact Verification</span><strong>{correctness === null ? "—" : `${correctness.toFixed(1)}%`}</strong></div>
              <div><span><i className="evidence-id red">P</i>Behaviour Analysis</span><strong>{risk === null ? "—" : `${risk.toFixed(1)}%`}</strong></div>
              <div><span>Risk penalty</span><strong className="penalty">{evaluation ? `−${evaluation.riskPenalty.toFixed(1)}` : "—"}</strong></div>
            </div>
            {risk === null ? <div className="insufficient">Evidence gathering in progress.<small>Risk appears after 15 seconds, 5 changes, or an immediate full paste.</small></div> : <div className={`risk-banner ${risk < 30 ? "low" : risk < 60 ? "moderate" : "high"}`}><span>{riskLevel(risk)}</span><strong>{evaluation?.recommendation}</strong></div>}
          </section>
          {taskProgress.riskResult && <section className="panel reasons-card">
            <div className="panel-heading"><div><span>Deduction Result</span><small>Top evidence signals</small></div></div>
            <ol>{taskProgress.riskResult.explanations.map((reason, index) => <li key={reason}><span>E{index + 1}</span>{reason}</li>)}</ol>
            <p>A high score does not prove misconduct. It recommends an instructor review.</p>
          </section>}
          <section className="panel task-list-card">
            <div className="panel-heading"><div><span>Case Files</span><small>{totalPoints.toFixed(1)} / 100 weighted points</small></div><strong>{progress[taskId].status.replace("-", " ")}</strong></div>
            <div className="overall-progress"><i style={{ width: `${totalPoints}%` }} /></div>
            <div className="task-list">{TASKS.map((item) => {
              const itemProgress = progress[item.id];
              return <button key={item.id} className={item.id === taskId ? "active" : ""} onClick={() => selectTask(item.id)}><span className={`task-status ${itemProgress.status}`}>{itemProgress.status === "completed" ? "✓" : itemProgress.status === "review-recommended" ? "!" : item.id}</span><div><strong>{item.title}</strong><small>{item.difficulty} · {item.points} pts</small></div><em>{itemProgress.correctness === null ? "—" : `${Math.round(itemProgress.correctness)} / ${Math.round(itemProgress.risk ?? 0)}`}</em></button>;
            })}</div>
            <div className="task-navigation"><button disabled={taskId === 1} onClick={() => selectTask(taskId - 1)}>← Previous</button><button disabled={taskId === 5} onClick={() => selectTask(taskId + 1)}>Next →</button></div>
          </section>
          <section className="ethics-note"><span>⚖</span><p><strong>Human decision required</strong>Predictions are decision-support signals. The final decision belongs to an instructor.</p></section>
        </aside>
      </>}

      {modal && <div className="modal-backdrop" role="presentation" onMouseDown={() => setModal(null)}><div className="modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" onClick={() => setModal(null)}>×</button>
        {modal === "formula" ? <>
          <span className="modal-icon">ƒ</span><p className="eyebrow">Transparent calculation</p><h2>Final score formula</h2>
          <div className="formula-box">Final = Correctness × (1 − 0.35 × Risk / 100)</div>
          <p>Correctness remains dominant. Behaviour risk can reduce the result by at most 35%, and every decision remains reviewable.</p>
        </> : <>
          <SherlockMark /><p className="eyebrow">Investigation workflow</p><h2>How Sherlock AI works</h2>
          <div className="pipeline">{["Code is authored", "Aggregate events become digital clues", "Behaviour features are extracted", "Python tests verify correctness", "Random Forest estimates behaviour risk", "A transparent final score is calculated", "The instructor receives a case report"].map((step, index) => <div key={step}><span>{index + 1}</span><p>{step}</p>{index < 6 && <i>↓</i>}</div>)}</div>
          <div className="model-info"><strong>Random Forest Classifier</strong><span>18 model features · 3 output classes</span><p>Trained on reproducible synthetic coding sessions for decision support—not automatic punishment.</p></div>
        </>}
      </div></div>}
      {toast && <div className="toast"><span>✓</span>{toast}</div>}
    </div>
  );
}

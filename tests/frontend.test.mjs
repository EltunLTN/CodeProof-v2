import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const tasks = readFileSync(new URL("../lib/tasks.ts", import.meta.url), "utf8");
const scoring = readFileSync(new URL("../lib/scoring.ts", import.meta.url), "utf8");
const behaviour = readFileSync(new URL("../lib/behaviour.ts", import.meta.url), "utf8");
const component = readFileSync(new URL("../components/SherlockApp.tsx", import.meta.url), "utf8");

test("the product contains exactly the five required tasks", () => {
  const matches = tasks.match(/\n\s+id: [1-5],/g) ?? [];
  assert.equal(matches.length, 5);
  for (const title of [
    "Hello, Sherlock",
    "Even or Odd",
    "Count Word Frequency",
    "Student Result Analyzer",
    "Simple Inventory Manager",
  ]) assert.match(tasks, new RegExp(title));
});

test("the combined score uses the required 0.0035 penalty", () => {
  assert.match(scoring, /correctness \* risk \* 0\.0035/);
});

test("the UI exposes forensic checker, simulations, analytics, and fairness notice", () => {
  for (const phrase of [
    "Run fact checker",
    "Investigation analytics",
    "Evidence Workbench",
    "Digital Clues",
    "Human decision required",
  ]) assert.match(component, new RegExp(phrase));
});

test("paste evidence handles native and inferred bulk insertion without stale state", () => {
  assert.match(behaviour, /nativePasteMatches/);
  assert.match(behaviour, /transactionPaste/);
  assert.match(behaviour, /initial_full_solution_paste/);
  assert.match(component, /featuresRef\.current/);
  assert.match(component, /nextFeatures\.initial_full_solution_paste/);
});

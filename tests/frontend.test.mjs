import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const tasks = readFileSync(new URL("../lib/tasks.ts", import.meta.url), "utf8");
const scoring = readFileSync(new URL("../lib/scoring.ts", import.meta.url), "utf8");
const component = readFileSync(new URL("../components/CodeProofApp.tsx", import.meta.url), "utf8");

test("the product contains exactly the five required tasks", () => {
  const matches = tasks.match(/\n\s+id: [1-5],/g) ?? [];
  assert.equal(matches.length, 5);
  for (const title of [
    "Hello, CodeProof",
    "Even or Odd",
    "Count Word Frequency",
    "Student Result Analyzer",
    "Simple Inventory Manager",
  ]) assert.match(tasks, new RegExp(title));
});

test("the combined score uses the required 0.0035 penalty", () => {
  assert.match(scoring, /correctness \* risk \* 0\.0035/);
});

test("the UI exposes checker, simulations, analytics, and fairness notice", () => {
  for (const phrase of [
    "Run checker",
    "Normal session",
    "Assisted session",
    "Suspicious session",
    "Assessment analytics",
    "decision-support signals only",
  ]) assert.match(component, new RegExp(phrase));
});

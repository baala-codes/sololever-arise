import assert from "node:assert/strict";
import { test } from "node:test";

import {
  checkPrereqs,
  findingKey,
  loadConfig,
  makeRunId,
  mergeReviews,
  missingSections,
  slugify,
  verifyChecks,
} from "../orchestrator.mjs";

const review = (dimension, findings, ok = true) => ({ dimension, ok, findings });
const finding = (over = {}) => ({
  title: "timer drift",
  severity: "HIGH",
  file: "lib/timer.ts",
  line: 10,
  evidence: "const elapsed = ticks * 1000;",
  proof: "A closed tab stops ticks, so remaining time is overstated.",
  ...over,
});

test("dedupes the same offending snippet across dimensions and keeps the strictest severity", () => {
  const result = mergeReviews([
    review("quality", [finding({ severity: "MEDIUM" })]),
    review("security", [finding({ severity: "HIGH" })]),
  ]);
  assert.equal(result.stats.raw, 2);
  assert.equal(result.stats.unique, 1);
  assert.equal(result.blocking.length, 1);
  assert.equal(result.blocking[0].severity, "HIGH");
  assert.deepEqual(result.blocking[0].dimensions.sort(), ["quality", "security"]);
});

test("rejects malformed findings instead of silently reviewing them", () => {
  assert.throws(() => mergeReviews([review("quality", [finding({ severity: "SEVERE" })])]), /invalid severity/);
  assert.throws(() => mergeReviews([review("quality", [finding({ file: "" })])]), /missing `file`/);
  assert.throws(() => mergeReviews([review("quality", [finding({ proof: undefined })])], [{ file: "x" }]), /isReal/);
});

test("demotes HIGH/CRITICAL findings that carry no proof", () => {
  const result = mergeReviews([
    review("quality", [finding({ severity: "CRITICAL", proof: undefined })]),
  ]);
  assert.equal(result.blocking.length, 0);
  assert.equal(result.advisory.length, 1);
  assert.equal(result.advisory[0].severity, "MEDIUM");
  assert.match(result.advisory[0].note, /demoted from CRITICAL: no proof/);
  assert.equal(result.verdict, "APPROVE");
});

test("a clean diff approves, including zero findings", () => {
  const result = mergeReviews([review("quality", []), review("security", [])]);
  assert.equal(result.verdict, "APPROVE");
  assert.equal(result.incomplete, false);
  assert.deepEqual(result.blocking, []);
});

test("an unverified blocker keeps the gate closed", () => {
  const result = mergeReviews([review("quality", [finding()])]);
  assert.equal(result.stats.unverified, 1);
  assert.equal(result.verdict, "CHANGES_REQUESTED");
  assert.match(result.blocking[0].note, /could not be verified/);
});

test("only a confident refutation clears a blocker", () => {
  const verdict = (confidence) => [
    {
      file: "lib/timer.ts",
      evidence: "const elapsed = ticks * 1000;",
      isReal: false,
      confidence,
      reasoning: "interval is only a UI hint; state is timestamp-derived",
    },
  ];

  const confident = mergeReviews([review("quality", [finding()])], verdict(0.9));
  assert.equal(confident.stats.refuted, 1);
  assert.equal(confident.verdict, "APPROVE");

  const unsure = mergeReviews([review("quality", [finding()])], verdict(0.4));
  assert.equal(unsure.stats.uncertain, 1);
  assert.equal(unsure.verdict, "CHANGES_REQUESTED");
  assert.match(unsure.blocking[0].note, /could not confidently refute/);
});

test("a confirmed blocker stays blocking even with a refutation attempt", () => {
  const result = mergeReviews(
    [review("quality", [finding()])],
    [{ file: "lib/timer.ts", evidence: "const elapsed = ticks * 1000;", isReal: true, confidence: 1, reasoning: "real" }]
  );
  assert.equal(result.stats.confirmed, 1);
  assert.equal(result.verdict, "CHANGES_REQUESTED");
});

test("a failed review dimension fails the gate closed", () => {
  const result = mergeReviews([
    review("quality", [], true),
    { dimension: "security", ok: false, error: "review agent failed", findings: [] },
  ]);
  assert.equal(result.incomplete, true);
  assert.equal(result.verdict, "CHANGES_REQUESTED");
  assert.deepEqual(result.failedDimensions, [{ dimension: "security", error: "review agent failed" }]);
});

test("required sections are enforced on artifacts", () => {
  const plan = "## Requirements\n- a\n\n## Steps\n1. b\n";
  assert.deepEqual(missingSections(plan, ["Requirements", "Steps"]), []);
  assert.deepEqual(missingSections(plan, ["Test strategy", "Success criteria"]), [
    "Test strategy",
    "Success criteria",
  ]);
});

test("later phases stay gated until earlier artifacts exist", () => {
  const config = loadConfig();
  const run = { id: "unit-test-nonexistent-run", review: null, verify: null };
  const blockers = checkPrereqs(run, "review", config);
  assert.equal(blockers.length, 3);
  assert.match(blockers[0], /^plan: plan\.md missing/);
  assert.equal(checkPrereqs(run, "plan", config).length, 0);
});

test("an empty review set cannot approve", () => {
  assert.throws(() => mergeReviews([]), /at least one review dimension/);
});

test("verify refuses a missing or empty check list", () => {
  assert.throws(() => verifyChecks({ phases: { verify: { checks: [] } }, checks: {} }), /no checks configured/);
  assert.throws(() => verifyChecks({ phases: { verify: { checks: ["typecheck"] } }, checks: {} }), /unknown check: typecheck/);
  assert.deepEqual(verifyChecks({ phases: { verify: { checks: ["typecheck"] } }, checks: { typecheck: { cmd: "npm run typecheck" } } }), ["typecheck"]);
});

test("the verify gate runs the harness suite", () => {
  const config = loadConfig();
  assert.ok(config.checks["harness-tests"], "harness-tests check is not configured");
  assert.ok(
    config.phases.verify.checks.includes("harness-tests"),
    "verify does not run harness-tests"
  );
  assert.match(config.checks["harness-tests"].cmd, /node --test ecc\/test\//);
});

test("run ids are sortable and readable", () => {
  const id = makeRunId("Add export/import to Settings!", new Date("2026-12-04T10:11:12.000Z"));
  assert.match(id, /^20261204T101112-add-export-import/);
  assert.equal(slugify("  Héllo __ World  "), "h-llo-world");
  assert.equal(findingKey(finding()), findingKey(finding({ line: 999 })));
  assert.notEqual(findingKey(finding()), findingKey(finding({ evidence: "other();" })));
});

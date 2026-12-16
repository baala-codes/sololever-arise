# ECC harness for sololever

The idea worth copying from ECC is not its 72 agents or 328 skills. It is a **gated multi-agent loop
with fail-closed verification**:

```text
plan -> test -> implement -> review -> verify -> remember -> improve
```

The agents supply judgement; the gates supply discipline. No phase opens until the previous one left
evidence, a review only clears when a blocker is either absent, proven, or confidently refuted, and a
check that could not run counts as failed.

## Layout

| Path | Role |
|---|---|
| `agents/*.md` | ten specialists: planner, architect, tdd-guide, implementer, code-reviewer, security-reviewer, verifier, build-error-resolver, chronicler, harness-optimizer |
| `pipeline.json` | the loop, per-phase artifacts, required sections, and the checks the verify gate runs |
| `orchestrator.mjs` | deterministic state machine + gate enforcement; no dependencies |
| `runs/<id>/` | per-run artifacts and prompts (**gitignored** — runtime state) |
| `memory/` | durable lessons from completed runs (**tracked**) |
| `test/` | `node --test` coverage of the gate logic |

## Two ways to drive it

**From an agent session (how Freebuff uses it):** open `ecc/agents/<phase>.md`, write the phase
artifact, and record it. `AGENTS.md` carries the routing table and the gates.

**From a terminal:**

```bash
node ecc/orchestrator.mjs start "add settings export/import"
node ecc/orchestrator.mjs dispatch <run> plan     # ECC_AGENT_CMD receives the prompt on stdin
node ecc/orchestrator.mjs record <run> plan --file plan.md
node ecc/orchestrator.mjs review <run> \
  --findings review/quality.json --findings review/security.json --verdicts verdicts.json
node ecc/orchestrator.mjs verify <run>
node ecc/orchestrator.mjs remember <run>
node ecc/orchestrator.mjs improve <run> --file improve.md
node ecc/orchestrator.mjs status <run>
```

`ECC_AGENT_CMD` is any command that reads a prompt on stdin and writes the answer to stdout, e.g.
`ECC_AGENT_CMD="claude -p"` or `ECC_AGENT_CMD="codex exec -"`. Nothing is dispatched unless you set it.

## Review findings contract

Reviewers emit:

```json
{ "dimension": "quality", "verdict": "APPROVE", "findings": [
  { "title": "...", "severity": "HIGH", "file": "lib/x.ts", "line": 1,
    "evidence": "<the offending snippet>", "proof": "<why it is real>", "fix": "<remediation>" } ] }
```

Findings are deduped on `file` + normalized `evidence` (titles and line numbers drift between
reviewers; the offending code does not). HIGH/CRITICAL without `proof` is demoted to MEDIUM. A verifier
file supplies `{ file, evidence, isReal, confidence, reasoning }`; only `isReal: false` at confidence
>= 0.8 clears a blocker.

## Why memory is tracked

`memory/` is the part that compounds. A run that verifies clean and records one durable gotcha means
the next session starts where the last one stopped instead of relearning it. `runs/` is disposable.

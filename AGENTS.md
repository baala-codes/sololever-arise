<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:ecc-workflow (managed by ecc/orchestrator.mjs) -->

## Default build flow — ECC gated loop

Every non-trivial change in this repo runs the ECC loop, in order. Each phase must leave an artifact
before the next one opens; the review and verify gates fail closed.

```text
plan -> test -> implement -> review -> verify -> remember -> improve
```

Run it with the deterministic orchestrator (state lives in `ecc/runs/<id>/`):

```bash
node ecc/orchestrator.mjs start "<task>"
node ecc/orchestrator.mjs next <run>        # the single next command to run
node ecc/orchestrator.mjs status <run>      # per-phase gate state
```

`dispatch` sends the phase prompt to any agent CLI named by `ECC_AGENT_CMD` (prompt on stdin);
without it, the prompt file is written for the current agent to read. Record what the phase produced
with `record`, then continue. Small, reversible edits may skip the runner — but the reasoning below
still applies.

### Agent routing

| Phase | Agent (`ecc/agents/`) | Use when |
|---|---|---|
| plan | `planner` | any feature, refactor, or bug with more than one step |
| plan | `architect` | schema change, new data flow, server/client boundary move |
| test | `tdd-guide` | always; defines the red check before implementation |
| implement | `implementer` | the planned slice |
| implement | `build-error-resolver` | a failing typecheck, lint, build, or migration |
| review | `code-reviewer` | after every change, in fresh context |
| review | `security-reviewer` | auth gate, server actions, Prisma raw SQL, push/secrets |
| verify | `verifier` | always; reruns checks and adjudicates findings |
| remember | `chronicler` | after verify passes |
| improve | `harness-optimizer` | after remember; one harness change max |

### Gates

- **plan** — `plan.md` with `Requirements`, `Steps`, `Test strategy`, `Success criteria`.
- **test** — `tdd.md` with `Red` (an observed failing check), `Green`, `Refactor`. This repo has no
  test runner; use `npm run typecheck`, `npm run lint`, or a focused `node --test ecc/test/*.mjs`
  case for pure logic. Never add a framework just to have tests.
- **implement** — `implementation.md` with `Changed files` and `Verification` (real command output).
- **review** — findings JSON per dimension. A HIGH/CRITICAL finding without proof is demoted; a
  blocker is cleared only by a verifier refutation at confidence >= 0.8. Uncertainty stays blocking.
  A dimension that failed to run is a failed gate, not a skip.
- **verify** — every check in `ecc/pipeline.json` (`typecheck`, `lint`, `harness-tests`) must exit 0
  and the review must be `APPROVE`. An empty check list or a check that could not run is a failure.
- **remember** — an entry in `ecc/memory/`; decisions and gotchas only, no diff recap.
- **improve** — at most one change to the harness, or `Change: none` with a reason.

### Non-negotiables the agents must protect

- XP is an append-only ledger (`XpLedger`, unique on `reason`+`sourceId`). Never a mutable counter.
- Timers derive from absolute timestamps; elapsed time must survive a closed tab.
- Blocks materialize per day; editing today never rewrites history.
- Days are `DATE` in `APP_TZ`. Single user, no accounts: the `proxy.ts` password gate is the only auth.
- No `@ts-ignore`, `eslint-disable`, or `as any` to make a gate pass. Fix the cause.
- A gate that cannot run fails closed. Report it; never call it a pass.

<!-- END:ecc-workflow -->

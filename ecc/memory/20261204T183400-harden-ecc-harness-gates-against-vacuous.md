# Memory: Harden ECC harness gates against vacuous approval

- **Run:** 20261204T183400-harden-ecc-harness-gates-against-vacuous - 2026-12-04 - PASS
- **Decision:** "Nothing ran" is a gate failure, not a pass. `mergeReviews([])` and an empty
  `phases.verify.checks` both throw now; keep that rule for every future gate.
- **Gotcha:** importing a missing named export fails the whole `node --test` file, so a TDD red step
  can present as a module SyntaxError rather than an assertion failure. That is still a valid red.
- **Evidence:** `node --test ecc/test/` -> 14 pass; `npm run typecheck` and `npm run lint` -> exit 0.
- **Do not retry:** adding a test framework to sololever to "make TDD real". Use `node --test` on pure
  `lib/` logic plus typecheck/lint; the repo deliberately has no runner.
- **Open:** phase-name validation and check `cmd` validation are advisory MEDIUM findings, not fixed.

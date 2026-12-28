# 07 Green test suite and CI

**Status:** Partial · **Priority:** P0 · **Requirements:** NFR-MAIN-02, NFR-MAIN-03

## Goal

Make a red test mean something is broken, and check every push.

## Today (measured 2026-12-29)

All 56 spec files pass (378 tests) and `tsc --noEmit` has no errors. `.github/workflows/` is empty.

The 14 files that used to fail: four were repaired (`authentication.guard`, `roles.guard`, `token.service`,
`refresh-token.service`), and ten Nest CLI placeholders became real tests. Ten deliberate breakages of the code were
all caught by them.

## Scope

- [x] Repair the guard and token specs: they protect authentication
- [x] Delete the placeholders, or replace them with real tests
- [x] Fix the type errors in the 4 spec files
- [ ] Update `test/app.e2e-spec.ts`, which still expects "Hello World!"
- [ ] GitHub Actions: lint, `tsc --noEmit`, unit tests; later e2e with MongoDB and Redis

## Rules

- Never skip or weaken a test to get green.
- If a repaired test shows a real bug, report it separately.

## Open questions

- Is 70% coverage (90% for scoring) still the target?

## Done when

- `bun run test` and `tsc` finish with no errors, and CI passes on a pull request.

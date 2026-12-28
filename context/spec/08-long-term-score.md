# 08 Long-term driver score

**Status:** Partial · **Priority:** P2 · **Requirements:** FR-SCR-06, SRS §8.4

## Goal

One driver score in which longer and more recent trips count more.

## Today

`longTermScore()` in `trips/helpers/trip-scoring.ts` implements the formula but nothing uses it. The
progress endpoints and the PDF use a plain `$avg` (`trips.repository.ts`).

## Scope

- [ ] Use it for the long-term average in progress, the PDF and staff views
- [ ] Decide which score the fleet figures use, and apply it everywhere
- [ ] Unit tests: recent against old trips, a missing duration, no trips

## Rules

- `null` when no trip is scored, never 0. The PDF currently prints 0 in that case: fix it here.
- The same driver shows the same number on every page.

## Open questions

- Scores decay with time, so a number changes without a new trip. Is that acceptable for insurers?

## Done when

- Tests cover the formula, and the API and PDF agree for a seeded driver.

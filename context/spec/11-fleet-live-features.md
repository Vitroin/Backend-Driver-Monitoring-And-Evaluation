# 11 Fleet features that need real trips

**Status:** Not started · **Priority:** P3 · **Depends on:** 01, 02, 03 · **Requirements:** FR-TRP-03, FR-ALT-11, FR-WEB-10, FR-WEB-18

## Goal

Let a fleet act on what is happening now, not only on finished trips.

## Scope

- [ ] Driving-hour limits per driver, with a warning when exceeded
- [ ] End a trip when the vehicle has been parked for a set time (SRS default: 5 minutes, TBC)
- [ ] Unplanned drives: recorded without a plan, then claimed by a driver
- [ ] Live alerts for high-risk events during a trip

## Rules

- An unclaimed drive counts toward nobody's score.
- Alerts follow the driver scope.

## Open questions

- The Frontend's mock already has declarations, exceptions and fleet policies. Is its contract the target?
- The Frontend removed its live trip page at the client's request. Are live alerts still wanted?
- What are the hour limits, and are they set per company?

## Done when

- To be defined once the open questions are answered; this spec is not ready to build.

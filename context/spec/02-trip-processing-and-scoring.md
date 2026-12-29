# 02 Trip processing and scoring

**Status:** Partial · **Priority:** P0 · **Requirements:** FR-SCR-01..04, FR-SCR-07..09, FR-DAC-05, FR-DAC-09, FR-TRP-04, FR-TRP-10, NFR-PERF-06, SRS §8

## Goal

Turn an uploaded trip into incidents, measurements and a score, and finish it as `completed` or `failed`.

**Rides recorded by a phone are processed and scored** ([spec 14](14-independent-drivers.md)). What follows is about trips
from the car's unit, which are still only measured.

## Today

- [01](01-trip-ingestion.md) stores the readings in `telemetrybatches` (10 per second, with driver-state detections)
  and leaves the trip in `processing`. That is the input here.
- Event review already re-scores a trip (100 − Σ points of counted incidents).
- `riskForScore()` is in `trips/helpers/trip-scoring.ts`; the penalty formula is in `trips/scoring/penalties.ts`.
- `TRIP_COMPLETED_EVENT` is declared in `trips/helpers/trip-events.ts` but never emitted.
- `trip-processing.service.ts` calls FastAPI's `POST /analysis/trip` for phone rides only.

- The BullMQ queue `trip-processing` (`modules/trips/processing/`) measures each uploaded trip. `telemetry:complete`
  queues it; trips left without a job are queued when the API starts. 10 tries, further apart each time.
- A car trip then **stays in `processing`** without a score.

How the measurements work (`trip-measurements.ts`): distance is speed × time. Across a gap longer than 2 s it is the
straight line between the GPS positions. The average speed includes stops. What was never measured stays `null`.

## Scope

- [x] A BullMQ queue and worker for processing
- [x] Save `durationSeconds`, `distanceKm`, average and top speed
- [ ] Send car trips to FastAPI (phone rides: done)
- [ ] Merge driving-action incidents with the Pi's driver-state events
- [x] Penalty per incident: `P = R × F × D × S × C` (SRS §8.2)
- [x] Save incidents, `eventsCount` and `score` (phone rides)
- [ ] Set `completed`, or `failed` with a reason, and emit `TRIP_COMPLETED_EVENT` after commit

## Rules

- FastAPI **detects**; this API **scores**, so a review and the first scoring share one rule.
- Processing is a background job: the current 5 s HTTP timeout is too short for a whole trip.
- Everything is saved in one transaction. A retry never creates incidents twice.
- A trip that failed keeps `null` measurements and score, not 0.
- An incident not confirmed by two independent measurements is stored but not penalized (FR-DAC-05).
- The SRS §8.6 example must give exactly **80.6, medium**. The Frontend's
  `core/domain/scoring.service.ts` already implements the formula: the two must agree.

The contract is FastAPI's spec 02. It has no fields yet for the car's extra sensors.

## Open questions

- What should happen to a trip whose job failed 10 times? It stays in `processing` and is tried again at the next start.
- Are the SRS weights final? They are marked TBC.
- Normalize scores by trip length (SRS OI-09)?
- One FastAPI call per trip, or chunks for long trips?

## Done when

- A seeded upload becomes `completed` with the expected score, and the §8.6 case is a unit test.
- With FastAPI stopped, the trip is retried, then ends as `failed` with a reason.
- A 30-minute trip is processed within 5 minutes.

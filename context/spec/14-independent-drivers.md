# 14 Independent drivers and phone rides

**Status:** Done, needs real drives · **Priority:** P0 (MVP) · **Requirements:** FR-AUT-06, FR-TRP-03, FR-SCR-01..04, SRS §8

## Goal

Someone without a school, fleet or insurer signs up, records a ride with the phone's own GPS and motion sensors, and gets
a score with the incidents behind it.

## How it works

| Part | Where |
|---|---|
| Role `independent_driver`, no organization, no permissions | `common/enums/`, `modules/access/permissions/` |
| Sign-up: `POST /auth/register` | `modules/auth/` |
| Rides: start, stop, list, one ride | `modules/rides/` |
| Readings: the same `/telemetry` socket as car trips | `modules/trips/ingestion/` |
| Detection | FastAPI, its specs 02 and 03 |
| Score | `modules/trips/scoring/penalties.ts`, `modules/trips/processing/` |

1. `POST /rides { speedLimitKmh }` makes a trip with `source: 'phone'` and no organization, already recording.
2. The phone sends batches, stops the ride, then sends `telemetry:complete`.
3. The `trip-processing` queue measures the ride, asks FastAPI for incidents, computes the penalties, and saves the
   incidents, score and `completed` in one transaction.

Penalty per incident (SRS §8.2): `P = R × F × D × S × C`; score = 100 − ΣP, never below 0.

## Rules

- Only this role uses `/rides`, and only for its own rides (404 otherwise). Nobody can be invited as an independent driver.
- One ride at a time.
- FastAPI detects; this API scores. The SRS §8.6 example gives exactly 80.6, medium (unit test).
- An unverified incident is saved with 0 points (FR-DAC-05).
- What wasn't measured is listed in `notEvaluated`. If braking or acceleration wasn't measured, the score is `null`,
  never 100.
- A retry never saves incidents twice.

## Where it departs from the SRS

- Speeding is penalized on GPS alone: a phone has no second source.
- Following distance and the driver's state (drowsiness, phone use…) are not measured.
- The email address is not confirmed (user's decision, 2026-12-29).

## Open questions

- **Thresholds need calibration with real drives** (FastAPI spec 03).
- The speed limit is one number the driver picks for the whole ride.
- What happens after the last retry when FastAPI stays down? The ride stays in `processing` and is tried again when the
  API starts.
- Password reset works by username. An independent driver has no owner to ask for a forgotten username.

## Checks

2026-12-29, simulated rides, real NestJS, FastAPI, Redis and MongoDB:

- 19 checks over HTTP and the socket: sign-up, scores (93, 100, `null`), privacy between users and organizations, one ride
  at a time, FastAPI stopped and started again.
- In real Chrome through nginx with HTTPS: an Android-like, an iPhone-like and a gyroscope-less phone, sign-up to result.

**Not checked: a real phone in a real car.**

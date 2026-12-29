# Progress tracker

The resume point. Read this first, update it last
([rules §7](ai-workflow-rules.md#7-end-every-session)).

**Last updated: 2026-12-29.** Base commit `5949f87` on `master`. Uncommitted: this folder, trip ingestion
(2026-12-29), and earlier changes to `README.md`.

## Unit status

**Done** (built), **Partial**, **Not started**, **Blocked**. The full feature list is in
[`spec/README.md`](spec/README.md).

| Unit | Status | Next |
|---|---|---|
| Platform, auth, organizations, supervision | Done | Hardening: [06](spec/06-security-hardening.md) |
| Vehicles, trip planning, evaluations, event review | Done | |
| Fleet figures, defects | Done | |
| Insurance clients, claims | Done | Extras: [10](spec/10-insurance-extras.md) |
| Driver dashboards, trip map, PDF report | Done | Real data needs 01 and 02 |
| [01 Trip ingestion](spec/01-trip-ingestion.md) | Partial | Built and tested on a running server; needs the car, and rules for abandoned trips |
| [02 Trip processing and scoring](spec/02-trip-processing-and-scoring.md) | Partial | Phone rides get incidents and a score; car trips are only measured |
| [14 Independent drivers](spec/14-independent-drivers.md) | Done, needs real drives | Calibrate the thresholds with real rides |
| [03 Notifications](spec/03-notifications.md) | Partial | Storage and gateway exist; nothing emits |
| [04 Event video clips](spec/04-event-video-clips.md) | Not started | |
| [05 AI coaching](spec/05-ai-coaching.md) | Partial | Proxy exists; FastAPI returns placeholders |
| [06 Security hardening](spec/06-security-hardening.md) | Partial | |
| [07 Test suite and CI](spec/07-test-suite-and-ci.md) | Partial | All tests pass; CI and the e2e test are left |
| [12 Frontend contract alignment](spec/12-frontend-contract-alignment.md) | Not started | The web app still runs on its mock |

## Verified baseline

Measured 2026-12-29. A new failure against this is yours to fix.

| Check | Result |
|---|---|
| `npx vitest run` | **63 files, 433 tests, all passed** |
| `npx tsc --noEmit --incremental false` | No errors |
| `npx oxlint src/ test/` | Has pre-existing warnings (unused imports, empty files); compare before and after your change |
| `npx nest build` | Succeeds |
| `bun run test:e2e` | Not run |

## Known bugs

- **`GET /fast-api/health-check` can never succeed.** `FastApiService` sends `GET`, but FastAPI declares
  `/health/health-check` as `POST` and answers 405 (confirmed 2026-12-28 on the FastAPI side). The service
  then throws, which Nest returns as a 500. Fix one side: see [spec 05](spec/05-ai-coaching.md).

## Decisions on record

Taken from the README and code; the reasons are there.

- Login is by username, because one person can hold accounts in several organizations.
- The super admin bypass in `RolesGuard` is deliberate for testing and must go before release.
- Vehicles are retired, never deleted.
- Car data reaches the API through the driver's phone: Bluetooth, then Socket.IO with the driver's login (user's
  decision, 2026-12-29). It replaces the plan of an upload by the Pi with a token per trip.
- The AI service is a separate FastAPI app called over HTTP with a shared token.

## Session notes

### 2026-12-29 (continued): independent drivers

**Done:** [spec 14](spec/14-independent-drivers.md): self-registration, `/rides`, incidents through FastAPI, the SRS §8 penalties.

**Decisions (user):** the driver picks the speed limit before each ride; accounts work without confirming the email; car
trips stay unscored for now; no recording in the background.

**Not verified:** a real phone in a real car.

**Next step:** real rides, then calibrate the thresholds.

### 2026-12-29

**Done:** [spec 01](spec/01-trip-ingestion.md): start and stop routes, the `/telemetry` namespace, `telemetrybatches`.
The code that reads a socket's token moved from the notifications gateway to
`common/helpers/handshake-token.helper.ts`, now shared by both gateways.

**Fixed:** socket messages with a `null` payload failed with "Internal server error", and all socket clients shared one rate
limit. The library's `ThrottlerGuard` only knows HTTP; `core/throttler/app-throttler.guard.ts` now handles both.

**Queue:** `trip-processing` (BullMQ) measures uploaded trips. Checked on a running server, also starting without Redis.

**Tests:** the 14 failing spec files are fixed ([spec 07](spec/07-test-suite-and-ci.md)).

**Evidence:** see the spec's Checks and the baseline above; the rate limit was checked on a running server before and after
the fix. The temporary databases were removed.

**Next step:** [spec 02](spec/02-trip-processing-and-scoring.md), so uploaded trips get a score. Until then, an insurance
client's trip also stays unfinished after Stop.

### 2026-12-28

**Done:** created `context/` (six files) and `context/spec/`. Sources: `README.md`, the code, the
Frontend's SRS and its `context/`. No application code was changed.

**Evidence:** the baseline above was run; the health-check mismatch was reproduced on FastAPI.

**Not verified:** most "Done" statuses rely on the README's status section, not on re-testing each feature.

**Next step:** the team confirms the priorities in [`spec/README.md`](spec/README.md) and answers the open
questions in [spec 01](spec/01-trip-ingestion.md). Quick wins meanwhile: the health-check bug and spec 07.

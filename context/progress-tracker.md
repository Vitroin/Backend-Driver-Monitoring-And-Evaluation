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
| Fleet figures, exceptions, company policies | Done | |
| Insurance applicants, assessments, policies, claims | Done | Extras: [10](spec/10-insurance-extras.md) |
| Driver dashboards, trip map, PDF report | Done | Real data needs 01 and 02 |
| [01 Trip ingestion](spec/01-trip-ingestion.md) | Partial | Built and tested on a running server; needs the car, and rules for abandoned trips |
| [02 Trip processing and scoring](spec/02-trip-processing-and-scoring.md) | Partial | Trips recorded by phone are scored; trips from a unit in the car are only measured |
| [14 Independent drivers](spec/14-independent-drivers.md) | Done, needs real drives | Calibrate the thresholds with real rides |
| [03 Notifications](spec/03-notifications.md) | Partial | Storage and gateway exist; nothing emits |
| [04 Event video clips](spec/04-event-video-clips.md) | Not started | |
| [05 AI coaching](spec/05-ai-coaching.md) | Partial | Proxy exists; FastAPI returns placeholders |
| [06 Security hardening](spec/06-security-hardening.md) | Partial | |
| [07 Test suite and CI](spec/07-test-suite-and-ci.md) | Partial | All tests pass; CI is left |
| [12 Frontend contract alignment](spec/12-frontend-contract-alignment.md) | Done | |

## Verified baseline

Measured 2026-12-29. A new failure against this is yours to fix.

| Check | Result |
|---|---|
| `npx vitest run` | **58 files, 403 tests, all passed** |
| `npx tsc --noEmit --incremental false` | No errors |
| `npx oxlint src/ test/` | Has pre-existing warnings (unused imports, empty files); compare before and after your change |
| `npx nest build` | Succeeds |
| `bun run test:e2e` | 2 tests, all passed (needs MongoDB and Redis) |

## Known bugs

None open. The missing features are in the [specs](spec/README.md).

## Decisions on record

Taken from the README and code; the reasons are there.

- Login is by username, because one person can hold accounts in several organizations.
- The super admin bypass in `RolesGuard` is deliberate for testing and must go before release.
- Vehicles are retired, never deleted.
- Car data reaches the API through the driver's phone: Bluetooth, then Socket.IO with the driver's login (user's
  decision, 2026-12-29). It replaces the plan of an upload by the Pi with a token per trip.
- The AI service is a separate FastAPI app called over HTTP with a shared token.

## Session notes

### 2026-12-29 (continued): second full test

**Added:** unit tests for the insurer's decisions, policies and claims, which lost theirs when the module was replaced.
`npx vitest run`: 60 files, 428 tests, all passed. No application code was changed.

**Checked in the browser:** the school, fleet and insurance journeys, and access from other organizations to the new routes.

### 2026-12-29 (continued): everything the web app's pages need

**Done:** planning, declaring and recording trips by phone; one trip with its report and PDF; removing employees; fleet
vehicles, policies, exceptions, comparison and insights; the insurer's applicants, assessments, policies and claims;
notifications; data export.

**Replaced:** the old `/insurance/clients`, `/me/insurance/offer`, `/defects` and `/fleet/vehicles` routes and the upload of
claim photos. No page used them. Old `insuranceclients` and `claims` documents are ignored.

**Decisions:** no unit exists for the car, so the driver's phone records every trip. Broken fleet rules raise flags for the
managers instead of refusing the trip, as in the web app's contract.

**Checked** on a throwaway database: every route as all 9 roles and without a login (4,350 requests, no 5xx); another
organization's ids refused; the school, fleet and insurance flows; and every page in Chrome. Found there and fixed: the PDF
ignored the language on screen and lost the spaces after numbers in Arabic; a vehicle looked unused when another manager's
driver drove it.

**Not verified:** a real phone in a real car.

### 2026-12-29 (continued): full backend test

On a throwaway database, with FastAPI running and email blocked.

- Every route as every role, with missing, wrong and unknown input: 3,744 requests, no 5xx.
- Another organization's ids on every route that takes one: 882 requests, none let through.
- Sign-up, sessions, password guessing, a ride over the socket (out of order, repeated and missing batches), event review
  and re-scoring, the insurance application and claims, the PDF report.
- **Fixed:** a ride stayed `processing` forever when FastAPI was down for longer than the 10 tries (about 40 minutes), even
  after a restart. Such rides are now queued again every 10 minutes.
- 30,000 trips and 200 trainees: `GET /drivers` takes 0.5 s and `GET /trips` 0.1 s. 50 requests at once took 3.2 s.

**Not tested:** trips recorded by the unit in the car, evidence uploads to Cloudinary, two API servers at once.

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

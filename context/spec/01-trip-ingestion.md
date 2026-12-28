# 01 Trip ingestion

**Status:** Partial · **Priority:** P0 · **Requirements:** FR-COM-07, FR-COM-08, FR-TRP-03, FR-TRP-10, NFR-SEC-06, NFR-SEC-07, NFR-REL-01

## Goal

Get a real trip from the car into the API, without losing data when the connection drops.

## Design (changed 2026-12-29)

```
car unit ──Bluetooth──▶ driver's phone (web app) ──Socket.IO──▶ this API
```

The driver's phone passes the data on, using the driver's own login. This replaces the earlier plan, in which the Pi
uploaded by itself with a token for one trip. The phone's side and the Bluetooth format are in
`../Frontend/context/spec/` (02 and 03).

## What is built

| Part | File |
|---|---|
| `POST /trips/:tripId/start`, `POST /trips/:tripId/stop` | `modules/trips/recording/trip-recording.controller.ts` |
| Socket.IO namespace `/telemetry` | `modules/trips/ingestion/telemetry.gateway.ts` |
| Storing batches, finding missing ones | `modules/trips/ingestion/telemetry.service.ts` |
| Message formats and limits | `modules/trips/ingestion/dtos/` |
| Collection `telemetrybatches` | `modules/trips/ingestion/telemetry-batch.model.ts` |

- [x] Start a planned trip: `planned → recording`, with the safety rules checked again that day
- [x] Stop: `recording → uploading`
- [x] Receive readings and driver-state detections in numbered batches
- [x] Report missing batches; when none is missing, `uploading → processing`
- [x] Fill the trip map: one GPS point per second in `triproutepoints`
- [ ] Close trips whose phone never came back (they stay `uploading`)
- [ ] Remove raw batches after the retention period (SRS: 1 year)

**Trips now stop at `processing`**, because [02](02-trip-processing-and-scoring.md) isn't built.

## Messages

Connect with `io(origin + '/telemetry', { auth: { token: 'Bearer <accessToken>' } })`. Every message is acknowledged.

| Event | Payload | Acknowledgement |
|---|---|---|
| `telemetry:batch` | `{ tripId, sequence, samples[], detections[] }`: at most 100 samples and 50 detections | `{ ok: true, sequence }` |
| `telemetry:complete` | `{ tripId, batchCount }` | `{ ok: true, complete, missing[] }`: at most 500 missing numbers |

Failure: `{ ok: false, status, message }`

| Status | When |
|---|---|
| 400 | A field is missing, unknown or out of range |
| 401 | The token is missing, invalid or expired. Connect again with a new one |
| 404 | Not one of the driver's trips, or not a driver |
| 409 | The trip isn't recording, or `complete` came before Stop |

## Rules

- The connection must be encrypted (`wss`); see `core/websockets/secure-io.adapter.ts`.
- A batch is identified by `{trip, sequence}` (unique index). Sending it again changes nothing.
- Route points are written before the batch: the stored batch is the receipt.
- A missing reading is `null`. Leaving a field out is refused.
- Detections are driver states only. Driving actions come from processing.
- One recording trip per driver (409).
- The namespace is exempt from the 60-per-minute limit: a phone that was offline sends many batches at once.

## Open questions

- A driver could change data on their own phone. Is that acceptable for insurance trips? Signing the readings in the
  car would prevent it.
- What limits should replace the general one on this namespace (NFR-SEC-06)?
- 10 readings per second arrive. The SRS model expects 100 (FastAPI spec 02): is a second upload of the full-rate file
  needed?
- After how long should an `uploading` trip become `failed`?

## Checks

2026-12-29, on a running server with a temporary database and a real Socket.IO client: 23 checks passed, among them
other drivers' trips, bad and missing tokens, four copies of batches at once, missing and late batches, a backlog of
100 batches, and the route on the trip map. The web app's own client also sent a simulated drive (119 readings, 119
stored). Plus 19 unit tests.
Not checked: many phones at the same time; real car data.

# Architecture

Detail lives in [`../README.md`](../README.md) §2–§5. This file holds what an agent needs before
changing structure, and the invariants.

## Stack

| Concern | Choice | Notes |
|---|---|---|
| Runtime | Node 24; Bun installs packages and runs scripts | `bun.lock` is what Docker uses |
| Framework | NestJS 12 on Fastify 5 | Not Express |
| Language | TypeScript 6, compiled by SWC | **SWC does not type-check**: run `tsc` separately |
| Database | MongoDB 8, Mongoose 9 | Transactions need a replica set |
| Cache, jobs | Redis through `CacheService`; BullMQ | Queues: `mail` and `trip-processing`. For slow work nobody waits for; not for answers to a request |
| Validation | Zod 4 with `StandardSchemaValidationPipe` | Also validates env vars and generates Swagger |
| Auth | HS256 access JWT, rotating opaque refresh token, argon2 | |
| Real time | Socket.IO: default namespace (notifications), `/telemetry` (car data) | Answers requests only; nothing is pushed yet |
| Files | Cloudinary, signed private uploads | |
| PDF | `pdfmake-rtl` | English and Arabic |
| Tests, lint | Vitest 4; oxlint; Prettier | |

**Where we depart from the SRS.** It names bcrypt, class-validator, Jest, ESLint, email login and
`/api/v1`. This API uses argon2, Zod, Vitest, oxlint, **username** login (an email is unique only within
one organization) and has no URL prefix. Do not "fix" these without asking.

## Layers

```
src/
├─ config/          env loading and the Zod env schema
├─ core/            mail queue, uploads, Swagger, throttler, validation pipe
├─ infrastructure/  MongoDB, Redis cache, BullMQ connection
├─ common/          decorators, enums, field schemas, BaseRepository
├─ shared/          TransactionService
├─ database/        seed scripts
└─ modules/         one folder per feature
```

Inside a module: `controller → service → repository (extends BaseRepository) → model`.

## Request flow

```
Fastify → AppThrottlerGuard (60/min per user and route, sockets too) → AuthenticationGuard → RolesGuard (wrong role: 404)
  → PermissionsGuard (missing permission: 403) → Zod validation (400)
  → Controller → Service (driver scope via AccessService: 404 outside it) → Repository → MongoDB
```

## Data model

| Collection | Holds | Remember |
|---|---|---|
| `users` | Every account, role, `permissions[]`, license details | unique `{email, organization}`; `username` unique |
| `organizations` | Type, owner, settings (`passThreshold`, `speedLimitKmh`) | Tenant boundary |
| `supervisions` | Driver ↔ instructor or manager | One instructor per trainee; several managers per fleet driver |
| `vehicles` | Plate, papers, load, status | Retired, never deleted |
| `trips` | Status, measurements, score, decision, motion signals | One `recording` trip per driver |
| `telemetrybatches` | Raw readings from the car or phone, a few seconds per document. Phone readings: `accelX` and `accelY` are level but point in unknown directions | unique `{trip, sequence}` |
| `triproutepoints` | GPS fixes, one per second | unique `{trip, recordedAt}` |
| `incidents` | Type, severity 1–3, points and the penalty factors, review, dispute | Copies `driver` and `organization` from the trip |
| `defects` | Vehicle problems (fleets) | `outcome: null` means open |
| `insuranceclients`, `claims` | Insurance workflow | |
| `consents` | Older score-sharing design | Nothing uses an accepted consent |
| `refreshtokens`, `notifications`, `counters` | | |

Trip lifecycle: `planned → recording → uploading → processing → completed | failed`. The driver's phone takes a
trip as far as `processing`. The queue finishes rides recorded by a phone (`source: 'phone'`,
[spec 14](spec/14-independent-drivers.md)); trips from the car's unit stop there
([spec 02](spec/02-trip-processing-and-scoring.md)).

## Boundary with FastAPI

- `modules/fast-api/` is the only caller. It sends `X-Service-Token` and times out after 5 s, or 120 s for trip analysis
  (`helpers/getFetch.ts`). Paths are in `common/constant/fastApi.ts`.
- FastAPI stores nothing and never sees users. This API decides access, then passes only the data needed.
- `SERVICE_TOKEN` must be identical on both sides and **at least 32 characters**: FastAPI refuses to start
  with less, while this API only checks that it is not empty.

## Invariants

These must stay true after every change. If a task seems to need breaking one, stop and ask.

1. **Routes are protected by default.** Opting out needs an explicit `@Public()`.
2. **Driver data always goes through `AccessService`.** Never filter by a driver id from the request alone.
3. **Out of scope looks like missing.** A trip or driver the viewer may not see returns 404, never 403.
4. **Nobody grants a permission they do not hold**, and nobody edits their own.
5. **Tenants never mix.** Staff queries are limited to the viewer's organization.
6. **Insurers see only trips of clients they registered**, through `/insurance/clients/:clientId/trips`,
   and never video.
7. **`null` means not measured or not processed.** Never store `0` instead: it corrupts averages.
8. **Score = 100 − Σ `pointsDeducted`** of counted incidents, floored at 0. `false_positive` incidents
   never count. Risk: ≥ 85 low, 65–84 medium, < 65 high (`trips/helpers/trip-scoring.ts`).
9. **Multi-document writes run in `transactionService.run()`.** MongoDB may retry the work, so emails and
   other side effects go in `afterCommit()`.
10. **State changes are guarded in the query filter** (as in `DefectsService.close`), not by read-then-write.
11. **Services never inject a Mongoose model**; they use repositories. Known exception to clean up:
    `EvaluationsService`.
12. **Secrets are never stored or logged in plain text**: passwords, OTPs, refresh and one-time tokens.
13. **`review.comment` and claim notes are for staff only.** Known leak: [spec 06](spec/06-security-hardening.md).
14. **Vehicles are retired, not deleted**, and trips keep the vehicle's label from planning time.
15. **An AI failure never breaks a core feature.** The PDF is generated without recommendations when
    FastAPI fails; keep that pattern.
16. **Queue jobs can run twice** (a retry, a crash), so running one again must give the same result.
17. **No unencrypted sockets**, except on `localhost` (`core/websockets/secure-io.adapter.ts`).

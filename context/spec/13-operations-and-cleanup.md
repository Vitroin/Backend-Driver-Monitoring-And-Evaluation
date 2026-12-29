# 13 Operations and cleanup

**Status:** Partial · **Priority:** P2 · **Requirements:** FR-OPS-01, FR-OPS-05, NFR-REL-07, NFR-PERF-07, NFR-PORT-01

## Goal

Make the API safe to deploy and easier to maintain. Take items one at a time, never as one big change.

## Operations

- [ ] Public health check covering MongoDB, Redis and FastAPI
- [x] Create the first super admin in Docker: `node dist/database/scripts/seed-super-admin.js <username> <email> <password> "<name>"`
- [ ] Migrate old data: lowercase `gender`, numeric `severity`, incidents' `organization`; duplicate
      organization names block the unique index
- [ ] `autoIndex: false` in production, with indexes built during deployment
- [ ] Structured logs with a correlation id
- [ ] Tested database backup and restore
- [ ] Put FastAPI in the same Docker setup (it runs outside today)

## Performance

- [ ] Page before joining incidents: these lists take 4–5 s with 20,000 trips (README)
- [ ] Move motion signals out of the trip document into their own collection

## Data for development

- [ ] Seed GPS routes for schools and fleets, and motion signals for every trip

## Cleanup

- [ ] Keep one of `/trips/incidentAnalysis/:tripId` and `/incidents/overview?tripId=`
- [ ] REST-style names for old routes (with [12](12-frontend-contract-alignment.md))
- [ ] `EvaluationsService` uses repositories instead of models
- [ ] Provide `SupervisionRepository` from one module
- [ ] Make Swagger match the real responses
- [ ] Compare supervisor ids without case when registering a driver
- [ ] One Nodemailer transport, configured through `ConfigService`
- [ ] Remove unused schemas, dependencies and dead files (listed in the README's tech debt section)

## Open questions

- Hosted on Railway and Vercel since 2026-12-29 ([`deploy/README.md`](../../deploy/README.md)). Still open: email (SMTP is
  blocked there) and database backups.

## Done when

- Each item has its own evidence. The Docker items are proven on a clean machine (SRS AT-15).

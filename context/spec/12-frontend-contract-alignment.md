# 12 Frontend contract alignment

**Status:** In progress · **Priority:** P1 · **Requirements:** NFR-MAIN-06

## Goal

Let the web app switch off its mock (`useMockApi: true` today) and run on this API.

## Checked in the browser (2026-12-29)

Real web app, NestJS, FastAPI, MongoDB and Redis.

| Who | Result |
|---|---|
| Visitor: sign-up, sign-in, invitation, password reset | Works |
| Independent driver: rides, notifications, settings | Works |
| Administrator: health, organizations, users, scoring, notifications, settings | Works |
| Owners of a school, fleet or insurer | Can activate, sign in, and use settings and notifications |

These pages still fail:

| Pages | Missing or different here |
|---|---|
| Every organization: employees, vehicles, organization settings | Same routes, other response shape |
| Drivers (fleets) | `GET /organizations/me/managers` |
| School dashboard, trips | `GET /events`; `GET /trips` has another shape |
| Fleet overview, drivers, exceptions, insights | `/fleet/exceptions`, `/fleet/insights`; other query parameters on `/fleet/overview`, `/fleet/drivers`, `/trips` |
| Insurance overview, applicants, assessments, claims, policies | `/insurance/applicants`, `/insurance/assessments`; other query parameters on `/insurance/claims` |

The pages of an organization's own drivers and employees were not checked.

New routes answer in the shapes of the web app's contract, without the `{ message, data }` envelope.

## Today

The web app expects the contract in `../Frontend/src/app/core/api/README.md`. Known differences, from the
Frontend's tracker and this README:

| Topic | Frontend expects | This API |
|---|---|---|
| URL prefix | `/api/v1` | none |
| Envelope, pagination, field names | its own shapes | `{ message, data }`; some routes `{ success, data }` |
| Accepting an invitation | returns a session, and the token can be inspected first | returns a message |
| Forgotten password | emailed link | username and emailed OTP |
| Permissions of the logged-in user | needed to show actions | not in `/auth/login` or `/auth/me` |
| Fleet policies, declarations, exceptions | in the mock | not built |
| Browser access | another origin in development | no CORS |

Enum values were aligned on the Frontend side on 2026-11-29.

## Scope

- [ ] Compare every endpoint and record: matches, API changes, or Frontend adapts
- [x] Return permissions and organization from `/auth/login` and `/auth/me`
- [ ] Use one envelope on every route
- [ ] Paginate `getAllUsers` and `getAllOrganizations`
- [x] Enable CORS
- [ ] Switch over one area at a time, starting with auth

## Rules

- Agree on the owner of each difference **before** changing code. The Frontend's adapters make many
  changes cheaper there.
- A breaking change lands in both repos together.

## Open questions

- Add `/api/v1` here, or strip it in the proxy?
- Which insurance flow is final? The Frontend's was mock only on 2026-12-27.

## Done when

- The web app signs in and shows each role's main page against this API with seeded data.

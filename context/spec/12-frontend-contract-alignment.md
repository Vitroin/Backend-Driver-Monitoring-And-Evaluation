# 12 Frontend contract alignment

**Status:** Done for every page of the web app · **Priority:** P1 · **Requirements:** NFR-MAIN-06

## Goal

Let the web app switch off its mock (`useMockApi: true` today) and run on this API.

## Checked in the browser (2026-12-29)

Real web app, NestJS, FastAPI, MongoDB and Redis.

| Who | Result |
|---|---|
| Visitor: sign-up, sign-in, invitation, password reset | Works |
| Independent driver: rides, notifications, settings | Works |
| Administrator: health, organizations, users, scoring, notifications, settings | Works |
| Owner of a driving school: dashboard, trainees, trips, employees, vehicles, driving standards | Works, empty and with data |
| Owners of a fleet or insurer | Can activate, sign in, and use settings and notifications |

All pages of schools, fleets, insurers and their drivers work since the features they need were built (2026-12-29).
Every page was opened in Chrome as each role, on phone and desktop, in English and Arabic.

**No page or no data yet:** undeclared drives (a trip nobody started), an insurer asking another company's driver to
share scores (API only), camera events, steering and following distance (they need a unit in the car).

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

Enum values were aligned on the Frontend side on 2026-11-29.

## Scope

- [ ] Compare every endpoint and record: matches, API changes, or Frontend adapts
- [x] Return permissions and organization from `/auth/login` and `/auth/me`
- [ ] Use one envelope on every route
- [ ] Paginate `getAllUsers` and `getAllOrganizations`
- [x] Enable CORS
- [x] Switch over one area at a time, starting with auth

## Rules

- Agree on the owner of each difference **before** changing code. The Frontend's adapters make many
  changes cheaper there.
- A breaking change lands in both repos together.

## Open questions

- Add `/api/v1` here, or strip it in the proxy?

## Done when

- The web app signs in and shows each role's main page against this API with seeded data.

# 06 Security hardening

**Status:** Partial · **Priority:** P0 before release · **Requirements:** FR-AUT-04, FR-AUT-05, FR-AUT-08, NFR-SEC-05, NFR-SEC-06, NFR-SEC-09

## Goal

Close the known gaps before anyone outside the team uses the API. What is already in place: README §5.3.

## Scope

- [ ] Remove the super admin bypass in `RolesGuard`
- [ ] Stop `review.comment` reaching drivers through `/trips/filteredTrips`, `/drivers/me/trips` and
      `/trips?include=incidents`
- [ ] Remove the `createNotification` socket event (with [03](03-notifications.md))
- [ ] `POST /auth/invite`: refuse an unknown organization, a role that doesn't fit its type, and a second
      super admin
- [ ] Count wrong OTP guesses atomically
- [ ] Limit `POST /insurance/clients/:clientId/invitation` to 5 per minute, like the other resend routes
- [ ] End the whole session when a used refresh token is presented again
- [ ] Enable CORS for the frontend origin only, and add security headers
- [ ] Update libraries with known vulnerabilities
- [ ] Decide access to `GET /organizations/me` explicitly
- [x] Refuse unencrypted socket connections
- [ ] Do the same for the REST API: port 3000 answers plain HTTP to anyone who can reach it. Expose only the proxy
- [ ] Require at least 32 characters for `SERVICE_TOKEN`, as FastAPI does

## Rules

- Each fix comes with a test that fails without it.
- Dependency updates are separate commits and need approval.

## Open questions

- Which super admin routes still need the bypass during testing?
- Lock an account after 5 failed logins in 15 minutes (FR-AUT-08), or is the per-IP limit enough?

## Done when

- Every box is ticked with a test, and `npm audit` shows no high or critical finding.
- An automated role × route matrix passes (SRS AT-11).

# 09 Account deletion and privacy

**Status:** Partial · **Priority:** P2 · **Requirements:** NFR-PRIV-01, NFR-PRIV-05, NFR-PRIV-06, NFR-PRIV-08, FR-AUT-10

## Goal

Honour a driver's request to delete their account and data, and keep data no longer than needed.

## Today

- `POST /users/me/deletion-request` stores the date. Nothing acts on it.
- `/consents` works, but no feature uses an accepted consent, and the `ConsentScope` enum is unused.

## Scope

- [ ] Admin list of deletion requests, and an action or scheduled job that carries them out
- [ ] Delete or anonymize: trips, route points, incidents, clips, notifications, tokens
- [ ] Let a driver export their data
- [ ] Connect `/consents` to a feature, or remove the module
- [ ] An endpoint to change the user's `language`

## Rules

- Deletion runs in a transaction; Cloudinary files are removed after it commits.
- Totals already reported to an organization must not become wrong silently.

## Open questions

- Delete or anonymize trips the organization still needs? What about open claims and active policies?
- Is there a waiting period during which the driver can cancel?
- Is `/consents` still wanted, now that insurers register their own clients?

## Done when

- After deletion, a search of every collection for the driver's id, name and email matches only what the
  policy says is kept.

# 03 Notifications

**Status:** Partial · **Priority:** P1 · **Requirements:** FR-WEB-10, FR-WEB-20, FR-ALT-11

## Goal

Tell people when a report is ready or something dangerous happened, without a page refresh.

## Today

- The model, indexes and an authenticated Socket.IO gateway exist (`modules/notifications/`): list, unread,
  mark one or all as read.
- Nothing in the server creates a notification, and the gateway never pushes.
- ⚠️ The `createNotification` socket event lets any client notify any user.

## Scope

- [ ] Remove the `createNotification` socket event
- [ ] Listen to `TRIP_COMPLETED_EVENT`: create `trip_report_ready` for the driver
- [ ] Create `high_risk_event` for the driver and their instructor or managers
- [ ] Join each socket to a room for its user, and emit new notifications
- [ ] Paginate the list

## Rules

- Only the server creates notifications, after the transaction commits.
- Recipients come from supervision and the driver scope: nobody is notified about a driver they can't see.
- Send `type` and `params`; the client translates.

## Open questions

- What is "high risk"? SRS §8.5 suggests any eye closure, or a high-severity correlated event.
- When a driver has no supervisor, who is notified?
- Email as well, or in-app only?

## Done when

- Finishing a trip pushes to the driver's connected client, and it is still there after reconnecting.
- A test proves a user of another organization receives nothing.

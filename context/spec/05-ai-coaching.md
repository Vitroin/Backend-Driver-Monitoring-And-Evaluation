# 05 AI coaching

**Status:** Partial · **Priority:** P1 · **Requirements:** FR-RPT-03, FR-RPT-04, FR-RPT-07, NFR-USE-05

## Goal

Show a driver advice based on their own driving, in the app and in the PDF.

## Today

- `GET /fast-api/{coachingTips,whatWentWell,whatToImprove,recommendations}` proxy FastAPI for drivers.
- No driver data is sent, and FastAPI answers `{ success, message }` placeholders.
- `ReportsService.getRecommendations()` expects `{ recommendations: string[] }`, so the PDF shows "No
  recommendations available".
- The real logic exists outside both repos, in `../rule-based model`. It accepts this API's
  `DriverReportData` (`modules/reports/pdf/driver-report-data.ts`) directly.
- 🐞 `GET /fast-api/health-check` always fails: this API sends `GET`, FastAPI only accepts `POST`.

## Scope

- [ ] Fix the health-check method (proposal: FastAPI changes to `GET`)
- [ ] Send the driver's report data to FastAPI and validate the answer with Zod
- [ ] Let staff read the coaching of a driver in their scope
- [ ] Use the recommendations in the PDF
- [ ] Save earlier reports, so progress can be compared
- [ ] Answer 503 instead of 500 when FastAPI is down

## Rules

- Access is decided here before anything is sent. Send no email or username; send the name only if needed.
- The PDF is still generated when FastAPI fails.
- One analysis answers all four sections: don't call the model four times for one page.

## Open questions

- Keep four routes or offer one? The Frontend has to follow.
- The model's text is English only. Who writes the Arabic, using its stable insight ids as keys?
- When is a report saved for comparison: after each trip, or monthly?

## Done when

- A driver with seeded trips gets advice matching their incidents, in the app and in both PDF languages.
- With FastAPI stopped, coaching answers 503 and the PDF still downloads.

Counterpart: `../Backend-Fastapi/context/spec/01-rule-based-coaching.md`.

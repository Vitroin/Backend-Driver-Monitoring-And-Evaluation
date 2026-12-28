# UI context

This API has no screens. The web app's design system belongs to the Frontend repo:
`../Frontend/context/ui-context.md`, with tokens as CSS variables in
`../Frontend/src/styles/_tokens.scss`. **That file is the source of truth for the brand.**

Two things users see are produced here: the **PDF report** and the **emails**. Neither can read CSS
variables (pdfmake takes a JavaScript object; mail clients need inline styles), so their tokens must be
TypeScript constants.

## The rule: tokens before features

Before adding any new PDF section or styled email, move the values below out of
`reports.service.ts` into one constants file (for example `modules/reports/pdf/report-tokens.ts`), then
use only those. **This has not been done yet**: the values are inline today.

## PDF report: values in use

Source: `src/modules/reports/reports.service.ts`, `renderPdf()`.

| Proposed token | Value today | Used for | Frontend day token |
|---|---|---|---|
| `colorBrand` | `#2563EB` | Brand line | `--primary` is `#0a6fb8` |
| `colorTitle` | `#0F172A` | Title | `--text` is `#0c1117` |
| `colorSection` | `#1E293B` | Section headings | `--text-2` is `#3a4450` |
| `colorMuted` | `#64748B` | Subtitle, footer | `--text-3` is `#586371` |
| `fontLatin` / `fontArabic` | Roboto / Cairo | Whole document | IBM Plex Sans / IBM Plex Sans Arabic |
| `sizeTitle`, `sizeSection`, `sizeBrand`, `sizeSubtitle`, `sizeBody`, `sizeFooter` | 22, 13, 11, 10, 9, 8 pt | | |
| `pageMargins` | 40, 48, 40, 48 pt on A4 | | |

**Mismatches to decide:** the PDF is branded "DRIVING COACH" while the product is **Sahi**, and its
colours and fonts differ from the web app. Printed output uses the Frontend's *day* palette.

## PDF rules

- Every string is in `reports/pdf/report-translations.ts`, in English and Arabic.
- Arabic is right to left, uses Western digits, and is never letter-spaced.
- Colour never carries meaning alone: pair it with text (NFR-USE-03).
- Show "—" or a "no data" text for missing values, never an invented 0.

## Email rules

Source: `src/modules/auth/auth-mail.service.ts`. Plain, almost unstyled HTML today, English only.

- Always send `text` and `html` with the same information.
- Inline styles only. The product name is "Sahi".
- An OTP is large and spaced (24 px, bold, 4 px letter spacing).
- Links are built from `APP_CLIENT_URL`, never hard-coded.

## What the API sends to the UI

- Send **values and enum keys**, not display text: the web app translates and formats.
- Notifications carry `params` for the localized message.
- Times are ISO 8601 UTC; calendar dates are `YYYY-MM-DD`; units are in the field name (`distanceKm`).

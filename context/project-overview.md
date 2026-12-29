# Project overview

## What this is

The backend API of **Sahi**, the web product of **SDEMS (Smart Driver Evaluation & Monitoring
System)**, a graduation project. An in-vehicle unit watches how a person drives (motion sensors) and
what state they are in (interior camera). Each trip gets a safety score from 0 to 100. This API
stores the data, enforces who may see it, and serves the dashboards, reports and business workflows.

| Tier | Built with | Lives in |
|---|---|---|
| Edge unit: STM32, Raspberry Pi 4, sensors, camera | C firmware, Python | not in this workspace |
| **Backend API** | **NestJS 12 on Fastify, MongoDB, Redis** | **this repo** |
| AI service: detection and coaching | FastAPI | `../Backend-Fastapi` |
| Web app | Angular 22 | `../Frontend` |

Requirements baseline: `../Frontend/SDEMS_SRS.md` (`FR-…`, `NFR-…` IDs). It sits in the Frontend repo,
so the path works only when the repos are checked out side by side.

## Who uses it

One role per user. What an organization member may **do** comes from permissions, not from the role name.

| Role | Belongs to | Summary |
|---|---|---|
| `super_admin` | no organization | Creates organizations, changes owners, invites and deactivates users. Sees no drivers or trips |
| `driver` | school, fleet or insurer | Own dashboard, map, reports, coaching; disputes events; reports defects (fleet); insurance client side |
| `independent_driver` | no organization | Signs up alone; records rides with the phone and sees only those |
| `driver_instructor` | driving school employee | Reviews trainees' trips and events, passes or fails trips |
| `school_administrator` | driving school owner | Every permission a school offers |
| `fleet_analyst` | fleet employee | The fleet's manager role: reviews events, sees fleet figures |
| `fleet_manager` | fleet owner | Every permission a fleet offers |
| `insurance_analyst` | insurer employee | Clients or claims, as the owner granted |
| `insurance_manager` | insurer owner | Every permission an insurer offers |

## Where it stands

All three businesses (driving schools, fleets, insurers) work end to end on **seeded** trips. Trips from
the car's unit are uploaded but not scored yet: that is the main gap. Independent drivers' rides are scored.
Status of every feature: [`spec/README.md`](spec/README.md).

## Out of scope

For SDEMS as a whole (SRS §1.2.3): controlling the vehicle, road-facing camera, OBD-II, map-based legal
speed limits, billing and payments, native mobile apps, facial recognition.

For this repo:

- **Detecting incidents from sensor data and generating coaching.** That is the FastAPI service.
- **Edge firmware and in-vehicle alerts.**
- **UI.** The only visual output here is the PDF report and the emails ([`ui-context.md`](ui-context.md)).
- **Pricing insurance.** The API gives facts; the insurer alone sets the price.

## Key documents

| Document | What it answers |
|---|---|
| [`../README.md`](../README.md) | Business rules (§3), data model (§4), security (§5), every endpoint (§6), setup (§7) |
| `http://localhost:3000/api` | Swagger UI, generated from the Zod schemas |
| `../Frontend/src/app/core/api/README.md` | The contract the web app expects (differs from this API, see [spec 12](spec/12-frontend-contract-alignment.md)) |
| [`progress-tracker.md`](progress-tracker.md) | Where to resume |

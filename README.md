# Sahi — Driver Monitoring & Evaluation System (Backend API)

This is the backend of **Sahi**, a graduation project that watches drivers during a trip. It looks at what the vehicle does (harsh braking, speeding, poor lane keeping, …) and what the driver does (distraction, phone use, drowsiness, eye closure). Each trip gets a score. Drivers, driving schools and fleet companies get dashboards, an interactive trip map, event reviews and PDF reports.

The API is built with **NestJS 12 on Fastify**, stores data in **MongoDB**, and uses **Redis** for caching, one-time secrets and background jobs. It talks to a separate **FastAPI** AI service for coaching content.

---

## Contents

1. [What the system does](#1-what-the-system-does)
2. [System architecture](#2-system-architecture)
3. [Domain concepts and business rules](#3-domain-concepts-and-business-rules)
4. [Data model](#4-data-model)
5. [Authentication and security](#5-authentication-and-security)
6. [API reference](#6-api-reference)
7. [Getting started](#7-getting-started)
8. [Scripts, testing and Docker](#8-scripts-testing-and-docker)
9. [Project status](#9-project-status)
10. [Conventions for contributors](#10-conventions-for-contributors)

---

## 1. What the system does

| Area | What it gives the user |
| --- | --- |
| **Driver main dashboard** | Totals (trips, distance, driving time), last trip score compared with the recent average, the most recent trips, and the incidents that cost the most points |
| **Trips list** | Trips with filters (status, event type, vehicle, date range), sorting and pagination. Drivers get their own; staff get the drivers they can see |
| **Trip report** | Trip statistics (start, vehicle, driver, duration, distance, speeds, events, score, risk), incident count and points lost per type, and speed, acceleration and steering telemetry |
| **Trip map** | The GPS route coloured by speed against the limit (within, near, over, unknown), incident markers, and a timeline split into *driving actions* and *driver states* |
| **My progress** | Recent average, change since the first trips, long-term average, best trip, score history graph, where points are lost, event mix |
| **PDF report** | A driver performance report in **English or Arabic (RTL)**, for the driver or for staff who can see that driver |
| **Coaching** | Coaching tips, what went well, what to improve and recommendations, proxied from the FastAPI AI service |
| **Notifications** | Notifications stored per user, read through a Socket.IO gateway (list, unread, mark as read) |
| **Organizations** | Driving schools, fleet companies and insurance companies, each with an owner and employees. Staff invite employees, edit their permissions, resend invitations, register drivers, assign them to instructors or managers, and edit settings (pass threshold, speed limit). A super admin can change the owner. |
| **Vehicles** | Each school or fleet has its own vehicles: Egyptian plate, type, own speed limit, maximum load, paper expiry dates and status |
| **Trip planning** | Staff plan a trip for a driver and a vehicle, with optional cargo. Unsafe trips are refused (expired license or papers, overweight cargo, hazardous goods without approval) |
| **Evaluations** | An instructor passes or fails a completed trip, with notes, against the school's pass threshold |
| **Event review and disputes** | Staff confirm a detected event or dismiss it as a false detection, and the trip is re-scored. A driver can dispute an event once; the review answers the dispute |
| **Fleet figures** | A fleet's totals, score trend and high-risk drivers, drivers ranked by incidents per 100 km, and the use of each vehicle |
| **Defect reports** | Fleet drivers report a problem with a trip's vehicle; a vehicle manager closes it with an outcome and a reply |
| **Accounts** | Invitation-only onboarding (the invitation email includes the username), login, token refresh, logout, logout everywhere, password reset by email OTP, forced password change, deactivate / reactivate a user |

> The backend covers **driving schools** and **fleet companies**. **Insurance companies** only have the shared basics so far (organization, employees, permissions, settings): there are no claims, policies or driver consent yet. Insurance staff are never offered `trips_view`, so they never see trips.

### Roles

Each user has one role. The role an owner or employee gets depends on the organization type (`OWNER_ROLES` / `EMPLOYEE_ROLES` in `src/modules/organizations/organizations.enum.ts`). What an organization member may **do** is decided by **permissions** (see [3.5](#35-permissions-and-driver-scope)), not by the role name alone.

| Role | Belongs to | State today |
| --- | --- | --- |
| `super_admin` | — | Invites users, creates organizations, changes their owner, deactivates users, revokes sessions. **Passes every role check** (kept on purpose for testing; to be removed before release), but holds no permissions and has no organization, so it sees no drivers, trips or vehicles. |
| `driver` | Driving school (trainee) or fleet company | Main user of the dashboards, map, reports and coaching. Sees only their own data. Can dispute their own events, and in a fleet report vehicle defects. |
| `driver_instructor` | Driving school (employee) | Holds the permissions the owner granted. Sees their assigned trainees, or the whole school with `drivers_view`. Reviews events and passes or fails trips with `evaluations_manage`. |
| `school_administrator` | Driving school (owner) | Holds every permission a driving school offers: employees, trainees, instructors, vehicles, trips, evaluations and settings. |
| `fleet_analyst` | Fleet company (employee) | The fleet's manager role: same model as an instructor, but reviews events with `incidents_manage`. Sees the fleet figures with `trips_view`. |
| `fleet_manager` | Fleet company (owner) | Holds every permission a fleet offers. |
| `insurance_analyst` | Insurance company (employee) | No trip access (`trips_view` is not offered to insurers). |
| `insurance_manager` | Insurance company (owner) | Holds every permission an insurer offers; invites and manages analysts. |

---

## 2. System architecture

### 2.1 System context

```mermaid
flowchart LR
    WEB["Web dashboard<br/>(drivers, school and fleet staff,<br/>insurers, super admin)"]
    VEH["In-vehicle unit<br/>driver camera + GPS / IMU"]
    API["Sahi API<br/>NestJS + Fastify<br/>(this repository)"]
    AI["AI service<br/>FastAPI"]
    MDB[("MongoDB<br/>replica set")]
    RDS[("Redis")]
    SMTP["Gmail SMTP"]
    CDN["Cloudinary<br/>event video clips"]

    WEB -->|REST + JWT| API
    WEB <-->|Socket.IO| API
    VEH -.->|trip upload: not built yet| API
    API -->|REST + X-Service-Token| AI
    API -->|Mongoose| MDB
    API -->|cache, OTPs, token blocklist, BullMQ| RDS
    API -->|mail worker via Nodemailer| SMTP
    API -.->|configured, not used yet| CDN
```

Dashed lines are parts of the design that are not built yet.

### 2.2 Tech stack

| Concern | Choice |
| --- | --- |
| Runtime | Node.js 24 (Docker image). Bun 1.x installs packages and runs scripts. |
| Framework | NestJS 12 on the Fastify 5 adapter |
| Language / build | TypeScript 6, compiled with SWC (`nest build`, `"builder": "swc"`) |
| Database | MongoDB 8 through Mongoose 9 (transactions use `AsyncLocalStorage`) |
| Cache | `@nestjs/cache-manager` + Keyv Redis store |
| Background jobs | BullMQ on Redis (mail queue) |
| Validation | Zod 4 through Nest's `StandardSchemaValidationPipe`. The same Zod schemas validate environment variables and generate Swagger docs. |
| API docs | Swagger UI at **`/api`** |
| Auth | JWT access tokens (HS256), rotating opaque refresh tokens, argon2 password hashing |
| Real time | Socket.IO gateway (`@nestjs/websockets`) |
| Email | Nodemailer (Gmail) |
| PDF | `pdfmake-rtl` with the Roboto and Cairo fonts (English and Arabic) |
| Scheduling | `@nestjs/schedule` |
| Rate limiting | `@nestjs/throttler` |
| Tests | Vitest 4, `@nestjs/testing`, supertest |
| Lint / format | oxlint, Prettier |

### 2.3 Module structure

```mermaid
flowchart TB
    App[AppModule]
    App --> Cfg["AppConfigModule<br/>.env loading + Zod validation"]
    App --> Infra[InfrastructureModule]
    App --> Core[CoreModule]
    App --> Feat[FeaturesModule]

    Infra --> DB["DatabaseModule<br/>Mongoose"]
    Infra --> Cache["AppCacheModule<br/>Redis, global CacheService"]
    Infra --> Queue["QueueModule<br/>BullMQ connection"]

    Core --> Mail["MailModule<br/>queue + worker"]
    Core --> Sched[ScheduleModule]
    Core --> Thr["ThrottlerModule<br/>global guard, 60 req/min"]
    Core --> Pipe["Global validation pipe"]
    Core --> Ev["EventEmitterModule<br/>set up, unused"]

    Feat --> People["Accounts and people<br/>Auth, Users, Organizations, Supervision"]
    Feat --> Driving["Driving data<br/>Trips, Incidents, Vehicles, Defects, Fleet"]
    Feat --> Out["Output<br/>Reports, Notifications, FastApi"]
```

How the feature modules depend on each other (an arrow means "imports"):

```mermaid
flowchart TB
    Defects["Defects<br/>vehicle problems (fleets)"]
    Fleet["Fleet<br/>company figures"]
    Reports["Reports<br/>PDF"]
    Sup["Supervision<br/>driver registry, assignments"]
    Trips["Trips<br/>dashboards, planning, map,<br/>evaluations, event review"]
    Orgs["Organizations<br/>employees, owner, settings"]
    Auth["Auth<br/>tokens, OTP, global guards"]
    Access["Access<br/>permissions + driver scope"]
    Vehicles
    Incidents
    Users
    Fast["FastApi<br/>AI proxy"]
    Notif["Notifications<br/>Socket.IO"]

    Defects --> Trips
    Defects --> Orgs
    Defects --> Access
    Defects --> Vehicles
    Fleet --> Trips
    Fleet --> Access
    Fleet --> Vehicles
    Fleet --> Users
    Reports --> Trips
    Reports --> Incidents
    Reports --> Fast
    Reports --> Users
    Sup --> Orgs
    Sup --> Access
    Sup --> Users
    Trips --> Incidents
    Trips --> Vehicles
    Trips --> Orgs
    Trips --> Access
    Trips --> Users
    Orgs --> Auth
    Orgs --> Users
    Auth --> Users
    Access --> Users
```

`AccessModule` holds every access rule and imports only `UsersModule`, so any feature can use it without a circular import. `NotificationsModule` stands alone: no other module creates notifications yet.

### 2.4 How a request is handled

1. **Fastify** receives the request. The app listens on `0.0.0.0:${PORT}`.
2. **Global guards** run for every route:
   - `ThrottlerGuard` allows 60 requests per minute per client IP. Sensitive auth routes are limited to 5 per minute with `@Throttle`.
   - `AuthenticationGuard` checks the Bearer JWT, the Redis blocklist, the user's security stamp, that the account is active, and that no password change is pending. Routes marked `@Public()` skip it.
   - `RolesGuard` applies `@AllowedRoles([...])`. Super admins always pass. A user with the wrong role gets **404**, not 403, so the route's existence is not revealed.
   - `PermissionsGuard` (per controller, `@UseGuards(PermissionsGuard)`) applies `@RequiredPermissions([...])`. The user must hold **all** listed permissions, otherwise **403**.
   - Data-level access (which drivers, trips and events a user may see) is decided in the services by `AccessService` (see [3.5](#35-permissions-and-driver-scope)).
3. The **validation pipe** checks `@Body / @Query / @Param({ schema })` against Zod schemas.
4. **Controller → Service → Repository → Mongoose model.** Each repository extends the generic `BaseRepository<T>`.
5. Most routes return `{ message, data }`. Some older routes return `{ success, data }` (see [Tech debt](#tech-debt-and-cleanup)).

```mermaid
flowchart LR
    Req([Request]) --> T{"Within the<br/>rate limit?"}
    T -->|no| E429[429]
    T -->|yes| A{"Valid token,<br/>active account?"}
    A -->|bad token| E401[401]
    A -->|inactive, or must<br/>change password| E403a[403]
    A -->|yes| R{"Role<br/>allowed?"}
    R -->|no| E404a[404]
    R -->|yes| P{"Holds the<br/>permissions?"}
    P -->|no| E403b[403]
    P -->|yes| V{"Valid<br/>input?"}
    V -->|no| E400[400]
    V -->|yes| S{"Inside the<br/>driver scope?"}
    S -->|no| E404b[404]
    S -->|yes| OK([Response])
```

### 2.5 Folder layout

```
src/
├── main.ts                    # bootstrap: Fastify adapter, Swagger, listen
├── app.module.ts              # root module
├── config/                    # env loading (registerAs namespaces), ConfigNames enum, Zod env schema
├── core/                      # cross-cutting: mail queue + worker, Swagger setup, throttler, validation pipe
├── infrastructure/            # MongoDB, Redis cache (CacheService), BullMQ connection
├── common/                    # decorators (@Public, @AllowedRoles, @CurrentUser, @CurrentSession),
│                              # enums, Zod field schemas, BaseRepository, response interfaces, helpers
├── shared/                    # TransactionService (Mongo transactions), interceptors/filters (not registered yet)
├── database/
│   ├── scripts/               # seed.ts, seed-organizations.ts, seed-incidents.ts, seed-super-admin.ts, link-vehicles.ts, verify-seed.ts
│   └── seed/                  # seed-kit.ts (shared seed steps), integrity.ts (reference checks)
└── modules/
    ├── access/                # permissions/ (what each type offers, role lists), scope/ (DriverScope), guards/ (PermissionsGuard,
    │                          # @RequiredPermissions), AccessService (whom a user may see)
    ├── auth/                  # controller, service, guards (authentication, roles), hashing, otp, token/{access,refresh,one-time,jwt}
    ├── users/                 # User model (role, permissions, license), self-service endpoints, dto/
    ├── organizations/         # Organization model + settings, create, employees, change owner, tests/
    ├── supervision/           # Supervision model, controllers/ (driver registry, instructor picker, visible drivers, assign/unassign), tests/
    ├── vehicles/              # Vehicle model, CRUD without delete, Egyptian plate schema
    ├── trips/                 # Trip model, driver dashboards, staff lists, event review, helpers/ (scoring, events)
    │   ├── planning/          # plan / change / cancel a trip, trip codes, safety rules (trip-safety.ts)
    │   ├── evaluations/       # pass / fail decisions
    │   ├── stats/             # totals per driver, per vehicle or overall (used by fleet/)
    │   └── trip-map/          # TripRoutePoint model, route maths, map service + controller
    ├── incidents/             # Incident model (+ review and dispute), GET /incidents/overview
    ├── defects/               # Defect model, vehicle problems reported from a trip (fleets only)
    ├── fleet/                 # fleet overview, driver ranking, vehicle use (no data of its own)
    ├── notifications/         # Notification model, Socket.IO gateway
    ├── reports/               # PDF generation (EN / AR), pdf/, tests/
    └── fast-api/              # proxy to the FastAPI AI service (helpers/getFetch.ts; paths in common/constant/fastApi.ts)
test/                          # e2e tests (vitest.config.e2e.ts)
```

Path aliases (see `tsconfig.paths.json`): `@modules`, `@common`, `@shared`, `@config`, `@infrastructure`, `@database`, `@Core`, `@Cache`.

---

## 3. Domain concepts and business rules

### 3.1 Trips

- **Lifecycle** (`TripStatus`):

```mermaid
stateDiagram-v2
    [*] --> planned : staff plan a trip
    planned --> planned : staff change it
    planned --> [*] : staff cancel it (deleted)
    planned --> recording : not built yet
    recording --> uploading : not built yet
    uploading --> processing : not built yet
    processing --> completed : not built yet
    processing --> failed : not built yet
    completed --> completed : event reviewed, re-scored
```

- Only `planned` is reached through the API today. Completed trips come from the seeds until [trip ingestion](#p2--missing-core-features) is built.
- `startedAt` holds the planned start while the trip is `planned`, and the actual start once recording begins.
- `vehicleId` points at the vehicle; `vehicle` keeps its label from when the trip was planned, so renaming a vehicle does not change old reports.
- Measurements (`durationSeconds`, `distanceKm`, `averageSpeedKmh`, `topSpeedKmh`, `eventsCount`) and `score` stay **`null` until the trip is processed**. A planned trip therefore shows "—" instead of 0 and does not pull averages down.
- Each trip copies `organization` from its driver, so an organization's trips can be listed with one query.
- **Score** = 100 − the sum of `pointsDeducted` of the trip's counted incidents (floored at 0). Incidents dismissed as `false_positive` do not count. *The score is recomputed when an event is reviewed; nothing computes it when a trip is first processed yet.*
- `eventsCount` counts only the incidents that still count toward the score.
- **Risk** (SRS §8.5) is a virtual derived from the score: **≥ 85 low**, **65–84 medium**, **< 65 high**.
- **Long-term score** (SRS §8.4) is the mean of trip scores weighted by `duration × exp(−age / 30 days)`. It is implemented as `longTermScore()` in `trips/helpers/trip-scoring.ts` but **not used yet**: the progress endpoints and the PDF use a plain `$avg`.
- Motion signals for the graphs (`tripSpeeds`, `tripAccelerations`, `steeringWheelAngle`) are arrays stored on the trip document.

### 3.2 Incidents

| Type | Timeline row (`IncidentCategory`) |
| --- | --- |
| `harsh_braking`, `harsh_acceleration`, `speeding`, `poor_lateral_control`, `unsafe_following_distance` | `driving_action` (what the vehicle did) |
| `distraction`, `phone_usage`, `drowsiness`, `eye_closure` | `driver_state` (what the camera saw) |

- Severity is stored and sent as a **number**: `1` low, `2` medium, `3` high (so it can be compared, e.g. `severity >= 2`).
- Each incident copies `organization` from its trip, so an organization's incidents can be queried directly.
- **Review:** every incident has `review: { status, reviewer, comment, action, reviewedAt }`. `status` starts as `pending`; staff set it to `confirmed` or `false_positive` with `PATCH /events/:id/review`. A confirmed event can record what was done about it (`action`: `no_action`, `coached`, `warned`). `comment` is for staff only. A `false_positive` is left out of the score, `eventsCount`, `/incidents/overview` and the trip's incident analysis.
- **Dispute:** a driver can object to one of their own events **once** (`POST /events/:id/dispute`), unless it was already dismissed. The dispute stays open until staff review the event: dismissing the event accepts the dispute, confirming it rejects the dispute. The reviewer can add a `reply` for the driver.

```mermaid
flowchart LR
    D["Event detected<br/>review: pending"] --> S["Staff review<br/>PATCH /events/:id/review"]
    D -.->|optional, once| O["Driver disputes<br/>dispute: open"]
    O --> S
    S -->|confirmed| C["Still counts<br/>optional action"]
    S -->|false_positive| F["No longer counts"]
    C --> R["Trip re-scored,<br/>open dispute settled"]
    F --> R
```

- `pointsDeducted` is stored as a positive number; the UI shows it as negative.
- `location` (WGS84) is `null` when no GPS fix was recorded. Such an incident still appears on the timeline, but not on the map.
- `speedKmh` is nullable. `clipUrl` / `clipPublicId` point to a short Cloudinary clip (intended to be deleted after 90 days).
- Each incident copies `driver` from its trip, so a driver's incidents can be queried directly.
- **One endpoint for every driver incident widget:** `GET /incidents/overview` returns the incidents that cost the most points (at most `limit`), plus `total` and per-type `byType` counts (`count`, `pointsLost`) for **all** incidents that match the same filters (`tripId`, `sinceDays`, `severity`). Both parts come from one `$facet` aggregation, so the list and the counts always describe the same set. It is limited to the logged-in driver, and dismissed (`false_positive`) events are excluded. Staff use the same query through `GET /incidents` and `GET /drivers/:driverId/incidents`.

### 3.3 Trip map

- **Speed category per GPS point:** `within_limit` (speed ≤ limit), `near_limit` (at most **10 %** over), `over_limit`, or `unknown` when the speed or the limit is missing. A gap in the readings is never shown as safe driving.
- **Speed limit source:** the limit recorded for that point (`route`), otherwise the trip-wide limit set when the trip was planned (`trip`), otherwise `null`.
- **Segments:** runs of consecutive points with the same category, returned as index ranges so the client draws one polyline per colour.
- **Downsampling:** about `maxPoints` points are returned (default 2,000, maximum 10,000). Points where the colour changes are always kept. Points are streamed from a Mongo cursor, so a long trip is never fully in memory.
- **Visibility** (the same rule for the trip map, trip statistics, telemetry, incident analysis, evaluations, defects and event review):
  - A driver can see only their own trips.
  - Staff need the `trips_view` permission **and** the trip's driver must be in their [driver scope](#35-permissions-and-driver-scope).
  - The super admin has no organization, so the driver scope gives them nothing.
  - Anyone else gets the same 404 as for a missing trip, so trip ids cannot be probed.

### 3.4 Organizations and onboarding

- There are three organization types: `driving_school`, `fleet_company` and `insurance_company`.
- An organization's name is unique within its type, ignoring case.
- A super admin creates an organization and its owner **in one transaction**. The owner's role comes from `OWNER_ROLES`.
- **Changing the owner** (super admin): the new owner is an existing employee or someone new, who is invited. The old owner is moved to the employee role and deactivated, all in one transaction. Sending the email of an owner who has not activated yet resends their invitation.
- Employees invited into an organization get a role from `EMPLOYEE_ROLES`: instructor, fleet analyst or insurance analyst. A super admin can invite into any organization; an owner only into their own. The inviter chooses the employee's `permissions`, and an owner can never grant one they do not hold.
- **Managing employees** needs `employees_manage`: list them, replace their permissions, resend an invitation. An editor can only add or remove permissions they hold themselves, and never edits their own.
- Staff with `drivers_manage` **register drivers** in their organization (`POST /organizations/me/drivers`), optionally with an instructor (driving schools only) or managers (fleets only). They can also set a driver's license expiry date and hazardous goods qualification. Insurance companies have no driver registry.
- Users are **invitation-only**. An invited user is created with a random, unusable password and status `waiting_for_activation`, and is emailed a single-use activation link (`${APP_CLIENT_URL}/activate-account?token=…`, valid for 8 hours) together with their **username**.
- Usernames are generated from the email address: `jane.doe@mail.com` becomes `jane-doe-k3x9q` (a slug plus 5 random characters, retried if taken). **Login is by username, on purpose:** an email is unique only within one organization, so one person can own accounts in several organizations.
- **Settings** per organization: `passThreshold` (1–100, default 75: the score that meets the standard, read live by every evaluation) and `speedLimitKmh` (5–120, default 40: copied onto trips planned from then on, unless the vehicle has its own limit). Changed with `PATCH /organizations/me/settings` (`settings_manage`).
- **Deactivation:** a super admin can deactivate a user (status `inactive`, security stamp rotated, all refresh tokens revoked, login blocked) and reactivate them later. A super admin cannot be deactivated, and cannot deactivate themselves.

### 3.5 Permissions and driver scope

**Permissions** (`Permission` enum; the rules are in `src/modules/access/permissions/permissions.ts`):

| Permission | Driving school | Fleet | Insurance | Implies |
| --- | :-: | :-: | :-: | --- |
| `drivers_view` | ✅ | ✅ | ✅ | |
| `drivers_manage` | ✅ | ✅ | ✅ | `drivers_view` |
| `trips_view` | ✅ | ✅ | — | |
| `trips_manage` | ✅ | ✅ | — | `trips_view` |
| `evaluations_manage` | ✅ | — | — | `trips_view` |
| `incidents_manage` | — | ✅ | — | `trips_view` |
| `claims_manage` | — | — | ✅ | |
| `vehicles_manage` | ✅ | ✅ | — | |
| `employees_manage` | ✅ | ✅ | ✅ | |
| `settings_manage` | ✅ | ✅ | ✅ | |

- **Owners** hold every permission their organization type offers. **Drivers** and the **super admin** hold none. **Employees** hold what is stored on their user (`User.permissions`).
- When an employee is invited or their permissions are edited, `normalizePermissions()` drops what the organization type does not offer and adds what the kept permissions imply.

**Supervision** (`supervisions` collection) links a driver to a supervisor (the organization's employee role) inside one organization:
- **Driving school:** a trainee has **exactly one** instructor (`exclusive: true`, unique per driver). Assigning a new one replaces the old one.
- **Fleet:** a driver can have **several** managers; assigning the same pair twice returns 409.
- Only owners assign and unassign (`/supervisions`). A deactivated supervisor cannot be assigned (422).

**Driver scope** (`AccessService.resolveScope`) decides which drivers' data a user sees:

| Viewer | Scope |
| --- | --- |
| Driver | Only themselves |
| Staff with `drivers_view` (and every owner) | Every driver in their organization |
| Other staff | Only the drivers assigned to them through supervision |
| Super admin, or a user without an organization | Nobody |

`scopeMatch(scope)` turns a scope into a MongoDB filter, `inScope(scope, row)` checks one trip or incident, and `AccessService.canSeeDriver()` checks one driver.

### 3.6 Vehicles and trip planning

- **Vehicles** belong to a driving school or a fleet. All of its staff can read them; changing them needs `vehicles_manage`. The label is unique per organization (ignoring case), and so is the plate when there is one.
- Plates are **Egyptian**: 1–3 Arabic letters and 1–4 digits, typed in any order or digit style, stored in one form (`س ص ع 1234`).
- `status` is `active`, `maintenance` or `retired`. Only active vehicles can be planned for a trip. Vehicles are **retired, never deleted**, so old trips keep their vehicle.
- **Planning** needs `trips_manage`. The driver must be in the planner's [driver scope](#35-permissions-and-driver-scope) and not deactivated, and the start must not be in the past. Planned trips get codes from an atomic counter (`T-10001`, `T-10002`, …). Only a `planned` trip can be changed or cancelled (409 otherwise).
- The trip's speed limit is the vehicle's own, or the organization's if it has none.
- **Safety rules** (`trip-safety.ts`), checked on planning and on every change. A trip that breaks any is refused with a 422 that lists each reason:

| Rule | If the detail was never entered |
| --- | --- |
| The driver's license is valid on the day of the trip | Not checked |
| The vehicle's registration and insurance are valid on the day of the trip | Not checked |
| The cargo is not heavier than the vehicle's maximum load | Not checked |
| Hazardous goods: the vehicle is approved **and** the driver is qualified | Refused |

Expiry dates are calendar dates (`YYYY-MM-DD`), compared with the day in Egypt.

```mermaid
flowchart TB
    P["POST /trips<br/>driver, vehicle, start, cargo"] --> D{"Driver in scope<br/>and not deactivated?"}
    D -->|no| X["422 with the reasons"]
    D -->|yes| V{"Vehicle in the organization<br/>and active?"}
    V -->|no| X
    V -->|yes| S{"Safety rules<br/>all met?"}
    S -->|no| X
    S -->|yes| L["Speed limit: the vehicle's,<br/>or the organization's"]
    L --> T["Trip saved as planned<br/>with the next code"]
```

### 3.7 Evaluations (driving schools)

- With `evaluations_manage`, staff **pass or fail** a trip they can see, with notes. A new decision replaces the old one.
- Only a completed, scored trip can be decided (409 otherwise).
- The answer also gives the school's current `passThreshold` and `meetsStandard` (score ≥ threshold). The decision is the evaluator's: it is not derived from the score.
- The trainee can read the decision and their own evaluation history.

### 3.8 Fleet figures and defects (fleet companies)

- **Figures** cover the last `days` (1–365, default 30) and only completed, scored trips. They follow the driver scope: owners and staff with `drivers_view` get the whole company, other staff only their assigned drivers' trips.
- **Ranking** is by incidents per 100 km, fewest first; ties share a rank. A driver with less than **100 km** in the period is listed without a rank.
- **High-risk drivers** are those with an average score below 65: at most 5, lowest first.
- **Defects** are reported from a trip, so a driver can only report a vehicle they were given. A report has an `area` (brakes, tyres, lights, steering, engine, body, other) and a note, and stays open until someone with `vehicles_manage` closes it as `fixed`, `not_a_defect` or `sent_to_maintenance`. The last one also sets the vehicle's status to `maintenance`, in the same transaction.
- Who sees defects: drivers their own, staff with `vehicles_manage` every one, other staff those of the drivers they can see.

---

## 4. Data model

```mermaid
erDiagram
    ORGANIZATION ||--o{ USER : "has members"
    ORGANIZATION |o--o| USER : "owned by"
    ORGANIZATION ||--o{ VEHICLE : owns
    ORGANIZATION ||--o{ SUPERVISION : contains
    USER ||--o{ SUPERVISION : "as supervisor"
    USER ||--o{ SUPERVISION : "as driver"
    USER ||--o{ TRIP : drives
    VEHICLE |o--o{ TRIP : "used on"
    ORGANIZATION ||--o{ TRIP : "copied from driver"
    USER |o--o{ TRIP : "evaluates (decision)"
    TRIP ||--o{ TRIP_ROUTE_POINT : "GPS fixes"
    TRIP ||--o{ INCIDENT : contains
    USER ||--o{ INCIDENT : "driver, copied"
    ORGANIZATION ||--o{ INCIDENT : "copied from trip"
    USER |o--o{ INCIDENT : reviews
    VEHICLE ||--o{ DEFECT : has
    USER ||--o{ DEFECT : "driver of the trip"
    USER |o--o{ DEFECT : closes
    ORGANIZATION ||--o{ DEFECT : contains
    USER ||--o{ REFRESH_TOKEN : sessions
    USER ||--o{ NOTIFICATION : receives
    TRIP |o--o{ NOTIFICATION : "opens"
    INCIDENT |o--o{ NOTIFICATION : "opens"
```

### MongoDB collections

| Collection | Model | Key fields | Indexes / notes |
| --- | --- | --- | --- |
| `users` | `User` | `username` (unique, lowercase), `fullName`, `email`, `passwordHash`, `securityStamp`, `role`, `permissions[]`, `status` (`active`/`inactive`/`waiting_for_activation`), `organization` (one id), `mustChangePassword`, `language` (`en`/`ar`), `deletionRequestedAt`, `age` (nullable), `gender` (`male`/`female`, nullable); drivers: `licenseExpiresOn`, `hazmatQualified` | unique `{email, organization}` |
| `organizations` | `Organization` | `name`, `organizationType`, `organizationOwner`, `settings: { passThreshold, speedLimitKmh }` | unique `{organizationType, name}`, case-insensitive. Virtuals `organizationEmployees`, `organizationDrivers` (both sorted by name). |
| `supervisions` | `Supervision` | `organization`, `supervisor`, `driver`, `exclusive` | unique `{supervisor, driver}`; unique `{driver}` where `exclusive: true` (index `driver_exclusive_unique`) |
| `vehicles` | `Vehicle` | `organization`, `label`, `plate`, `manufacturer`, `model`, `year`, `type`, `status`, `speedLimitKmh`, `maxLoadKg`, `hazmatApproved`, `registrationExpiresOn`, `insuranceExpiresOn` | unique `{organization, label}`, case-insensitive; unique `{organization, plate}` where there is a plate |
| `trips` | `Trip` | `code` (e.g. `T-10001`, unique), `driver`, `organization`, `vehicle` (label), `vehicleId` (nullable), `cargo: { description, weightKg, hazardous }`, `status`, `startedAt`, `speedLimitKmh`, measurements, `score`, `decision: { result, notes, evaluator, decidedAt }`, motion signal arrays | `{driver, startedAt:-1}`, `{organization, startedAt:-1}`, `{vehicleId, startedAt:-1}`, `{driver, decision.decidedAt:-1}` where there is a decision. Virtuals `risk` and `incidents` (autopopulated). |
| `counters` | `TripCounter` | `_id: "trip"`, `value` | One document: the last number used for a trip code |
| `triproutepoints` | `TripRoutePoint` | `trip`, `recordedAt`, `latitude`, `longitude`, `speedKmh`, `speedLimitKmh`, `headingDeg` | unique `{trip, recordedAt}`. A separate collection, because a 90-minute trip at 1 Hz is about 5,400 points. |
| `incidents` | `Incident` | `trip`, `driver`, `organization`, `type`, `severity` (1–3), `occurredAt`, `location`, `speedKmh`, `pointsDeducted`, `clipUrl`, `clipPublicId`, `review: { status, reviewer, comment, action, reviewedAt }`, `dispute: { comment, disputedAt, open, reply }` (nullable) | `{trip, occurredAt}`, `{driver, occurredAt:-1}`, `{organization, occurredAt:-1}` |
| `defects` | `Defect` | `organization`, `vehicle`, `driver`, `area`, `note`, `outcome` (`null` = open), `reply`, `closedBy`, `closedAt` | `{organization, createdAt:-1}` |
| `refreshtokens` | `RefreshToken` | `_id` = session id (`sid`), `tokenHash` (unique), `userId`, `securityStamp`, `expiresAt` | TTL index on `expiresAt`, plus a daily cleanup cron at 03:00 |
| `notifications` | `Notification` | `recipient`, `type` (`trip_report_ready`, `high_risk_event`, `system_update`), `trip`, `incident`, `params` (values for the localized message), `readAt` | `{recipient, createdAt:-1}`, `{recipient, readAt, createdAt:-1}` |

### Redis keys

| Key | Value | Lifetime |
| --- | --- | --- |
| `otp:<purpose>:<userId>` | HMAC-SHA256 of the OTP, attempt count, expiry | `OTP_EXPIRY_MINUTES` (default 5) |
| `otp-cooldown:<purpose>:<userId>` | when the last OTP was issued | 60 seconds |
| `one_time_token:<purpose>:<sha256(token)>` | user id | 15 min (forced password change), 8 h (account activation) |
| `blocked_access_token:<sid>` | `true` (set on logout) | the rest of the access token's lifetime |
| BullMQ queue `mail` | email jobs | removed once sent; failed jobs kept for 1 day |

---

## 5. Authentication and security

### 5.1 Onboarding and session flow

```mermaid
sequenceDiagram
    actor SA as Super admin
    participant API as Sahi API
    participant Q as Mail queue
    actor U as Invited user

    SA->>API: POST /organizations/createOrganization
    API->>API: create organization and owner in one transaction
    API->>Q: activation email, link valid 8 h
    Q-->>U: email with /activate-account?token=...
    U->>API: POST /auth/accept-invitation (token, password)
    U->>API: POST /auth/login (username, password)
    API-->>U: access token (15 min) + refresh token (7 days)
    U->>API: GET /... with Authorization: Bearer access token
    U->>API: POST /auth/refresh (single use, returns a new pair)
    U->>API: POST /auth/logout (blocks the session)
```

Forgotten password:

```mermaid
sequenceDiagram
    actor U as User
    participant API as Sahi API
    participant R as Redis
    participant Q as Mail queue

    U->>API: POST /auth/forgot-password (username)
    API->>R: store the OTP's HMAC (5 min) and a 60 s cooldown
    API->>Q: email the 6-digit OTP
    API-->>U: 200, whether or not the account exists
    U->>API: POST /auth/reset-password/validate (username, otp)
    API-->>U: 200, the OTP stays usable
    U->>API: POST /auth/reset-password (username, otp, new password)
    API->>R: consume the OTP
    API-->>U: 200, every session ended
```

### 5.2 Token design

- **Access token:** a JWT signed with HS256. Issuer is `sahi-api`, audience is `sahi-web`, lifetime is `JWT_ACCESS_TOKEN_TTL_MINUTES` (default 15). Claims are `sid`, `userId` and `securityStamp`. The claims are checked against a Zod schema after the signature is verified.
- **Refresh token:** 64 random bytes. Only its SHA-256 hash is stored, with `_id` = `sid`. It is **single use**: each refresh swaps the hash in one atomic compare-and-swap, so two parallel refreshes cannot both succeed. Its lifetime is `JWT_REFRESH_TOKEN_TTL_DAYS` (default 7).
- **Security stamp:** an ObjectId on the user. It is rotated on every password change, password reset and "log out everywhere", which immediately invalidates all older access tokens.
- **Logout:** puts the session id in a Redis blocklist until its access token would have expired, and deletes the refresh token.
- **One-time tokens** (activation, forced password change): 32 random bytes. They are stored in Redis under their SHA-256 hash and consumed atomically.

### 5.3 Security measures in place

| Measure | Where |
| --- | --- |
| argon2 password hashing. Passwords are 12–128 characters and never trimmed. | `hashing.service.ts`, `password.schema.ts` |
| Login takes the same time whether or not the username exists (a dummy hash is checked) | `auth.service.ts` |
| Forgot-password always answers 200, so it does not reveal whether an account exists | `auth.service.ts` |
| 6-digit OTPs are stored as an HMAC (never in plain text), compared in constant time, deleted after 5 wrong guesses, and work only once | `otp.service.ts` |
| A new OTP can be asked for only once every 60 seconds. Forgot-password hides the wait, so it does not reveal the account | `otp.service.ts`, `auth.service.ts` |
| A super admin changing their password needs an extra email OTP (two-step) | `auth.service.ts` |
| Rate limiting: 60/min globally, 5/min on login, reset, invitation, resend and password routes | `core.module.ts`, `auth.controller.ts` |
| A forced password change blocks all routes until it is done | `authentication.guard.ts` |
| Wrong role → 404, and a trip or driver the user may not see → 404 | `roles.guard.ts`, `trips.service.ts`, `trip-map.service.ts` |
| Missing permission → 403; nobody but the super admin can grant or remove a permission they do not hold | `permissions.guard.ts`, `organizations.service.ts` |
| Deactivating a user rotates their security stamp and revokes every refresh token in one transaction | `auth.service.ts` |
| Strict Zod objects reject unknown fields | most DTOs (`z.strictObject`) |
| Email jobs are deleted from Redis once sent, so OTPs and links do not linger | `mail.constant.ts` |

The known security gaps are listed in [Project status → Security](#p1--security-gaps).

---

## 6. API reference

Interactive docs: **`http://localhost:3000/api`** (Swagger UI; use the *Authorize* button with an access token).

Legend for the Access column:
- **Public**: no token needed.
- **User**: any logged-in user.
- A role name means only that role (super admins pass every role check).
- A permission name in `code` (e.g. `drivers_manage`) means the user must hold it (owners hold all of their type's).
- ⚠️ marks a route with a known access problem (see the roadmap).

### Auth — `/auth`

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/login` | Public, 5/min | Log in with username and password. Returns tokens and the user, or `passwordChangeRequired` with a `passwordChangeToken`. |
| POST | `/auth/refresh` | Public | Exchange a refresh token for a new token pair (single use) |
| POST | `/auth/forced-change-password` | Public, 5/min | Set a new password using the `passwordChangeToken`. Returns tokens and the user. |
| POST | `/auth/accept-invitation` | Public, 5/min | Activate an invited account with the emailed token |
| POST | `/auth/forgot-password` | Public, 5/min | Email a reset OTP to the account with this username (at most one per 60 seconds) |
| POST | `/auth/reset-password/validate` | Public, 5/min | Check a reset OTP without using it up |
| POST | `/auth/reset-password` | Public, 5/min | Reset with username, OTP and new password. Ends all sessions. |
| PATCH | `/auth/change-password` | User, 5/min | Change your own password. Super admins call it twice: once without `otp` to receive one by email, then with it. |
| POST | `/auth/logout` | User | End the current session (204) |
| GET | `/auth/me` | User | The logged-in user |
| POST | `/auth/invite` | `super_admin` | Invite a user with any role into any organization |
| DELETE | `/auth/users/:id/sessions` | `super_admin` | Log a user out of every device |
| PATCH | `/auth/users/:id/deactivate` | `super_admin` | Deactivate a user: logs them out everywhere and blocks login (400 on yourself, 404 for a super admin) |
| PATCH | `/auth/users/:id/activate` | `super_admin` | Reactivate a deactivated user |

### Users — `/users`

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| PATCH | `/users/change/full-name` | User | Change the name shown to evaluators and in reports |
| POST | `/users/me/deletion-request` | User | Record a request to delete the account (the first date is kept) |
| GET | `/users/me/organizations` | User | The organization id of the logged-in user (returned raw) |
| GET | `/users/getAllUsers?role=` | `super_admin` | List users, optionally filtered by role (not paginated) |

### Organizations — `/organizations`

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/organizations/getAllOrganizations` | `super_admin` | List organizations, sorted by name |
| POST | `/organizations/createOrganization` | `super_admin` | Create an organization and invite its owner. 409 if the type already has this name. |
| PUT | `/organizations/:organizationId/owner` | `super_admin` | Give the organization a new owner `{ fullName, email }`. 409 if they already own it; 422 for a driver or a deactivated employee. |
| POST | `/organizations/:organizationId/employees` | `super_admin`, owners | Invite an employee with `permissions[]`. Owners only into their own organization (404 otherwise); 403 when granting more than you hold. The role depends on the organization type. |
| GET | `/organizations/me` | User | The logged-in user's organization: id, name, type, settings |
| PATCH | `/organizations/me/settings` | `settings_manage` | Set `passThreshold` and `speedLimitKmh` |
| GET | `/organizations/me/employees` | `employees_manage` | Employees by name, with status and permissions |
| PUT | `/organizations/me/employees/:employeeId/permissions` | `employees_manage` | Replace an employee's permissions. Takes effect on their next request. |
| POST | `/organizations/me/employees/:employeeId/invitation` | `employees_manage`, 5/min | Resend the activation email (409 if already activated) |
| GET | `/organizations/me/drivers` | `drivers_manage` | The driver registry, by name: each driver with their instructor (schools) or managers (fleets), license date and hazmat qualification. 403 for insurers. |
| POST | `/organizations/me/drivers` | `drivers_manage` | Register a driver `{ name, email, instructorId?, managerIds? }` and email a setup link. 409 if the email is taken; 422 for a supervisor who is not found, is deactivated, or is given in the wrong organization type. |
| PATCH | `/organizations/me/drivers/:driverId` | `drivers_manage` | Set `licenseExpiresOn` and `hazmatQualified` |
| POST | `/organizations/me/drivers/:driverId/invitation` | `drivers_manage`, 5/min | Resend the setup email (409 if already activated) |
| GET | `/organizations/me/instructors` | `drivers_manage` | Active instructors a trainee can be assigned to (driving schools only) |

### Supervision — `/supervisions`

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/supervisions` | owners | Assign `{ supervisorId, driverId }` in the owner's organization. Schools replace the trainee's instructor; fleets add a manager (409 if already assigned). |
| DELETE | `/supervisions/:driverId?supervisorId=` | owners | Remove that supervisor's assignment, or all of the driver's assignments without `supervisorId` |

### Vehicles — `/vehicles`

School and fleet staff only; drivers and insurers get a 404.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/vehicles?status=` | school and fleet staff | The organization's vehicles, by label |
| GET | `/vehicles/:vehicleId` | school and fleet staff | One vehicle |
| POST | `/vehicles` | `vehicles_manage` | Add a vehicle (always `active`). 409 if the label or plate is taken. |
| PATCH | `/vehicles/:vehicleId` | `vehicles_manage` | Change the fields sent; `null` clears one. Set `status: "retired"` instead of deleting. |

### Trip planning — `/trips`

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/trips` | `trips_manage` | Plan a trip `{ driverId, vehicleId, startedAt, cargo? }`. 422 with every reason if it is not allowed (see [3.6](#36-vehicles-and-trip-planning)). |
| PATCH | `/trips/:tripId` | `trips_manage` | Change a planned trip; the whole trip is checked again |
| DELETE | `/trips/:tripId` | `trips_manage` | Cancel (delete) a planned trip |

### Event review and disputes — `/events`

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| PATCH | `/events/:id/review` | `evaluations_manage` **or** `incidents_manage` | Body `{ status: "confirmed" \| "false_positive", comment?, action?, reply? }`. `action` only for a confirmed event; `reply` only when a dispute is open (422). The event's trip must be visible to the reviewer (404 otherwise). The trip's `score` and `eventsCount` are recomputed in the same transaction. |
| POST | `/events/:id/dispute` | `driver` | Object to one of your own events `{ comment }`, once (409 if already disputed or dismissed) |

### Evaluations

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/trips/:tripId/decision` | anyone who can see the trip | Score, pass threshold, `meetsStandard` and the decision, if there is one |
| PATCH | `/trips/:tripId/decision` | `evaluations_manage` | Pass or fail a completed trip `{ result: "pass" \| "fail", notes? }` |
| GET | `/drivers/:driverId/evaluations?page&limit` | anyone who can see the driver | Evaluated trips, newest decision first, with pass / fail totals |

### Staff lists and driver dashboards — `/trips`, `/incidents`, `/drivers`

These routes serve both drivers and staff. Staff need `trips_view` (except for `GET /drivers`) and only get the drivers in their [driver scope](#35-permissions-and-driver-scope); drivers only get themselves. `:driverId` is a driver id, or `me` for the logged-in driver. Insurance roles get a 404.

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/drivers` | The drivers a staff member can see, by name (not for drivers) |
| GET | `/trips?driverId&vehicleId&status&eventType&from&to&include=incidents&sort&page&limit` | Trips across the scope, each with the driver's name. `sort` is `startedAt` or `score`, with `-` for descending (default `-startedAt`). |
| GET | `/incidents?driverId&vehicleId&tripId&reviewStatus&disputed=true&sinceDays&severity&page&limit` | Incidents across the scope, most points first, with counts per type. `reviewStatus=pending` gives the ones waiting for a review. |
| GET | `/drivers/:driverId/totals` | The same data as `/trips/totals` |
| GET | `/drivers/:driverId/trips` | The same as `/trips/filteredTrips` |
| GET | `/drivers/:driverId/progress` | The same as `/trips/progressDetails` |
| GET | `/drivers/:driverId/score-history` | The same as `/trips/progressGraph` |
| GET | `/drivers/:driverId/incidents` | The same as `/incidents/overview` |

### Fleet — `/fleet`

Fleet staff with `trips_view`. Every route takes `?days=` (1–365, default 30).

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/fleet/overview` | Drivers, vehicles, driving totals, average score and its change from the period before, high-risk drivers |
| GET | `/fleet/drivers` | Drivers ranked by incidents per 100 km, fewest first |
| GET | `/fleet/vehicles` | Each vehicle's trips, distance, incidents and last trip |

### Defects

Fleet companies only: trainees get a 403, school staff a 404.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/trips/:tripId/defects` | anyone in the fleet who can see the trip | Report a problem with the trip's vehicle `{ area, note }`. 422 if the trip has no registered vehicle. |
| GET | `/defects?open&vehicleId&page&limit` | fleet drivers and staff | Reports, newest first (see [3.8](#38-fleet-figures-and-defects-fleet-companies) for who sees which) |
| PATCH | `/defects/:defectId` | `vehicles_manage` | Close a report `{ outcome, reply? }` (409 if already closed) |

### The driver's own dashboard — `/trips`, `/incidents`

These routes always use the **logged-in driver** (no `:driverId` in the path) and need the `driver` role. The exceptions are `tripStatistics`, `incidentAnalysis` and `telemetry`, which staff can also open for a trip in their driver scope.

| Page | Method | Path | Returns |
| --- | --- | --- | --- |
| Main dashboard | GET | `/trips/totals` | Completed trips, distance, driving time, last trip score and its difference from the last-5 average |
| Main dashboard | GET | `/incidents/overview?sinceDays=60&limit=5` | The 5 costliest incidents in the last 60 days (`data.incidents`) |
| Trips list | GET | `/trips/filteredTrips?status&eventType&from&to&page&limit` | Filtered, paginated trips (newest first) with their incidents |
| Trip report | GET | `/trips/tripStatistics/:tripId` | Start time, vehicle, driver name, duration, distance, average and top speed, events, score, risk |
| Trip report | GET | `/trips/incidentAnalysis/:tripId` | Count and total points lost per type (0 for types that did not happen; dismissed events excluded) |
| Trip report | GET | `/trips/:tripId/telemetry` | `speeds`, `accelerations` and `steerings` over time |
| Trip report | GET | `/incidents/overview?tripId=:tripId&limit=5` | The trip's incidents, most points deducted first (`data.incidents`). Another driver's trip returns an empty result. |
| My progress | GET | `/trips/progressDetails` | Recent average, change since start, long-term average, best trip |
| My progress | GET | `/trips/progressGraph` | Score history (date, score) |
| My progress | GET | `/incidents/overview?limit=1` | Where points are lost and the event mix: count and points lost per type, all time (`data.byType`) |
| Car widget, major events | GET | `/incidents/overview?sinceDays=21&severity=2,3&limit=5` | Major events of the last 3 weeks: counts per type (`data.byType`) and the costliest ones (`data.incidents`) |

#### `GET /incidents/overview`

| Query parameter | Type | Default | Meaning |
| --- | --- | --- | --- |
| `tripId` | ObjectId | — | Only this trip's incidents |
| `sinceDays` | integer 1–365 | all time | Only incidents from the last N days |
| `severity` | comma-separated `1` (low), `2` (medium), `3` (high) | all | e.g. `2,3` |
| `limit` | integer 1–50 | `5` | How many incidents to return in `incidents`. `total` and `byType` always count **all** matching incidents. |

```json
{
  "message": "Incidents",
  "data": {
    "incidents": [
      { "id": "…", "tripId": "…", "type": "speeding", "severity": 3, "occurredAt": "2026-10-16T03:43:58.342Z",
        "location": { "latitude": 30.05, "longitude": 31.24 }, "speedKmh": 101, "clipUrl": null, "pointsDeducted": 13.9,
        "reviewStatus": "pending", "action": null, "dispute": null }
    ],
    "total": 30,
    "byType": [{ "type": "speeding", "count": 6, "pointsLost": 25.1 }]
  }
}
```

`incidents` is sorted by `pointsDeducted` (newest first on ties); `byType` is sorted by `pointsLost`.

### Trip map — `/trips/:tripId/...`

These routes are open to any logged-in user, with the visibility rules from [3.3](#33-trip-map): drivers see their own trips, staff with `trips_view` the trips of drivers in their scope.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/trips/:tripId/map?maxPoints` | Everything in one call: trip summary, route, segments, incident markers, the two timeline rows, metadata |
| GET | `/trips/:tripId/route?from&to&maxPoints` | The route only, optionally for a time window |
| GET | `/trips/:tripId/incidents?eventType&severity` | Incident markers only, optionally filtered |

### Reports and AI

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/reports/downloadReport?language=en\|ar` | `driver` | The driver's performance report as a PDF (shown inline). Its per-type incident table comes from the same query as `/incidents/overview`. |
| GET | `/reports/drivers/:driverId?language=en\|ar` | `trips_view`, or the driver | The same report for a driver in your scope, or `me` |
| GET | `/fast-api/health-check` | Public | Checks that the FastAPI service is up (calls FastAPI `GET /health/health-check`) |
| GET | `/fast-api/coachingTips` | `driver` | Proxied from FastAPI `/coach/coachingTips` |
| GET | `/fast-api/whatWentWell` | `driver` | Proxied from `/coach/whatWentWell` |
| GET | `/fast-api/whatToImprove` | `driver` | Proxied from `/coach/whatToImprove` |
| GET | `/fast-api/recommendations` | `driver` | Proxied from `/coach/recommendations` |

### WebSocket (Socket.IO) — notifications

The gateway uses the default namespace on the same port as the API. Connect with the access token:

```ts
import { io } from 'socket.io-client';
const socket = io('http://localhost:3000', { auth: { token: `Bearer ${accessToken}` } });

socket.emit('findAllUnreadUserNotifications', null, (response) => console.log(response));
```

| Event (client → server) | Payload | Answer |
| --- | --- | --- |
| `findAllUserNotifications` | — | All the user's notifications, newest first |
| `findAllUnreadUserNotifications` | — | Unread notifications |
| `markNotificationAsRead` | notification id | The updated notification, or `null` if it was already read or is not yours |
| `markAllNotificationsAsReadForUser` | — | Update result |
| `createNotification` | `{ recipient, type, trip?, incident?, params? }` | The created notification (⚠️ callable by any client; see the roadmap) |

---

## 7. Getting started

### 7.1 Prerequisites

- **Bun** 1.x (package manager and script runner) and **Node.js 24**
- **MongoDB 8 running as a replica set.** The code uses multi-document transactions (creating an organization or changing its owner, password changes, logging out everywhere, event review, closing a defect), and a standalone `mongod` rejects them. MongoDB Atlas is a replica set already.
- **Redis** 6 or newer
- A **Gmail account with an App Password**, used to send invitations and OTPs
- The **FastAPI AI service**. `FASTAPI_URL` must be set for the app to start, but only the `/fast-api/*` routes and the PDF recommendations call it.

A single-node replica set for local development:

```bash
docker run -d --name sahi-mongo -p 27017:27017 mongo:8 --replSet rs0
docker exec sahi-mongo mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'localhost:27017'}]})"
docker run -d --name sahi-redis -p 6379:6379 redis:8-alpine
```

### 7.2 Environment variables

The app checks these at startup (`src/config/validations/config.validation.ts`) and refuses to start if a required one is missing.

> ⚠️ `.env.example` is **out of date**. It uses `CLOUD_NAME`, `API_KEY`, `API_SECRET`, `EMAIL_USER` and `EMAIL_PASSWORD`, which the code does not read, and it lacks `OTP_SECRET`, `APP_CLIENT_URL`, `FASTAPI_URL` and `SERVICE_TOKEN`. Use the table below.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | no | `3000` | HTTP port |
| `DB_URL` | **yes** | — | MongoDB connection string (must point at a replica set) |
| `REDIS_HOST` | **yes** | — | Redis host (cache and BullMQ) |
| `REDIS_PORT` | no | `6379` | Redis port |
| `JWT_SECRET` | **yes** | — | HS256 signing key (use a long random string) |
| `JWT_ACCESS_TOKEN_TTL_MINUTES` | no | `15` | Access token lifetime |
| `JWT_REFRESH_TOKEN_TTL_DAYS` | no | `7` | Refresh token lifetime |
| `OTP_SECRET` | **yes** | — | HMAC key for stored OTPs |
| `OTP_EXPIRY_MINUTES` | no | `5` | OTP lifetime |
| `MAILER_USERNAME` | **yes** | — | Gmail address used to send emails |
| `MAILER_PASSWORD` | **yes** | — | Gmail App Password |
| `APP_CLIENT_URL` | **yes** | — | Frontend base URL, used to build activation links |
| `FASTAPI_URL` | **yes** | — | Base URL of the FastAPI AI service |
| `SERVICE_TOKEN` | **yes** | — | Shared secret sent to FastAPI as `X-Service-Token` |
| `CLOUDINARY_CLOUD_NAME` | **yes** | — | Required at startup, but not used by any code yet |
| `CLOUDINARY_API_KEY` | **yes** | — | Same as above |
| `CLOUDINARY_API_SECRET` | **yes** | — | Same as above |

A working local `.env`:

```dotenv
PORT=3000
DB_URL=mongodb://localhost:27017/Sahi?directConnection=true
REDIS_HOST=localhost
REDIS_PORT=6379

JWT_SECRET=replace-with-output-of-openssl-rand-base64-64
OTP_SECRET=replace-with-another-long-random-string

MAILER_USERNAME=your_email@gmail.com
MAILER_PASSWORD=your_gmail_app_password

APP_CLIENT_URL=http://localhost:5173
FASTAPI_URL=http://localhost:8000
SERVICE_TOKEN=shared-secret-with-the-fastapi-service

CLOUDINARY_CLOUD_NAME=placeholder
CLOUDINARY_API_KEY=placeholder
CLOUDINARY_API_SECRET=placeholder
```

### 7.3 Run

```bash
bun install
bun run r            # development: clears the console and runs nest start --watch
# or
bun run start        # run once without watching
bun run build && bun run start:prod   # production build (dist/main.js)
```

Then open **http://localhost:3000/api**.

### 7.4 Seed data

All seed scripts run through the Nest build (`nest build && node dist/...`), not `bun file.ts`, because Bun's loader breaks on the decorator metadata of the Mongoose models.

```bash
# 1. The first super admin (the other seeds do not create one). Does nothing if one already exists.
bun run seed:super-admin <username> <email> <password> "<Full Name>"

# 2. Demo data: one driving school + one fleet company with their owners, 2 instructors, 2 fleet analysts,
#    8 drivers (half trainees, half fleet drivers) with supervisions, one vehicle per driver,
#    3–6 completed trips + 1 planned trip per driver, 0–8 incidents per completed trip
bun run seed           # add (refuses to start if the seeded data is already there)
bun run seed:fresh     # replace the previously seeded data

# 3. Organization test data: one organization of each type with owner, employees (with permissions),
#    drivers and supervisions, then prints what the organization virtuals and supervisions return
#    next to the expected counts
bun run seed:organizations
bun run seed:organizations:fresh

# 4. Extra mock incidents on trips that already exist; recalculates each touched trip's eventsCount and score
bun run seed:incidents                                # every completed trip
bun run seed:incidents -- --trip=T-90001              # one trip
bun run seed:incidents -- --driver=driver1            # one driver's trips (by username)
bun run seed:incidents -- --count=5 --seed=7          # exactly 5 per trip, repeatable

# 5. One time, for trips from before vehicles existed: adds their vehicles and links them. Deletes nothing
bun run seed:link-vehicles

# 6. Read-only check of every reference in the database (seeded and real data)
bun run seed:verify
```

How the seeds work (shared steps in `src/database/seed/seed-kit.ts`):

- **Deterministic:** every id is derived up front from a stable key, so a run gives the same ids and data every time.
- **All or nothing:** each seed runs in **one transaction**, and every seeded reference is checked (`integrity.ts`) before it commits. A broken reference rolls everything back. This needs MongoDB as a replica set.
- **Safe re-runs:** without `--fresh`, a seed refuses to start when its data is already there. `--fresh` removes only seeded data (the `@sdems.dev` / `@orgs.sdems.dev` email domains and seeded trip codes `T-9xxxx`) together with everything that points at it.
- **Production:** seeding refuses to run when `NODE_ENV=production`, except `seed:super-admin` and the read-only `seed:verify`.
- `seed:verify` lists each broken reference with up to 5 sample ids and exits with code 1 if any are found.

Seeded accounts have the password **`Password123!`** and these usernames:
- Demo seed: `seed-school-owner`, `seed-fleet-owner`, `instructor1`–`2`, `analyst1`–`2`, `driver1`–`8` (odd numbers are trainees, even numbers fleet drivers)
- Organizations seed: `school-owner`, `fleet-owner`, `insurance-owner`, `school-employee1`–`2`, `fleet-employee1`–`2`, `insurance-employee1`–`2`, `school-driver1`–`4`, `fleet-driver1`–`4`

Supervision and permissions in the demo seed, so both kinds of driver scope can be tested:
- Each trainee has exactly one instructor (exclusive); fleet drivers are shared out between the analysts in turn.
- `instructor1`: `drivers_view`, `trips_manage`, `evaluations_manage` → sees **every** school driver. `instructor2`: `trips_view`, `evaluations_manage` → sees only **assigned** trainees.
- `analyst1`: `drivers_view`, `trips_manage`, `incidents_manage` → sees every fleet driver. `analyst2`: `trips_view` → only assigned drivers.
- The seeds also sync the `supervisions` indexes (dropping the old non-unique `driver_1` index), and `seed:verify` checks supervisions too.

The seeds do **not** create GPS route points or motion signals. For seeded trips, the trip map route and the speed, acceleration and steering graphs are therefore empty. (`seed:incidents` places incidents on a trip's recorded route when it has one, otherwise near Cairo.)

---

## 8. Scripts, testing and Docker

### Scripts

| Script | What it does |
| --- | --- |
| `bun run r` | Watch mode (`nest start --watch`) after clearing the console |
| `bun run start` / `start:debug` / `start:prod` | Run once / debug + watch / run the built `dist/main` |
| `bun run build` | `nest build` with SWC |
| `bun run lint` | oxlint on `src/` and `test/` |
| `bun run format` | Prettier on `src/` and `test/` |
| `bun run test` / `test:watch` / `test:cov` / `test:debug` | Vitest unit tests (`**/*.spec.ts`) |
| `bun run test:e2e` | Vitest e2e tests (`**/*.e2e-spec.ts`; needs MongoDB and Redis) |
| `bun run seed*` | See [Seed data](#74-seed-data) |

> SWC does not type-check. Run `npx tsc --noEmit --incremental false` to find type errors.

### Tests

Unit tests sit next to the code (`*.spec.ts`), or in the module's `tests/` folder for organizations, supervision and reports. They cover permissions and the driver scope, OTPs, access tokens and token cleanup, organizations (create, employees, change owner), supervision, vehicles and plates, trip planning and its safety rules, trip access, event review, evaluations, fleet figures, defects and the report data.

On 2026-12-27, 27 of the 41 spec files passed (199 of 210 tests). The 14 failing files are out of date rather than signs of a broken feature:

| Failing spec files | Why |
| --- | --- |
| `authentication.guard`, `roles.guard` | They import `test/factories/user.factory`, which does not exist |
| `token.service` | Imports old file paths |
| `refresh-token.service` (1 test) | Its mock lacks `createSession` |
| `fast-api` (2), `incidents` (2), `notifications` (2), `reports.controller`, `reports.service`, `organizations.controller`, `organizations.service` | Nest CLI placeholders ("should be defined") without their dependencies |

> `tsc --noEmit` reports errors only in four spec files (`authentication.guard`, `roles.guard`, `token.service`, `one-time-token.service`). The application code type-checks cleanly.

### Docker

The `Dockerfile` has three stages: Bun builds the app, Bun installs production dependencies only, and the result runs on `node:24-alpine` as a non-root user. It exposes port 3000 and runs `node dist/main.js`.

```bash
docker compose up --build      # api + mongo:8 (replica set rs0) + redis:8-alpine, reads .env
```

The `mongo` service starts with `--replSet rs0 --bind_ip_all` and keeps its data in the `mongo-data` volume. The replica set must be initiated **once** after the first start:

```bash
docker compose exec mongo mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'mongo:27017'}]})"
```

---

## 9. Project status

### Done ✅

**Platform and infrastructure**
- [x] NestJS 12 on Fastify (migrated from Express), SWC builds, path aliases
- [x] Environment variables validated with Zod at startup, with config namespaces (`ConfigNames`)
- [x] Swagger UI generated from the Zod request and response schemas, with persisted authorization
- [x] MongoDB with `TransactionService` (AsyncLocalStorage; nested calls join the outer transaction)
- [x] Redis `CacheService` with second-based TTLs and an atomic single-use `take()`
- [x] BullMQ mail queue with 3 retries and exponential backoff; jobs are deleted after sending
- [x] Global rate limiting, global validation pipe, cron scheduler
- [x] Multi-stage Dockerfile, docker-compose, oxlint, Prettier, Vitest

**Authentication and accounts**
- [x] Invitation-only onboarding with an emailed activation link (8 h, single use)
- [x] Login with constant-time behaviour, forced password change flow
- [x] JWT access tokens plus rotating, hashed, single-use refresh tokens, with expired-token cleanup (TTL index + daily cron)
- [x] Logout (Redis blocklist) and log out everywhere (security stamp rotation)
- [x] Forgot / reset password with HMAC-stored 6-digit OTPs (5 attempts, single use, 60-second resend cooldown); checking the code first does not use it up
- [x] Change password; super admins also need an email OTP
- [x] Global authentication and role guards, `@Public()`, `@AllowedRoles()`, `@CurrentUser()`, `@CurrentSession()`
- [x] Permission system in its own `access` module: `Permission` enum, per-organization-type offer, implied permissions, `PermissionsGuard` + `@RequiredPermissions()`
- [x] Deactivate / reactivate users (super admin); the username is included in the invitation email

**Users, organizations, supervision**
- [x] Update full name, request account deletion, own organization, list users by role (super admin)
- [x] Create an organization and invite its owner in one transaction (role from the organization type); names unique per type
- [x] Change an organization's owner (super admin)
- [x] Invite employees with permissions; owners only into their own organization and never beyond their own permissions
- [x] List employees, edit their permissions, resend invitations to employees and drivers
- [x] Organization profile and settings (`passThreshold`, `speedLimitKmh`)
- [x] Driver registry: list and register drivers, with an optional instructor or managers; license date and hazmat qualification; instructor picker
- [x] Supervision: assign / unassign drivers to supervisors (one instructor per trainee, several managers per fleet driver)
- [x] `DriverScope`: drivers see themselves, staff with `drivers_view` see the organization, other staff their assigned drivers
- [x] `getAllUsers` and `getAllOrganizations` restricted to the super admin

**Staff: schools and fleets**
- [x] Trips and incidents across the driver scope, with filters, sorting and pagination
- [x] Any visible driver's dashboard, progress, evaluations and PDF report
- [x] Vehicles with Egyptian plates, papers, load and hazmat details
- [x] Trip planning with cargo and safety rules; change and cancel
- [x] Pass / fail evaluations against the school's threshold
- [x] Event review with an action, and driver disputes
- [x] Fleet overview, driver ranking and vehicle use
- [x] Defect reports for fleet vehicles

**Driver experience**
- [x] Main dashboard: totals, last trip score difference, most significant events
- [x] One incidents endpoint (`/incidents/overview`) for every incident widget: costliest incidents plus total and per-type counts for the same filters, in one query
- [x] Trips list with status, event type and date filters and pagination
- [x] Trip report: statistics, incident analysis, telemetry (speed, acceleration, steering)
- [x] Driver routes use the logged-in user's id instead of a `:driverId` path parameter; trip routes check the driver scope
- [x] My progress: recent average, change since start, long-term average, best trip, score graph, where points are lost, event mix
- [x] Trip map: speed-coloured route, segments, downsampling that keeps colour changes, streamed points, incident markers, two-row timeline, scope-based visibility
- [x] Event review: confirm or dismiss as false positive, with the trip re-scored in the same transaction
- [x] Driver performance report as a PDF in English and Arabic (RTL)
- [x] Coaching endpoints proxied from the FastAPI service with a service token

**Notifications**
- [x] Notification model (localized `params`, read state per recipient) and indexes
- [x] Socket.IO gateway authenticated with the same JWT guard: list, unread, mark one or all as read

**Data and tests**
- [x] Deterministic, transactional seed scripts (demo data, organizations, extra incidents, super admin) with reference checks before commit, and a read-only `seed:verify`
- [x] Seeds create supervisions, vehicles and employees with different permission sets, and check them before commit
- [x] Unit tests for the access rules and every school and fleet feature (see [Tests](#tests))
- [x] `docker-compose.yml` starts MongoDB as a replica set

### What's left

#### P0 — Broken or blocking

- [ ] **Fix `.env.example`** so it matches the variables in [7.2](#72-environment-variables). Today, an `.env` copied from it fails startup validation.
- [ ] **Existing data from before the latest model changes.** `gender` is now lowercase (`male` / `female`), incident `severity` is a number (1–3), and incidents now require `organization`. Older documents fail validation the next time they are saved; migrate any database that has them (`seed:fresh` fixes seeded data). Trips from before vehicles existed need `seed:link-vehicles` once. The unique index on organization names cannot be built while two organizations of the same type share a name.
- [ ] **Make the test suite green** (fix or delete the out-of-date specs listed in [Tests](#tests)), then add a CI workflow (`.github/workflows/` is empty) that runs lint, `tsc --noEmit` and the tests.

#### P1 — Security gaps

- [ ] **Remove the super admin bypass in `RolesGuard` before release.** It is kept on purpose for testing today.
- [ ] `GET /organizations/me` has no role or permission check; it is harmless (own organization only) but should be decided explicitly.
- [ ] The `createNotification` socket event lets any client create notifications for any user. Notifications should only be created inside the server.
- [ ] Revoke the whole session when a used refresh token is presented again (replay detection). The Swagger text says this happens, but the code only rejects the token.
- [ ] Send invitation emails **after** the transaction commits. Today `createOrganization` and `changeOwner` queue the email inside the transaction. If the transaction aborts or retries, the invitee gets a link to an account that does not exist, or several emails.
- [ ] Enable CORS for the frontend origin (`app.enableCors`). No CORS is configured yet.

#### P2 — Missing core features

- [ ] **Trip ingestion.** Agreed design: the driver starts the trip from the web app, which gets a token for that trip only and passes it to the in-vehicle unit (Raspberry Pi 4). The unit saves to its SD card first, then uploads readings and clips straight to the API, which takes the driver from the token. Starting a trip must run the same safety rules as planning it. The unique `{trip, recordedAt}` index already prevents duplicate GPS points.
- [ ] **Trip processing.** Run the AI model on the uploaded data, create the incidents, compute `durationSeconds`, `distanceKm`, average and top speed, `eventsCount` and `score`, and move the trip to `completed` or `failed` (event review already re-scores, using the same rule).
- [ ] **Use the SRS §8.4 long-term score.** `longTermScore()` exists but the endpoints use a plain average.
- [ ] **Notification events.** Emit `TRIP_COMPLETED_EVENT` (declared in `trip-events.ts` but never emitted or listened to) and create `trip_report_ready` and `high_risk_event` notifications for the driver and their instructor.
- [ ] **Real-time push.** Join each socket to a per-user room and `emit` new notifications. The gateway only answers requests today.
- [ ] **Cloudinary event clips.** Add the SDK, upload clips, store `clipUrl` and `clipPublicId`, and add a scheduled job that deletes clips after 90 days. The config is required at startup but no code uses it.
- [ ] **Account deletion.** A request is recorded, but no admin endpoint or scheduled job deletes the account and its data.
- [ ] **Insurance features.** Driver consent first, then assessments, policies and claims. `claims_manage` can be granted but has no endpoints.
- [ ] **Fleet features that need real trips:** driving-hour limits, ending a trip automatically when parked, unplanned drives and live alerts.
- [ ] Paginate `getAllUsers` and `getAllOrganizations`.
- [ ] `/auth/login` and `/auth/me` return the role but not the user's permissions or organization, so a client cannot tell from them which actions an employee may use.
- [ ] An endpoint to change the user's `language`. It is stored and used by the in-vehicle unit's voice prompts, but nothing can update it.
- [ ] **Privacy and data sharing between organizations.** The consent module was removed; only the unused `ConsentScope` enum is left.
- [ ] **FastAPI coaching with context.** Send the driver or trip to `/coach/*`. FastAPI's `/coach/recommendations` is still a placeholder, so the PDF shows "No recommendations available".
- [ ] Seed GPS route points and motion signals so the trip map and graphs show data in development.

#### Tech debt and cleanup

- [ ] Use one response shape everywhere: `{ message, data }`. Organization and user routes return `{ success, data }`, `/users/me/organizations` returns a raw value, and `progressDetails` nests a `{ message, data }` inside `data` and returns raw aggregate arrays.
- [ ] `/trips/incidentAnalysis/:tripId` overlaps with `/incidents/overview?tripId=` (`data.byType`). Keep one.
- [ ] Use REST-style route names. Mixed styles today: `/getAllUsers`, `/createOrganization`, `/filteredTrips`, `/tripStatistics/:id`, `/change/full-name` next to `/totals`, `/me/drivers` and `/:tripId/map`.
- [ ] `EvaluationsService` injects the `Trip` and `Organization` models directly instead of going through repositories, and `SupervisionRepository` is provided by both `AccessModule` and `SupervisionModule`.
- [ ] `AuthService.inviteUser()` returns only a message, so its callers look the new user up again by email. Return the user instead.
- [ ] Remove the query schemas that no controller uses (`telemetryQuerySchema`, `driverStatsQuerySchema`, `scoreHistoryQuerySchema` in `trips-query.dto.ts`).
- [ ] Move the motion signals (`tripSpeeds`, `tripAccelerations`, `steeringWheelAngle`) to their own collection, as was done for route points. Their sub-classes also lack `@Prop` decorators. `tripSpeedLimits` duplicates `speedLimitKmh`.
- [ ] Remove unused dependencies left from the Express setup (`@nestjs/platform-express`, `@types/express`, `bcrypt`), or start using them.
- [ ] Remove dead code: the empty `shared/guards/*.ts` and `shared/repositories/base.repository.ts`, `common/helpers/otp.helper.ts`, the `OTP_TTL` constant, the unused `AppController`, and the unregistered interceptors and filter. Alternatively, register the ones that are wanted (a timeout or logging interceptor).
- [ ] `send-mail.helper.ts` creates a new Nodemailer transport for every email and reads `process.env` directly. Create one transport, configured through `ConfigService`.
- [ ] Set `autoIndex: false` in production and build the indexes during deployment.
- [ ] Add a public health check for the API itself (`GET /` is not served), and update `test/app.e2e-spec.ts`, which still expects "Hello World!".

---

## 10. Conventions for contributors

- **Module layout:** `x.controller.ts` → `x.service.ts` → `x.repository.ts` (extends `BaseRepository<T>`) → `x.model.ts`. Services never inject a Mongoose model. Add `x.factory.ts` to build documents from DTOs, `dtos/` for Zod request schemas (one file per DTO) and `response/` for Zod response schemas (used by Swagger).
- **Validation:** define a Zod schema, export `type XDto = z.infer<typeof xSchema>`, and bind it with `@Body({ schema: xSchema })`, `@Query({ schema })` or `@Param({ schema })`. Prefer `z.strictObject`.
- **Swagger:** document responses with `@ApiResponse({ status, standardSchema: BaseResponseSchema(dataSchema) })`.
- **Auth:** every route is protected by default. Opt out with `@Public()`, restrict by role with `@AllowedRoles([UserRole.X])`, and by permission with `@UseGuards(PermissionsGuard)` + `@RequiredPermissions([Permission.X])`. For driver data, always filter through `AccessService`.
- **Transactions:** wrap multi-document writes in `transactionService.run(async () => { ... })`. Mongoose picks up the session automatically.
- **Nullable measurements:** use `null` for "not measured or not processed yet" and never `0`, so averages stay correct.
- **Commits:** Conventional Commits, e.g. `feat(trips): ...`, `fix(auth): ...`, `refactor(models): ...`.

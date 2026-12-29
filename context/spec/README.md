# Feature specs

Every feature of this API and its status. Features still to build have their own file. Finished ones are
described in [`../../README.md`](../../README.md) (§3 rules, §6 endpoints).

**Status:** Done · Partial · Not started · Blocked · Undecided (needs a team decision to be in scope).

The list was compiled on 2026-12-28 from the README's roadmap and the SRS. **Priorities are proposals**
until the team confirms them.

## To build

| # | Feature | Status | Priority | Depends on |
|---|---|---|---|---|
| [01](01-trip-ingestion.md) | Trip ingestion through the driver's phone | Partial | P0 | |
| [02](02-trip-processing-and-scoring.md) | Trip processing and scoring | Partial | P0 | 01, FastAPI 02–04 |
| [03](03-notifications.md) | Notification events and real-time push | Partial | P1 | 02 |
| [04](04-event-video-clips.md) | Event video clips | Not started | P1 | 01 |
| [05](05-ai-coaching.md) | AI coaching with driver data | Partial | P1 | FastAPI 01 |
| [06](06-security-hardening.md) | Security hardening | Partial | P0 before release | |
| [07](07-test-suite-and-ci.md) | Green test suite and CI (tests done, CI left) | Partial | P0 | |
| [08](08-long-term-score.md) | Long-term driver score | Partial | P2 | |
| [09](09-account-deletion-and-privacy.md) | Account deletion and privacy | Partial | P2 | |
| [10](10-insurance-extras.md) | Insurance extras | Not started | P3 | 03 |
| [11](11-fleet-live-features.md) | Fleet features that need real trips | Not started | P3 | 01, 02 |
| [12](12-frontend-contract-alignment.md) | Frontend contract alignment | Not started | P1 | |
| [13](13-operations-and-cleanup.md) | Operations and cleanup | Partial | P2 | |
| [14](14-independent-drivers.md) | Independent drivers and phone rides | Done, needs real drives | P0 | FastAPI 02, 03 |

## Done

| Area | Features |
|---|---|
| Platform | Env validation, Swagger, transactions with after-commit work, Redis cache, mail queue, rate limiting, private uploads, Docker |
| Accounts | Invitations, login, refresh, logout, logout everywhere, password reset by OTP, forced password change, deactivate and reactivate |
| Access | Permissions per organization type, driver scope |
| Organizations | Create with owner, change owner, employees, settings, driver registry, supervision |
| Vehicles and planning | Egyptian plates, papers, cargo, safety rules, change and cancel |
| Reviews | Event review with re-scoring, driver disputes, pass / fail evaluations |
| Driver experience | Dashboard, trips list, trip report, telemetry, trip map, progress |
| Reports | Driver performance PDF in English and Arabic |
| Fleet | Overview, driver ranking, vehicle use, defect reports |
| Insurance | Clients, terms, trips, facts-only report, price, one-year policy, claims with evidence, overview |
| Data | Deterministic seeds and `seed:verify` |

## In the SRS, not on the roadmap

Undecided. Bring one into scope by writing its spec.

| Feature | SRS | SRS priority |
|---|---|---|
| Devices: registration, credentials, heartbeat | FR-COM-10, FR-WEB-15, FR-OPS-03 | Must / Should |
| Versioned scoring parameters | FR-SCR-10, FR-WEB-16 | Must / Should |
| PDF report per trip (today's PDF covers all of a driver's trips) | FR-RPT-01, FR-RPT-02 | Must |
| Audit log | FR-AUT-11 | Should |
| Live trip view and live score | FR-WEB-18, FR-SCR-05 | Should |
| Reassign a trip's driver | FR-TRP-02 | Should |
| Report sharing by expiring link | FR-RPT-06 | Should |
| Weekly or monthly summary reports | FR-RPT-08 | Should |
| CSV export | FR-RPT-09 | Could |
| Event hotspot map | FR-TRP-11 | Could |

## Template

```md
# NN Feature name
**Status:** … · **Priority:** … · **Requirements:** …
## Goal            one or two sentences
## Today           what exists, with file paths
## Scope           checklist of what to build
## Rules           behaviour that must hold
## Open questions  decisions only the team can make
## Done when       checks that prove it works
```

When a status changes, update the spec file, this table and [`../progress-tracker.md`](../progress-tracker.md).

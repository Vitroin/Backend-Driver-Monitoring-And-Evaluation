/**
 * Insurance seed — one demo client in every status, to click through the whole insurance part without the Raspberry Pi
 *
 * Usage (through the Nest build, like seed.ts), after seed:organizations:
 *   bun run seed:insurance          # nest build && node dist/database/scripts/seed-insurance.js
 *   bun run seed:insurance:fresh    # same, with --fresh (puts these clients back to how they started)
 *
 * Adds clients to seed-organizations.ts's insurance company, with their trips (recorded route and incidents included)
 * and claims. The routes are made up, so they don't follow real streets.
 * The clients use that seed's email domain, so seed:organizations:fresh removes them together with their company.
 *
 * Like the other seeds: ids come from stable keys, everything is written in one transaction, and every
 * reference is checked before it commits (see ../seed/seed-kit.ts).
 */

import { faker } from '@faker-js/faker';
import * as argon2 from 'argon2';
import { Types } from 'mongoose';
import { IncidentType, Permission, TripStatus, UserRole } from '@common/enums';
import { egyptDay } from '@common/types';
import { ApplicantActivityKind, ApplicantStage } from '@modules/insurance/models/applicant.model';
import { AssessmentKind, AssessmentStatus } from '@modules/insurance/models/assessment.model';
import { AccidentSeverity, ClaimActivityKind, ClaimFinding, ClaimStatus } from '@modules/insurance/models/claim.model';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { roundToOneDecimal } from '@modules/trips/helpers/trip-scoring';
import {
  assertCanSeed,
  assertUsernamesFree,
  bootstrap,
  fallbackLocation,
  mkUser,
  pickPointsDeducted,
  pickSeverity,
  runSeedTransaction,
  scoreFor,
  seededId,
  seedFaker,
  type SeedModels,
  type SeedScope,
} from '../seed/seed-kit';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const CONFIG = {
  organization: 'Org Seed Insurance Company', // from seed-organizations.ts
  emailDomain: 'orgs.sdems.dev',
  defaultPassword: 'Password123!',
  firstTripCode: 80001, // T-80001, ...: clear of real codes (T-10001, ...) and of seed.ts's (T-90000, ...)
  requiredTrips: 5,
  minTripKm: 5,
  secondsBetweenPoints: 10,
  fakerSeed: 77,
};

/** How a client drives: the speed they keep to (km/h), and how many incidents each trip has. */
const CAREFUL = { speed: 42, incidents: { min: 0, max: 1 } };
const NORMAL = { speed: 50, incidents: { min: 1, max: 3 } };
const RISKY = { speed: 68, incidents: { min: 4, max: 7 } };
type Style = typeof CAREFUL;

type DemoClient = {
  username: string;
  car: string;
  stage: ApplicantStage;
  registeredDaysAgo: number; // they accept a day later, then drive one trip a day
  trips: number; // valid ones
  style?: Style;
  badTrips?: boolean; // also one trip that is too short, and one whose recording failed
  premium?: number;
  declineReason?: string;
  claims?: boolean;
};

const CLIENTS: DemoClient[] = [
  {
    username: 'client-invited',
    car: 'Hyundai Elantra 2022, white',
    stage: ApplicantStage.INVITED,
    registeredDaysAgo: 1,
    trips: 0,
  },
  {
    username: 'client-driving',
    car: 'Nissan Sunny 2020, silver',
    stage: ApplicantStage.RECORDING,
    registeredDaysAgo: 8,
    trips: 3,
    style: NORMAL,
    badTrips: true,
  },
  {
    username: 'client-review',
    car: 'Toyota Corolla 2021, black',
    stage: ApplicantStage.UNDER_REVIEW,
    registeredDaysAgo: 9,
    trips: 5,
    style: NORMAL,
  },
  {
    username: 'client-quoted',
    car: 'Kia Sportage 2023, blue',
    stage: ApplicantStage.QUOTED,
    registeredDaysAgo: 12,
    trips: 5,
    style: CAREFUL,
    premium: 12500,
  },
  {
    username: 'client-declined',
    car: 'BMW 320i 2019, red',
    stage: ApplicantStage.DECLINED,
    registeredDaysAgo: 14,
    trips: 5,
    style: RISKY,
    declineReason: 'Too many dangerous events',
  },
  {
    username: 'client-insured',
    car: 'Skoda Octavia 2022, grey',
    stage: ApplicantStage.INSURED,
    registeredDaysAgo: 70,
    trips: 5,
    style: CAREFUL,
    premium: 11000,
    claims: true,
  },
  {
    username: 'client-refused',
    car: 'Fiat Tipo 2021, white',
    stage: ApplicantStage.REFUSED,
    registeredDaysAgo: 6,
    trips: 0,
  },
  {
    username: 'client-withdrawn',
    car: 'Chevrolet Optra 2017, gold',
    stage: ApplicantStage.WITHDRAWN,
    registeredDaysAgo: 11,
    trips: 1,
    style: NORMAL,
  },
];
const ASSESSMENT_STATUS: Partial<Record<ApplicantStage, AssessmentStatus>> = {
  [ApplicantStage.INVITED]: AssessmentStatus.INVITED,
  [ApplicantStage.RECORDING]: AssessmentStatus.RECORDING,
  [ApplicantStage.REFUSED]: AssessmentStatus.REFUSED,
  [ApplicantStage.WITHDRAWN]: AssessmentStatus.WITHDRAWN,
}; // completed for the others

// ---------------------------------------------------------------------------
// Plan: every document, with every id, before anything is written
// ---------------------------------------------------------------------------
type Company = { _id: Types.ObjectId; owner: Types.ObjectId; claimsEmployee: Types.ObjectId; speedLimitKmh: number };

function buildPlan(company: Company, passwordHash: string, today: Date) {
  /** `days` before today, at this hour in UTC: 10 is noon or 1 pm in Egypt, 21 is night. */
  const daysAgo = (days: number, hour = 10) => new Date(today.getTime() - days * 24 * 3600_000 + hour * 3600_000);
  const organization = company._id;
  const data = {
    users: [] as ReturnType<typeof mkUser>[],
    applicants: [] as Record<string, unknown>[],
    assessments: [] as Record<string, unknown>[],
    trips: [] as Record<string, unknown>[],
    routePoints: [] as Record<string, unknown>[],
    incidents: [] as Record<string, unknown>[],
    claims: [] as Record<string, unknown>[],
  };

  for (const demo of CLIENTS) {
    const { username, car, stage, registeredDaysAgo, premium, declineReason } = demo;
    const user = mkUser(UserRole.DRIVER, username, `${username}@${CONFIG.emailDomain}`, organization, passwordHash);
    data.users.push(user);

    const applicantId = seededId(`insurance-applicant:${username}`);
    const assessmentId = seededId(`insurance-assessment:${username}`);
    const hasAccepted = stage !== ApplicantStage.INVITED && stage !== ApplicantStage.REFUSED;
    const status = ASSESSMENT_STATUS[stage] ?? AssessmentStatus.COMPLETED;
    const decidedAt = daysAgo(registeredDaysAgo - 2 - demo.trips);
    data.applicants.push({
      _id: applicantId,
      organization,
      driver: user._id,
      car,
      stage,
      decision:
        premium || declineReason
          ? {
              outcome: premium ? 'QUOTE' : 'DECLINE',
              note: declineReason ?? null,
              decidedAt,
              decidedBy: company.owner,
              assessment: assessmentId,
            }
          : null,
      quote: premium
        ? {
            reference: `Q-${username}`,
            premium,
            currency: 'EGP',
            validUntil: egyptDay(daysAgo(-30)),
            issuedAt: decidedAt,
            assessment: assessmentId,
          }
        : null,
      policy: demo.claims
        ? {
            number: 'P-2026-001',
            startsOn: egyptDay(decidedAt),
            renewsOn: egyptDay(daysAgo(-300)),
            issuedAt: decidedAt,
          }
        : null,
      activity: [
        { at: daysAgo(registeredDaysAgo, 8), kind: ApplicantActivityKind.CREATED, by: company.owner, note: null },
        ...(hasAccepted
          ? [{ at: daysAgo(registeredDaysAgo - 1, 8), kind: ApplicantActivityKind.CONSENTED, by: user._id, note: null }]
          : []),
      ],
      createdAt: daysAgo(registeredDaysAgo, 8),
    });
    data.assessments.push({
      _id: assessmentId,
      organization,
      applicant: applicantId,
      driver: user._id,
      kind: AssessmentKind.INITIAL,
      status,
      requirements: { requiredTrips: CONFIG.requiredTrips, minTripKm: CONFIG.minTripKm },
      consentedAt: hasAccepted ? daysAgo(registeredDaysAgo - 1, 8) : null,
      completedAt: status === AssessmentStatus.COMPLETED ? decidedAt : null,
      createdAt: daysAgo(registeredDaysAgo, 8),
    });

    // One trip a day; the second one at night
    const driveDay = (n: number) => daysAgo(registeredDaysAgo - 1 - n, n === 1 ? 21 : 10);
    for (let n = 0; n < demo.trips; n++) {
      addTrip(driveDay(n), faker.number.int({ min: 12, max: 22 }), demo.style!);
    }
    if (demo.badTrips) {
      addTrip(driveDay(demo.trips), 3, demo.style!); // too short
      data.trips.push({ ...newTrip(driveDay(demo.trips + 1)), status: TripStatus.FAILED });
    }
    if (demo.claims) data.claims.push(...demoClaims(applicantId, user._id));

    function newTrip(startedAt: Date) {
      const code = `T-${CONFIG.firstTripCode + data.trips.length}`;
      return {
        _id: seededId(`trip:${code}`),
        code,
        driver: user._id,
        organization,
        vehicle: car,
        assessment: assessmentId,
        startedAt,
        speedLimitKmh: company.speedLimitKmh,
      };
    }

    function addTrip(startedAt: Date, minutes: number, style: Style) {
      const trip = newTrip(startedAt);
      const { points, distanceKm } = driveRoute(startedAt, minutes, style.speed);
      data.routePoints.push(
        ...points.map((point, i) => ({ _id: seededId(`point:${trip.code}#${i}`), trip: trip._id, ...point })),
      );

      let pointsLost = 0;
      // Each incident at a different moment of the trip
      const moments = faker.helpers.arrayElements(points, style.incidents);
      for (const [i, at] of moments.entries()) {
        const severity = pickSeverity();
        const pointsDeducted = pickPointsDeducted(severity);
        pointsLost += pointsDeducted;
        data.incidents.push({
          _id: seededId(`incident:${trip.code}#${i}`),
          trip: trip._id,
          driver: user._id,
          organization,
          // Speeding exactly where the car really was above the limit
          type:
            at.speedKmh > company.speedLimitKmh ? IncidentType.SPEEDING : faker.helpers.arrayElement(OTHER_INCIDENTS),
          severity,
          occurredAt: at.recordedAt,
          location: { latitude: at.latitude, longitude: at.longitude },
          speedKmh: at.speedKmh,
          pointsDeducted,
        });
      }

      const durationSeconds = minutes * 60;
      data.trips.push({
        ...trip,
        status: TripStatus.COMPLETED,
        durationSeconds,
        distanceKm,
        averageSpeedKmh: roundToOneDecimal(distanceKm / (durationSeconds / 3600)),
        topSpeedKmh: Math.max(...points.map((point) => point.speedKmh)),
        eventsCount: moments.length,
        score: scoreFor(pointsLost),
      });
    }
  }
  return data;

  /** One open claim and one closed. */
  function demoClaims(applicant: Types.ObjectId, driver: Types.ObjectId) {
    const claim = (n: number, days: number, location: string, description: string) => ({
      _id: seededId(`claim:${driver}#${n}`),
      organization,
      reference: `CL-2026-${String(n).padStart(4, '0')}`,
      applicant,
      driver,
      policyNumber: 'P-2026-001',
      occurredAt: daysAgo(days, 15),
      location,
      severity: AccidentSeverity.MINOR,
      thirdParty: true,
      description,
      reportedAt: daysAgo(days, 18),
      reportedBy: driver,
      activity: [{ at: daysAgo(days, 18), kind: ClaimActivityKind.REPORTED, by: driver, note: null }],
    });
    const by = company.claimsEmployee;
    return [
      claim(
        1,
        3,
        'Ring Road, near the Maadi exit',
        'A microbus changed lanes without looking and scratched my left door.',
      ),
      {
        ...claim(
          2,
          30,
          '6 October Bridge, towards Nasr City',
          'I was stopped in traffic and the car behind hit my bumper.',
        ),
        status: ClaimStatus.CLOSED,
        finding: ClaimFinding.NOT_AT_FAULT,
        closedAt: daysAgo(26),
        closedBy: by,
        notes: [{ author: by, at: daysAgo(28), text: 'Called the other driver; he agrees with the report.' }],
      },
    ];
  }
}

const OTHER_INCIDENTS = Object.values(IncidentType).filter((type) => type !== IncidentType.SPEEDING);
const KM_PER_DEGREE = 111.32;

/** A made-up drive that starts near Cairo: the route, and its length, which always fits the speeds. */
function driveRoute(startedAt: Date, minutes: number, usualSpeed: number) {
  let { latitude, longitude } = fallbackLocation(faker);
  let headingDeg = faker.number.int({ min: 0, max: 359 });
  let speedKmh = 20;
  let distanceKm = 0;

  const points: { recordedAt: Date; latitude: number; longitude: number; speedKmh: number; headingDeg: number }[] = [];
  for (let second = 0; second <= minutes * 60; second += CONFIG.secondsBetweenPoints) {
    points.push({
      recordedAt: new Date(startedAt.getTime() + second * 1000),
      latitude,
      longitude,
      speedKmh,
      headingDeg,
    });
    if (second === minutes * 60) break;

    const km = (speedKmh * CONFIG.secondsBetweenPoints) / 3600;
    const heading = (headingDeg * Math.PI) / 180;
    latitude += (km * Math.cos(heading)) / KM_PER_DEGREE;
    longitude += (km * Math.sin(heading)) / (KM_PER_DEGREE * Math.cos((latitude * Math.PI) / 180));
    distanceKm += km;

    // Turn a little, and drift back to the usual speed
    headingDeg = (headingDeg + faker.number.int({ min: -12, max: 12 }) + 360) % 360;
    speedKmh = Math.max(
      0,
      Math.round(speedKmh + (usualSpeed - speedKmh) * 0.3 + faker.number.int({ min: -8, max: 8 })),
    );
  }
  return { points, distanceKm: roundToOneDecimal(distanceKm) };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function findCompany(models: SeedModels): Promise<Company> {
  const company = await models.organization.findOne({
    name: CONFIG.organization,
    organizationType: OrganizationTypes.INSURANCE_COMPANY,
  });
  if (!company?.organizationOwner) throw new Error('Run seed:organizations first: it creates the insurance company.');

  const { _id, organizationOwner: owner, settings } = company;
  const claimsEmployee = await models.user.findOne({ organization: _id, permissions: Permission.CLAIMS_MANAGE }).lean();
  return { _id, owner, claimsEmployee: claimsEmployee?._id ?? owner, speedLimitKmh: settings.speedLimitKmh };
}

/** These clients, with everything they have now, also what was added by hand while testing. */
async function findExisting(models: SeedModels, planned: Types.ObjectId[]): Promise<SeedScope> {
  const users = (await models.user.distinct('_id', { _id: { $in: planned } })) as Types.ObjectId[];
  const [trips, incidents] = (await Promise.all(
    [models.trip, models.incident].map((model) =>
      (model as typeof models.trip).distinct('_id', { driver: { $in: users } }),
    ),
  )) as Types.ObjectId[][];
  return { users, organizations: [], trips, incidents };
}

async function seed() {
  const fresh = process.argv.includes('--fresh');
  const today = seedFaker(CONFIG.fakerSeed);
  const passwordHash = await argon2.hash(CONFIG.defaultPassword);

  const context = await bootstrap();
  const { models } = context;
  try {
    const plan = buildPlan(await findCompany(models), passwordHash, today);
    const ids = (rows: { _id?: unknown }[]) => rows.map((row) => row._id as Types.ObjectId);
    const seeded: SeedScope = {
      users: ids(plan.users),
      organizations: [],
      trips: ids(plan.trips),
      incidents: ids(plan.incidents),
    };
    const existing = await findExisting(models, seeded.users);
    assertCanSeed(existing, fresh);
    await assertUsernamesFree(models, plan.users, existing);

    const { removed } = await runSeedTransaction(context, { fresh, existing, seeded }, async () => {
      // each one points only at records inserted before it
      await models.user.insertMany(plan.users);
      await models.applicant.insertMany(plan.applicants);
      await models.assessment.insertMany(plan.assessments);
      await models.trip.insertMany(plan.trips);
      await models.routePoint.insertMany(plan.routePoints);
      await models.incident.insertMany(plan.incidents);
      await models.claim.insertMany(plan.claims);
    });

    if (removed) {
      console.log('Replaced the previous demo clients:');
      console.table(removed);
    }
    console.table(Object.fromEntries(Object.entries(plan).map(([name, rows]) => [name, rows.length])));
    console.log('Every seeded reference checked: no orphans.');
    // Login is by username, not email
    console.log(`Insurer: insurance-owner. Clients: ${CLIENTS.map((client) => client.username).join(', ')}`);
    console.log(`Password: ${CONFIG.defaultPassword}`);
  } finally {
    await context.app.close();
  }
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });

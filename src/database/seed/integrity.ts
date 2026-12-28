/**
 * Referential integrity checks for every reference in the schema, and the rules that tie them together.
 * Used by every seed before it commits (scoped to what it seeded) and by verify-seed.ts (the whole database).
 *
 *   users.organization            → organizations           (every role but super_admin needs one)
 *   users.permissions             only on employees, and only what the organization type offers
 *   organizations.owner           → users, a member of that organization, with the OWNER_ROLES role
 *   supervisions.organization     → organizations
 *   supervisions.driver           → users: a driver of the supervision's organization
 *   supervisions.supervisor       → users: in that organization, with the EMPLOYEE_ROLES role for its type
 *   supervisions.exclusive        true in driving schools (one instructor per trainee), false elsewhere
 *   trips.driver                  → users: a driver
 *   trips.organization            → organizations: the driver's organization
 *   trips.vehicleId               → vehicles: a vehicle of the trip's organization (null for older trips)
 *   vehicles.organization         → organizations
 *   defects.vehicle / .driver     → vehicles / users: of the defect's organization
 *   insuranceclients.driver       → users: a driver of the client's insurance company; each such driver has one client
 *   insuranceclients.decidedBy    → users of that company; the price, reason and dates fit the client's status
 *   claims.client / .driver       → insuranceclients / users: the client's own account and company
 *   claims.decidedBy, notes.author → users of the claim's company
 *   incidents.trip / .driver      → trips / users: the trip's driver, on a completed trip
 *   incidents.organization        → organizations: the trip's organization
 *   incidents.severity            1, 2 or 3
 *   incidents.review.reviewer     → users of the incident's organization; set whenever the review isn't PENDING
 *   trips.eventsCount / .score    ↔ the trip's incidents that still count (not FALSE_POSITIVE)
 *   trippoints.trip               → trips
 *   notifications.recipient/trip/incident → users / trips / incidents, the incident on that trip
 *   refreshtokens.userId          → users
 */

import type { Model, PipelineStage, Types } from 'mongoose';
import { IncidentSeverity, ReviewStatus, TripStatus, UserRole } from '@common/enums';
import { EMPLOYEE_ROLES, OrganizationTypes, OWNER_ROLES } from '@modules/organizations/organizations.enum';
import { PERMISSIONS_OFFERED } from '@modules/access/permissions';
import { ClaimStatus } from '@modules/insurance/claims/claim.model';
import { ClientStatus } from '@modules/insurance/clients/client.model';
import type { SeedModels, SeedScope } from './seed-kit';

export interface IntegrityProblem {
  check: string;
  level: 'error' | 'warning';
  count: number;
  samples: string[];
}

// Trip scores are stored rounded to one decimal; a smaller difference is rounding, not a mismatch
const SCORE_TOLERANCE = 0.05;

/** $lookup by _id, as one document (missing when nothing matches) instead of an array. */
const lookupOne = (from: string, localField: string, as: string): PipelineStage[] => [
  { $lookup: { from, localField, foreignField: '_id', as } },
  { $set: { [as]: { $first: `$${as}` } } },
];

interface Check {
  check: string;
  level: 'error' | 'warning';
  model: Model<any>;
  pipeline: PipelineStage[];
}

/**
 * Returns every broken reference. With a scope, only the scope's records are checked
 * (what a seed is about to commit); without one, the whole database.
 */
export async function verifyIntegrity(models: SeedModels, scope?: SeedScope): Promise<IntegrityProblem[]> {
  const collections = {
    users: models.user.collection.collectionName,
    organizations: models.organization.collection.collectionName,
    trips: models.trip.collection.collectionName,
    incidents: models.incident.collection.collectionName,
    supervisions: models.supervision.collection.collectionName,
    vehicles: models.vehicle.collection.collectionName,
    insuranceClients: models.insuranceClient.collection.collectionName,
  };
  // With a scope, start from the scope's records only
  const only = (field: string, ids: (s: SeedScope) => Types.ObjectId[]): PipelineStage[] =>
    scope ? [{ $match: { [field]: { $in: ids(scope) } } }] : [];

  // The role a type maps to, read from the organization at `typeField`
  const roleFor = (roles: Record<string, UserRole>, typeField: string) => ({
    $switch: {
      branches: Object.entries(roles).map(([type, role]) => ({ case: { $eq: [typeField, type] }, then: role })),
      default: null,
    },
  });
  const ownerRole = roleFor(OWNER_ROLES, '$organizationType');
  // The permissions a type offers, read from the organization type at `typeField`
  const offeredFor = (typeField: string) => ({
    $switch: {
      branches: Object.entries(PERMISSIONS_OFFERED).map(([type, offered]) => ({
        case: { $eq: [typeField, type] },
        then: [...offered],
      })),
      default: [],
    },
  });

  // A seed's supervisions: those in its organizations or between its users
  const onlySupervisions: PipelineStage[] = scope
    ? [
        {
          $match: {
            $or: [
              { organization: { $in: scope.organizations } },
              { supervisor: { $in: scope.users } },
              { driver: { $in: scope.users } },
            ],
          },
        },
      ]
    : [];

  const checks: Check[] = [
    // ---------------- users ----------------
    {
      check: 'users.organization → organizations',
      level: 'error',
      model: models.user,
      pipeline: [
        ...only('_id', (s) => s.users),
        { $match: { organization: { $ne: null } } },
        ...lookupOne(collections.organizations, 'organization', 'org'),
        { $match: { org: null } },
      ],
    },
    {
      check: 'user without an organization (only super_admin may have none)',
      level: 'error',
      model: models.user,
      pipeline: [...only('_id', (s) => s.users), { $match: { role: { $ne: UserRole.SUPER_ADMIN }, organization: null } }],
    },
    {
      check: 'employee holds a permission its organization type does not offer',
      level: 'error',
      model: models.user,
      pipeline: [
        ...only('_id', (s) => s.users),
        { $match: { role: { $in: Object.values(EMPLOYEE_ROLES) }, 'permissions.0': { $exists: true } } },
        ...lookupOne(collections.organizations, 'organization', 'org'),
        { $match: { $expr: { $not: { $setIsSubset: ['$permissions', offeredFor('$org.organizationType')] } } } },
      ],
    },
    {
      check: 'owner, driver or super admin has stored permissions (theirs come from the role)',
      level: 'warning',
      model: models.user,
      pipeline: [
        ...only('_id', (s) => s.users),
        { $match: { role: { $nin: Object.values(EMPLOYEE_ROLES) }, 'permissions.0': { $exists: true } } },
      ],
    },

    // ---------------- organizations ----------------
    {
      check: 'organization has no owner',
      level: 'warning',
      model: models.organization,
      pipeline: [...only('_id', (s) => s.organizations), { $match: { organizationOwner: null } }],
    },
    {
      check: 'organizations.organizationOwner → users',
      level: 'error',
      model: models.organization,
      pipeline: [
        ...only('_id', (s) => s.organizations),
        { $match: { organizationOwner: { $ne: null } } },
        ...lookupOne(collections.users, 'organizationOwner', 'owner'),
        { $match: { owner: null } },
      ],
    },
    {
      check: 'organization owner is a member of another organization',
      level: 'error',
      model: models.organization,
      pipeline: [
        ...only('_id', (s) => s.organizations),
        { $match: { organizationOwner: { $ne: null } } },
        ...lookupOne(collections.users, 'organizationOwner', 'owner'),
        { $match: { owner: { $ne: null }, $expr: { $ne: ['$owner.organization', '$_id'] } } },
      ],
    },
    {
      check: "organization owner's role is not the OWNER_ROLES role for its type",
      level: 'error',
      model: models.organization,
      pipeline: [
        ...only('_id', (s) => s.organizations),
        { $match: { organizationOwner: { $ne: null } } },
        ...lookupOne(collections.users, 'organizationOwner', 'owner'),
        { $match: { owner: { $ne: null }, $expr: { $ne: ['$owner.role', ownerRole] } } },
      ],
    },

    // ---------------- supervisions ----------------
    {
      check: 'supervisions.organization → organizations',
      level: 'error',
      model: models.supervision,
      pipeline: [...onlySupervisions, ...lookupOne(collections.organizations, 'organization', 'org'), { $match: { org: null } }],
    },
    {
      check: "supervisions.driver → a driver of the supervision's organization",
      level: 'error',
      model: models.supervision,
      pipeline: [
        ...onlySupervisions,
        ...lookupOne(collections.users, 'driver', 'd'),
        {
          $match: {
            $or: [{ d: null }, { 'd.role': { $ne: UserRole.DRIVER } }, { $expr: { $ne: ['$d.organization', '$organization'] } }],
          },
        },
      ],
    },
    {
      check: "supervisions.supervisor → the EMPLOYEE_ROLES role of the supervision's organization",
      level: 'error',
      model: models.supervision,
      pipeline: [
        ...onlySupervisions,
        ...lookupOne(collections.users, 'supervisor', 's'),
        ...lookupOne(collections.organizations, 'organization', 'org'),
        {
          $match: {
            $or: [
              { s: null },
              { $expr: { $ne: ['$s.organization', '$organization'] } },
              { $expr: { $ne: ['$s.role', roleFor(EMPLOYEE_ROLES, '$org.organizationType')] } },
            ],
          },
        },
      ],
    },
    {
      check: 'supervision exclusive flag does not fit its organization type (true in driving schools only)',
      level: 'error',
      model: models.supervision,
      pipeline: [
        ...onlySupervisions,
        ...lookupOne(collections.organizations, 'organization', 'org'),
        {
          $match: {
            org: { $ne: null },
            $expr: {
              $ne: [{ $ifNull: ['$exclusive', false] }, { $eq: ['$org.organizationType', OrganizationTypes.DRIVING_SCHOOL] }],
            },
          },
        },
      ],
    },
    {
      // samples are trainee (driver) ids, not supervision ids
      check: 'trainee has more than one instructor',
      level: 'error',
      model: models.supervision,
      pipeline: [
        ...onlySupervisions,
        ...lookupOne(collections.organizations, 'organization', 'org'),
        { $match: { 'org.organizationType': OrganizationTypes.DRIVING_SCHOOL } },
        { $group: { _id: '$driver', count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
      ],
    },

    // ---------------- vehicles ----------------
    {
      check: 'vehicles.organization → organizations',
      level: 'error',
      model: models.vehicle,
      pipeline: [
        ...only('organization', (s) => s.organizations),
        ...lookupOne(collections.organizations, 'organization', 'org'),
        { $match: { org: null } },
      ],
    },

    // ---------------- defects ----------------
    {
      check: "defects.vehicle / .driver → a vehicle and a driver of the defect's organization",
      level: 'error',
      model: models.defect,
      pipeline: [
        ...only('organization', (s) => s.organizations),
        ...lookupOne(collections.vehicles, 'vehicle', 'v'),
        ...lookupOne(collections.users, 'driver', 'd'),
        {
          $match: {
            $or: [
              { v: null },
              { d: null },
              { $expr: { $ne: ['$v.organization', '$organization'] } },
              { $expr: { $ne: ['$d.organization', '$organization'] } },
            ],
          },
        },
      ],
    },

    // ---------------- insurance ----------------
    ...insuranceChecks(models, collections, scope),

    // ---------------- trips ----------------
    {
      check: "trips.vehicleId → a vehicle of the trip's organization",
      level: 'error',
      model: models.trip,
      pipeline: [
        ...only('_id', (s) => s.trips),
        { $match: { vehicleId: { $ne: null } } },
        ...lookupOne(collections.vehicles, 'vehicleId', 'v'),
        { $match: { $or: [{ v: null }, { $expr: { $ne: ['$v.organization', '$organization'] } }] } },
      ],
    },
    {
      check: 'trips.driver → users (role driver)',
      level: 'error',
      model: models.trip,
      pipeline: [
        ...only('_id', (s) => s.trips),
        ...lookupOne(collections.users, 'driver', 'd'),
        { $match: { $or: [{ d: null }, { 'd.role': { $ne: UserRole.DRIVER } }] } },
      ],
    },
    {
      check: 'trips.organization → organizations',
      level: 'error',
      model: models.trip,
      pipeline: [
        ...only('_id', (s) => s.trips),
        ...lookupOne(collections.organizations, 'organization', 'org'),
        { $match: { org: null } },
      ],
    },
    {
      check: "trip organization differs from its driver's organization",
      level: 'error',
      model: models.trip,
      pipeline: [
        ...only('_id', (s) => s.trips),
        ...lookupOne(collections.users, 'driver', 'd'),
        { $match: { d: { $ne: null }, $expr: { $ne: ['$organization', '$d.organization'] } } },
      ],
    },
    {
      check: 'trip eventsCount / score do not match its incidents',
      level: 'error',
      model: models.trip,
      pipeline: [
        ...only('_id', (s) => s.trips),
        { $match: { status: TripStatus.COMPLETED, eventsCount: { $ne: null } } },
        { $lookup: { from: collections.incidents, localField: '_id', foreignField: 'trip', as: 'inc' } },
        // only the events that still count: a FALSE_POSITIVE review takes an event out of the score
        {
          $set: {
            inc: { $filter: { input: '$inc', cond: { $ne: ['$$this.review.status', ReviewStatus.FALSE_POSITIVE] } } },
          },
        },
        {
          $set: {
            count: { $size: '$inc' },
            expectedScore: { $max: [{ $round: [{ $subtract: [100, { $sum: '$inc.pointsDeducted' }] }, 1] }, 0] },
          },
        },
        {
          $match: {
            $expr: {
              $or: [
                { $ne: ['$eventsCount', '$count'] },
                { $gt: [{ $abs: { $subtract: [{ $ifNull: ['$score', -1] }, '$expectedScore'] } }, SCORE_TOLERANCE] },
              ],
            },
          },
        },
      ],
    },

    // ---------------- incidents ----------------
    {
      check: 'incidents.trip → trips',
      level: 'error',
      model: models.incident,
      pipeline: [...only('_id', (s) => s.incidents), ...lookupOne(collections.trips, 'trip', 't'), { $match: { t: null } }],
    },
    {
      check: 'incidents.driver → users',
      level: 'error',
      model: models.incident,
      pipeline: [...only('_id', (s) => s.incidents), ...lookupOne(collections.users, 'driver', 'd'), { $match: { d: null } }],
    },
    {
      check: "incident driver differs from its trip's driver",
      level: 'error',
      model: models.incident,
      pipeline: [
        ...only('_id', (s) => s.incidents),
        ...lookupOne(collections.trips, 'trip', 't'),
        { $match: { t: { $ne: null }, $expr: { $ne: ['$driver', '$t.driver'] } } },
      ],
    },
    {
      check: 'incidents.organization → organizations',
      level: 'error',
      model: models.incident,
      pipeline: [
        ...only('_id', (s) => s.incidents),
        ...lookupOne(collections.organizations, 'organization', 'o'),
        { $match: { o: null } },
      ],
    },
    {
      check: "incident organization differs from its trip's organization",
      level: 'error',
      model: models.incident,
      pipeline: [
        ...only('_id', (s) => s.incidents),
        ...lookupOne(collections.trips, 'trip', 't'),
        { $match: { t: { $ne: null }, $expr: { $ne: ['$organization', '$t.organization'] } } },
      ],
    },
    {
      check: 'incident severity is not 1, 2 or 3',
      level: 'error',
      model: models.incident,
      pipeline: [
        ...only('_id', (s) => s.incidents),
        { $match: { severity: { $nin: [IncidentSeverity.LOW, IncidentSeverity.MEDIUM, IncidentSeverity.HIGH] } } },
      ],
    },
    {
      check: "incidents.review.reviewer → users of the incident's organization",
      level: 'error',
      model: models.incident,
      pipeline: [
        ...only('_id', (s) => s.incidents),
        { $match: { 'review.reviewer': { $ne: null } } },
        ...lookupOne(collections.users, 'review.reviewer', 'r'),
        { $match: { $or: [{ r: null }, { $expr: { $ne: ['$r.organization', '$organization'] } }] } },
      ],
    },
    {
      check: 'reviewed incident (CONFIRMED / FALSE_POSITIVE) has no reviewer or review date',
      level: 'error',
      model: models.incident,
      pipeline: [
        ...only('_id', (s) => s.incidents),
        {
          $match: {
            'review.status': { $in: [ReviewStatus.CONFIRMED, ReviewStatus.FALSE_POSITIVE] },
            $or: [{ 'review.reviewer': null }, { 'review.reviewedAt': null }],
          },
        },
      ],
    },
    {
      check: 'incident on a trip that is not completed',
      level: 'error',
      model: models.incident,
      pipeline: [
        ...only('_id', (s) => s.incidents),
        ...lookupOne(collections.trips, 'trip', 't'),
        { $match: { t: { $ne: null }, 't.status': { $ne: TripStatus.COMPLETED } } },
      ],
    },

    // ---------------- route points ----------------
    {
      check: 'trippoints.trip → trips',
      level: 'error',
      model: models.routePoint,
      pipeline: [...only('trip', (s) => s.trips), ...lookupOne(collections.trips, 'trip', 't'), { $match: { t: null } }],
    },

    // ---------------- notifications ----------------
    ...notificationChecks(models, collections, scope),

    // ---------------- refresh tokens ----------------
    {
      check: 'refreshtokens.userId → users',
      level: 'error',
      model: models.refreshToken,
      pipeline: [...only('userId', (s) => s.users), ...lookupOne(collections.users, 'userId', 'u'), { $match: { u: null } }],
    },
  ];

  const problems: IntegrityProblem[] = [];
  // one at a time: inside a transaction, operations can't run in parallel
  for (const { check, level, model, pipeline } of checks) {
    const rows = await model.aggregate<{ _id: Types.ObjectId }>([...pipeline, { $project: { _id: 1 } }]);
    if (rows.length === 0) continue;
    const samples = [...new Set(rows.map((row) => String(row._id)))];
    problems.push({ check, level, count: samples.length, samples: samples.slice(0, 5) });
  }
  return problems;
}

function insuranceChecks(
  models: SeedModels,
  collections: { users: string; organizations: string; insuranceClients: string },
  scope?: SeedScope,
): Check[] {
  const start: PipelineStage[] = scope
    ? [{ $match: { $or: [{ organization: { $in: scope.organizations } }, { driver: { $in: scope.users } }] } }]
    : [];
  const { INVITED, DECLINED, OFFERED, INSURED, IN_PROGRESS, UNDER_REVIEW, STOPPED } = ClientStatus;
  return [
    {
      check: "insuranceclients.driver → a driver of the client's insurance company",
      level: 'error',
      model: models.insuranceClient,
      pipeline: [
        ...start,
        ...lookupOne(collections.users, 'driver', 'd'),
        ...lookupOne(collections.organizations, 'organization', 'org'),
        {
          $match: {
            $or: [
              { d: null },
              { 'd.role': { $ne: UserRole.DRIVER } },
              { 'org.organizationType': { $ne: OrganizationTypes.INSURANCE_COMPANY } }, // also when it doesn't exist
              { $expr: { $ne: ['$d.organization', '$organization'] } },
            ],
          },
        },
      ],
    },
    {
      check: 'driver of an insurance company without a client record',
      level: 'error',
      model: models.user,
      pipeline: [
        { $match: { role: UserRole.DRIVER, ...(scope && { _id: { $in: scope.users } }) } },
        ...lookupOne(collections.organizations, 'organization', 'org'),
        { $match: { 'org.organizationType': OrganizationTypes.INSURANCE_COMPANY } },
        { $lookup: { from: collections.insuranceClients, localField: '_id', foreignField: 'driver', as: 'client' } },
        { $match: { client: { $size: 0 } } },
      ],
    },
    {
      check: "insurance client's status does not fit its other fields",
      level: 'error',
      model: models.insuranceClient,
      pipeline: [
        ...start,
        {
          $match: {
            $or: [
              { status: INVITED, acceptedAt: { $ne: null } },
              { status: { $in: [IN_PROGRESS, UNDER_REVIEW, DECLINED, OFFERED, INSURED, STOPPED] }, acceptedAt: null },
              { status: { $in: [OFFERED, INSURED] }, yearlyPriceEgp: null },
              { status: { $in: [DECLINED, OFFERED, INSURED] }, decidedBy: null },
              { status: DECLINED, declineReason: null },
              { status: INSURED, $or: [{ insuredFrom: null }, { insuredUntil: null }] },
            ],
          },
        },
      ],
    },
    {
      check: "insuranceclients.decidedBy → users of the client's insurance company",
      level: 'error',
      model: models.insuranceClient,
      pipeline: [
        ...start,
        { $match: { decidedBy: { $ne: null } } },
        ...lookupOne(collections.users, 'decidedBy', 'u'),
        { $match: { $or: [{ u: null }, { $expr: { $ne: ['$u.organization', '$organization'] } }] } },
      ],
    },
    {
      check: "claims.client / .driver → the client's own account and company",
      level: 'error',
      model: models.claim,
      pipeline: [
        ...start,
        ...lookupOne(collections.insuranceClients, 'client', 'c'),
        {
          $match: {
            $or: [
              { c: null },
              { $expr: { $ne: ['$c.driver', '$driver'] } },
              { $expr: { $ne: ['$c.organization', '$organization'] } },
            ],
          },
        },
      ],
    },
    {
      check: "decided claim without a reason, date or an employee of its company, or an open claim with one",
      level: 'error',
      model: models.claim,
      pipeline: [
        ...start,
        ...lookupOne(collections.users, 'decidedBy', 'u'),
        {
          $match: {
            $or: [
              { status: ClaimStatus.OPEN, $or: [{ decidedBy: { $ne: null } }, { decisionReason: { $ne: null } }] },
              {
                status: { $ne: ClaimStatus.OPEN },
                $or: [
                  { u: null },
                  { decisionReason: null },
                  { decidedAt: null },
                  { $expr: { $ne: ['$u.organization', '$organization'] } },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      check: "claims.notes.author → users of the claim's company",
      level: 'error',
      model: models.claim,
      pipeline: [
        ...start,
        { $unwind: '$notes' },
        ...lookupOne(collections.users, 'notes.author', 'u'),
        { $match: { $or: [{ u: null }, { $expr: { $ne: ['$u.organization', '$organization'] } }] } },
      ],
    },
  ];
}

function notificationChecks(
  models: SeedModels,
  collections: { users: string; trips: string; incidents: string },
  scope?: SeedScope,
): Check[] {
  const start: PipelineStage[] = scope
    ? [{ $match: { $or: [{ recipient: { $in: scope.users } }, { trip: { $in: scope.trips } }, { incident: { $in: scope.incidents } }] } }]
    : [];
  return [
    {
      check: 'notifications.recipient → users',
      level: 'error',
      model: models.notification,
      pipeline: [...start, ...lookupOne(collections.users, 'recipient', 'u'), { $match: { u: null } }],
    },
    {
      check: 'notifications.trip → trips',
      level: 'error',
      model: models.notification,
      pipeline: [...start, { $match: { trip: { $ne: null } } }, ...lookupOne(collections.trips, 'trip', 't'), { $match: { t: null } }],
    },
    {
      check: 'notifications.incident → incidents (on the notification\'s trip)',
      level: 'error',
      model: models.notification,
      pipeline: [
        ...start,
        { $match: { incident: { $ne: null } } },
        ...lookupOne(collections.incidents, 'incident', 'i'),
        { $match: { $or: [{ i: null }, { $expr: { $ne: ['$i.trip', '$trip'] } }] } },
      ],
    },
  ];
}

export function printProblems(problems: IntegrityProblem[]) {
  if (problems.length === 0) {
    console.log('Referential integrity: every reference points to an existing, matching record.');
    return;
  }
  console.table(
    problems.map(({ check, level, count, samples }) => ({ level, check, count, samples: samples.join(', ') })),
  );
}

/** Throws when any reference is broken; inside a seed's transaction that rolls the whole seed back. */
export async function assertIntact(models: SeedModels, scope: SeedScope) {
  const problems = await verifyIntegrity(models, scope);
  const errors = problems.filter((problem) => problem.level === 'error');
  const warnings = problems.filter((problem) => problem.level === 'warning');
  if (warnings.length) {
    console.warn('Integrity warnings (not blocking):');
    printProblems(warnings);
  }
  if (errors.length) {
    printProblems(errors);
    throw new Error(`Seed rolled back: ${errors.length} referential integrity check(s) failed (listed above).`);
  }
}

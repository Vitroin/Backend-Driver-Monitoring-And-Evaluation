/**
 * Organizations seed — for testing the organization and supervision models
 *
 * Usage (runs through the Nest build, like seed.ts):
 *   bun run seed:organizations          # nest build && node dist/database/scripts/seed-organizations.js
 *   bun run seed:organizations:fresh    # same, with --fresh (replaces this seed's previous data)
 *
 * Seeds one organization of each type, each with its owner (OWNER_ROLES) and employees (EMPLOYEE_ROLES),
 * and drivers for the driving school and the fleet company. Each organization's employees (instructors,
 * fleet analysts) supervise its drivers (supervisions collection), the drivers shared out between them in turn.
 * It then reads everything back through the organization virtuals and populate, next to the expected counts,
 * so a wrong ref, foreignField or match shows up as a mismatch.
 * Uses its own email domain, so it never clashes with seed.ts or cleans up its data.
 *
 * Like seed.ts: every id is worked out up front from a stable key, everything is written in one transaction,
 * and every seeded reference is checked before it commits (see ../seed/seed-kit.ts).
 */

import { Types } from 'mongoose';
import * as argon2 from 'argon2';
import { User } from '@modules/users/user.model';
import { Organization } from '@modules/organizations/organization.model';
import { EMPLOYEE_ROLES, OrganizationTypes, OWNER_ROLES } from '@modules/organizations/organizations.enum';
import { normalizePermissions } from '@modules/organizations/permissions';
import { Permission, UserRole } from '@common/enums';
import {
  assertCanSeed,
  assignInTurn,
  assertNoForeignMembers,
  assertNoForeignReviews,
  assertUsernamesFree,
  syncSeedIndexes,
  bootstrap,
  findSeededScope,
  insertOrganizationsAndUsers,
  mkOrganization,
  mkUser,
  runSeedTransaction,
  seedFaker,
  SeedScope,
} from '../seed/seed-kit';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const CONFIG = {
  employeesPerOrganization: 2,
  driversPerOrganization: 4, // for the driving school and the fleet company only
  defaultPassword: 'Password123!',
  emailDomain: 'orgs.sdems.dev', // identifies this seed's users, and through them the rest of its data
  organizations: {
    school: 'Org Seed Driving School',
    fleet: 'Org Seed Fleet Company',
    insurance: 'Org Seed Insurance Company',
  },
  fakerSeed: 42,
};

// What each employee is granted, by organization type: employee1 sees every driver, employee2 only the
// drivers assigned to them (for insurers: underwriting vs claims). Implied ones are added by normalizePermissions.
const { DRIVERS_VIEW, TRIPS_VIEW, TRIPS_MANAGE, EVALUATIONS_MANAGE, INCIDENTS_MANAGE, CLAIMS_MANAGE } = Permission;
const EMPLOYEE_PERMISSIONS: Record<OrganizationTypes, Permission[][]> = {
  [OrganizationTypes.DRIVING_SCHOOL]: [
    [DRIVERS_VIEW, TRIPS_MANAGE, EVALUATIONS_MANAGE],
    [TRIPS_VIEW, EVALUATIONS_MANAGE],
  ],
  [OrganizationTypes.FLEET_COMPANY]: [[DRIVERS_VIEW, TRIPS_MANAGE, INCIDENTS_MANAGE], [TRIPS_VIEW]],
  [OrganizationTypes.INSURANCE_COMPANY]: [[DRIVERS_VIEW], [CLAIMS_MANAGE]],
};
const employeePermissions = (type: OrganizationTypes, i: number) => {
  const sets = EMPLOYEE_PERMISSIONS[type];
  return normalizePermissions(sets[Math.min(i, sets.length - 1)], type);
};

// ---------------------------------------------------------------------------
// Plan: every document, with every id, before anything is written
// ---------------------------------------------------------------------------
function buildPlan(passwordHash: string) {
  const user = (role: UserRole, username: string, organization: Types.ObjectId, permissions: Permission[] = []) =>
    mkUser(role, username, `${username}@${CONFIG.emailDomain}`, organization, passwordHash, permissions);

  // ---------------- Organizations ----------------
  const organizations = {
    school: mkOrganization(CONFIG.organizations.school, OrganizationTypes.DRIVING_SCHOOL),
    fleet: mkOrganization(CONFIG.organizations.fleet, OrganizationTypes.FLEET_COMPANY),
    insurance: mkOrganization(CONFIG.organizations.insurance, OrganizationTypes.INSURANCE_COMPANY),
  };

  // ---------------- Owners + employees ----------------
  // the roles createOrganization and inviteEmployee give, by organization type
  const staff = Object.entries(organizations).flatMap(([key, organization]) => {
    const owner = user(OWNER_ROLES[organization.organizationType], `${key}-owner`, organization._id);
    organization.organizationOwner = owner._id;
    const employees = Array.from({ length: CONFIG.employeesPerOrganization }, (_, i) =>
      user(
        EMPLOYEE_ROLES[organization.organizationType],
        `${key}-employee${i + 1}`,
        organization._id,
        employeePermissions(organization.organizationType, i),
      ),
    );
    return [owner, ...employees];
  });

  // ---------------- Drivers ----------------
  const learners = Array.from({ length: CONFIG.driversPerOrganization }, (_, i) =>
    user(UserRole.DRIVER, `school-driver${i + 1}`, organizations.school._id),
  );
  const fleetDrivers = Array.from({ length: CONFIG.driversPerOrganization }, (_, i) =>
    user(UserRole.DRIVER, `fleet-driver${i + 1}`, organizations.fleet._id),
  );
  const drivers = [...learners, ...fleetDrivers];

  // ---------------- Supervisions ----------------
  // each organization's employees (EMPLOYEE_ROLES) supervise its own drivers, so no link crosses organizations
  const employeesOf = (organization: { _id: Types.ObjectId; organizationType: OrganizationTypes }) =>
    staff.filter(
      (member) => member.organization.equals(organization._id) && member.role === EMPLOYEE_ROLES[organization.organizationType],
    );
  const supervisions = [
    // a learner has exactly one instructor (exclusive); a fleet driver may have several managers
    ...assignInTurn(employeesOf(organizations.school), learners, true),
    ...assignInTurn(employeesOf(organizations.fleet), fleetDrivers),
  ];

  const scope: SeedScope = {
    users: [...staff, ...drivers].map((member) => member._id),
    organizations: Object.values(organizations).map((organization) => organization._id),
    trips: [],
    incidents: [],
  };
  return { organizations, staff, users: [...staff, ...drivers], drivers, supervisions, scope };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function seed() {
  const fresh = process.argv.includes('--fresh');

  seedFaker(CONFIG.fakerSeed); // deterministic data across runs
  const passwordHash = await argon2.hash(CONFIG.defaultPassword);
  const plan = buildPlan(passwordHash);

  const context = await bootstrap();
  const { models } = context;

  try {
    const existing = await findSeededScope(models, {
      emailDomain: CONFIG.emailDomain,
      organizationNames: Object.values(CONFIG.organizations),
      planned: plan.scope,
    });
    assertCanSeed(existing, fresh);
    await assertNoForeignMembers(models, existing);
    await assertNoForeignReviews(models, existing);
    await assertUsernamesFree(models, plan.users, existing);
    await syncSeedIndexes(models); // outside the transaction: index changes can't run inside one

    const { removed } = await runSeedTransaction(context, { fresh, existing, seeded: plan.scope }, () =>
      insertOrganizationsAndUsers(models, {
        organizations: Object.values(plan.organizations),
        users: plan.users,
        supervisions: plan.supervisions,
      }),
    );
    if (removed) {
      console.log("Replaced this seed's previous data:");
      console.table(removed);
    }
    console.log('Every seeded reference checked: no orphans.');

    // ---------------- Read back ----------------
    const { staff, drivers, supervisions } = plan;
    const inOrganization = (member: { organization: Types.ObjectId }, organizationId: Types.ObjectId) =>
      member.organization.equals(organizationId);

    const seededOrganizations = await models.organization
      .find({ _id: { $in: plan.scope.organizations } })
      .populate([
        { path: 'organizationDrivers', select: 'username' },
        { path: 'organizationEmployees', select: 'username' },
      ]);
    console.table(
      seededOrganizations.map((organization) => ({
        organization: organization.name,
        drivers: organization.organizationDrivers?.length ?? 0,
        expectedDrivers: drivers.filter((member) => inOrganization(member, organization._id)).length,
        employees: organization.organizationEmployees?.length ?? 0,
        // the organizationEmployees virtual leaves the owner out, so the expected count does too
        expectedEmployees: staff.filter(
          (member) => inOrganization(member, organization._id) && member._id.toString() !== organization.organizationOwner?.toString(),
        ).length,
      })),
    );

    // read back with populate, so a wrong ref on the Supervision model shows up as a blank or a mismatch
    const seededSupervisions = await models.supervision
      .find({ _id: { $in: supervisions.map((supervision) => supervision._id) } })
      .populate<{
        organization: Pick<Organization, 'name'>;
        supervisor: Pick<User, 'username' | 'role'>;
        driver: Pick<User, 'username'>;
      }>([
        { path: 'organization', select: 'name' },
        { path: 'supervisor', select: 'username role' },
        { path: 'driver', select: 'username' },
      ])
      .sort({ organization: 1, supervisor: 1 });
    console.table(
      seededSupervisions.map((supervision) => ({
        organization: supervision.organization?.name,
        supervisor: supervision.supervisor?.username,
        role: supervision.supervisor?.role,
        driver: supervision.driver?.username,
      })),
    );
    console.log(`Supervisions: ${seededSupervisions.length} read back, ${supervisions.length} expected`);
    // Login is by username, not email
    console.log(
      `Login with a username (school-owner, school-employee1, fleet-owner, insurance-owner, school-driver1, ...) / ${CONFIG.defaultPassword}`,
    );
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

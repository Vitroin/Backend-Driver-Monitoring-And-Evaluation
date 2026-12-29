import { Permission, UserRole, UserStatus } from '@common/enums';
import { AuthService } from '@modules/auth/auth.service';
import type { UserDocument } from '@modules/users/user.model';
import { UsersService } from '@modules/users/users.service';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { forbidden, invalid } from '@common/errors';
import { EMPLOYEE_REMOVED_EVENT } from './employee-removed.event';
import { TransactionService } from '@shared/modules/transactions/transactions.service';
import { type HydratedDocument, mongo, Types } from 'mongoose';
import {
  ChangeOwnerDto,
  CreateOrganizationDto,
  InviteEmployeeDto,
  InviteOwnEmployeeDto,
  RegisterOrganizationDto,
  UpdateEmployeeDto,
  UpdateEmployeePermissionsDto,
  UpdateSettingsDto,
} from './dtos';
import type { Organization, OrganizationSettings } from './organization.model';
import type { EmployeeResponseDto } from './response';
import type { OrganizationSummaryDto } from './response/organization-summary.response';
import { OrganizationsFactory } from './organizations.factory';
import { OrganizationsRepository } from './organizations.repository';
import {
  checkAssessmentRequirements,
  checkFleetPolicy,
  DEFAULT_ASSESSMENT_REQUIREMENTS,
  DEFAULT_FLEET_POLICY,
} from './fleet-policy';
import { EMPLOYEE_ROLES, OrganizationTypes, OWNER_ROLES } from './organizations.enum';
import { effectivePermissions, normalizePermissions } from '@modules/access';
import { requireOrganization } from './require-organization';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly organizationsFactory: OrganizationsFactory,
    private readonly usersService: UsersService,
    private readonly transactions: TransactionService,
    private readonly authService: AuthService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /** Creates the organization, then its owner as a new invited user (emailed a link to set their password). All or nothing. */
  async createOrganization(createOrganizationDto: CreateOrganizationDto) {
    const { fullName, email, age, gender, organizationType } = createOrganizationDto;
    try {
      const createdOrganization = await this.transactions.run(async () => {
        const organization = await this.organizationsRepository.create(
          this.organizationsFactory.createOrganization(createOrganizationDto),
        );
        const owner = await this.authService.inviteUser({
          fullName,
          email,
          age,
          gender,
          role: OWNER_ROLES[organizationType],
          organization: organization.id,
        });
        organization.organizationOwner = owner._id;
        return organization.save();
      });
      return {
        success: true,
        data: createdOrganization,
      };
    } catch (error) {
      if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
      throw new ConflictException('An organization of this type already has this name');
    }
  }

  async findAllOrganizations() {
    const organizations = await this.organizationsRepository.find(
      {},
      {
        name: 1,
        organizationType: 1,
        organizationOwner: 1,
        createdAt: 1,
      },
      {
        sort: { name: 1 },
      },
    );

    return {
      success: true,
      data: organizations,
    };
  }

  /** Every organization with its owner and how many people it has, by name. */
  async listOrganizations(): Promise<OrganizationSummaryDto[]> {
    return this.summarize(await this.organizationsRepository.find({}, undefined, { sort: { name: 1 } }));
  }

  /** createOrganization, with the web app's fields. */
  async registerOrganization({ name, type, owner }: RegisterOrganizationDto): Promise<OrganizationSummaryDto> {
    const { data } = await this.createOrganization({
      name,
      organizationType: type,
      fullName: owner.name,
      email: owner.email,
    });
    const [organization] = await this.summarize([data]);
    return organization;
  }

  private async summarize(organizations: HydratedDocument<Organization>[]): Promise<OrganizationSummaryDto[]> {
    const ownerIds = organizations.flatMap(({ organizationOwner }) => organizationOwner ?? []);
    const [owners, counts] = await Promise.all([
      this.usersService.findByIds(ownerIds),
      this.usersService.countByOrganizationAndRole(),
    ]);
    const countOf = (id: Types.ObjectId, role: UserRole) =>
      counts.find(({ _id }) => _id.role === role && _id.organization.equals(id))?.count ?? 0;

    return organizations.map((organization) => {
      const { _id, name, organizationType, organizationOwner, settings } = organization;
      const owner = owners.find((user) => organizationOwner?.equals(user._id));
      return {
        _id: _id.toString(),
        name,
        type: organizationType,
        settings: toSettings(organizationType, settings),
        owner: owner
          ? { _id: owner.id as string, name: owner.fullName, email: owner.email, status: owner.status }
          : null,
        employeeCount: countOf(_id, EMPLOYEE_ROLES[organizationType]),
        driverCount: countOf(_id, UserRole.DRIVER),
        createdAt: (organization.get('createdAt') as Date).toISOString(),
      };
    });
  }

  // id is the logged-in user's organization; the super admin has none, so it can be missing
  async getProfile(id: Types.ObjectId | undefined) {
    const org = await this.getById(requireOrganization(id).toString());
    return toProfile(org);
  }

  async updateSettings(id: Types.ObjectId, { passThreshold, speedLimitKmh, fleet, assessment }: UpdateSettingsDto) {
    const { organizationType } = await this.getById(id.toString());
    const isFleet = organizationType === OrganizationTypes.FLEET_COMPANY;
    const isInsurer = organizationType === OrganizationTypes.INSURANCE_COMPANY;
    const org = await this.organizationsRepository.updateById(id.toString(), {
      $set: {
        'settings.passThreshold': passThreshold,
        'settings.speedLimitKmh': speedLimitKmh,
        ...(isFleet && fleet && { 'settings.fleet': checkFleetPolicy(fleet) }),
        ...(isInsurer && assessment && { 'settings.assessment': checkAssessmentRequirements(assessment) }),
      },
    });
    if (!org) throw new NotFoundException('Organization not found');
    return toProfile(org);
  }

  /** The organization's employees (instructors / analysts), by name. id is the logged-in user's organization. */
  async listEmployees(id: Types.ObjectId | undefined) {
    const org = await this.getById(requireOrganization(id).toString());

    const employees = await this.usersService.findEmployees(org._id, EMPLOYEE_ROLES[org.organizationType]);
    return employees.map(toEmployee);
  }

  /** Invites someone to work for the editor's organization, with permissions the editor holds themselves. */
  async inviteOwnEmployee(editor: UserDocument, { name, email, role, permissions }: InviteOwnEmployeeDto) {
    const org = await this.getById(requireOrganization(editor.organization).toString());
    requireEmployeeRole(role, org.organizationType);
    const granted = normalizePermissions(permissions, org.organizationType);
    requireHeld(editor, granted);
    const employee = await this.authService.inviteUser({
      fullName: name,
      email,
      role,
      permissions: granted,
      organization: org._id.toString(),
    });
    return toEmployee(employee);
  }

  /** Changes an employee's name, permissions or access; only the fields that were sent. All or nothing. */
  async updateEmployee(editor: UserDocument, employeeId: Types.ObjectId, dto: UpdateEmployeeDto) {
    if (editor._id.equals(employeeId))
      throw invalid('org.employees.errors.self', 'You cannot change your own account here');
    const { org, employee } = await this.findOwnEmployee(editor, employeeId);
    const { name, role, permissions, status } = dto;
    if (role) requireEmployeeRole(role, org.organizationType);
    // Someone with more authority than the editor can't be changed by them
    requireHeld(editor, employee.permissions);
    if (status && employee.status === UserStatus.WAITING_FOR_ACTIVATION) {
      throw invalid('org.errors.notActivated', 'This employee has not activated their account yet');
    }

    await this.transactions.run(async () => {
      if (name) await this.usersService.updateFullName(employee.id as string, name);
      if (permissions) await this.updateEmployeePermissions(editor, employeeId, { permissions });
      if (status && status !== employee.status) {
        if (status === UserStatus.INACTIVE)
          await this.authService.deactivateUser(employee.id as string, editor.id as string);
        else await this.authService.reactivateUser(employee.id as string);
      }
    });
    return toEmployee((await this.findOwnEmployee(editor, employeeId)).employee);
  }

  /**
   * Takes an employee out for good. The record stays without its email and out of every list, so past reviews and
   * decisions keep the reviewer's name, and the email can be invited again.
   */
  async removeEmployee(editor: UserDocument, employeeId: Types.ObjectId): Promise<void> {
    if (editor._id.equals(employeeId)) throw invalid('org.employees.errors.self', 'You cannot remove yourself');
    const { employee } = await this.findOwnEmployee(editor, employeeId);
    requireHeld(editor, employee.permissions);
    await this.transactions.run(async () => {
      await this.authService.deactivateUser(employee.id as string, editor.id as string);
      await this.usersService.markRemoved(employee._id);
      await this.eventEmitter.emitAsync(EMPLOYEE_REMOVED_EVENT, employee._id);
    });
  }

  /** Creates invites an employee into the organization */
  async inviteEmployee(organizationId: string, inviter: UserDocument, dto: InviteEmployeeDto) {
    const isSuperAdmin = inviter.role === UserRole.SUPER_ADMIN;
    const organization = await this.organizationsRepository.findOne({
      _id: new Types.ObjectId(organizationId),
      // a super admin can invite into any organization; an owner only into their own
      ...(!isSuperAdmin && { organizationOwner: inviter._id }),
    });
    if (!organization) throw new NotFoundException('Organization not found');
    const permissions = normalizePermissions(dto.permissions, organization.organizationType);
    const held = new Set(effectivePermissions(inviter));
    // Nobody grants a permission they don't hold, except the super admin, who holds none but manages every organization
    if (!isSuperAdmin && !permissions.every((p) => held.has(p)))
      throw new ForbiddenException('Beyond your own permissions');

    await this.authService.inviteUser({
      ...dto,
      permissions,
      role: EMPLOYEE_ROLES[organization.organizationType],
      organization: organizationId,
    });
    return {
      success: true,
      message: 'Employee invited successfully',
    };
  }

  /**
   * Replaces an employee's permissions. The editor (an owner, or an employee with EMPLOYEES_MANAGE) may only add
   * or remove permissions they hold themselves, and can't edit their own.
   */
  async updateEmployeePermissions(editor: UserDocument, employeeId: Types.ObjectId, dto: UpdateEmployeePermissionsDto) {
    if (editor._id.equals(employeeId)) throw new ForbiddenException('You cannot change your own permissions');
    const { org, employee } = await this.findOwnEmployee(editor, employeeId);

    const permissions = normalizePermissions(dto.permissions, org.organizationType);

    const before = new Set(employee.permissions);
    const after = new Set(permissions);
    const held = new Set(effectivePermissions(editor));

    // A permission changed if it's in one list but not the other; each change must be one the editor holds
    const allowed = [...before, ...after].every((p) => before.has(p) === after.has(p) || held.has(p));
    if (!allowed) throw new ForbiddenException('Beyond your own permissions');

    await this.usersService.setPermissions(employee._id, permissions);
    return {
      message: 'Permissions updated',
      data: { _id: employee._id, permissions },
    };
  }

  /** Emails a new activation link to an employee of the editor's organization who hasn't activated their account. */
  async resendEmployeeInvitation(editor: UserDocument, employeeId: Types.ObjectId) {
    const { employee } = await this.findOwnEmployee(editor, employeeId);
    if (employee.status !== UserStatus.WAITING_FOR_ACTIVATION) {
      throw new ConflictException('This employee has already activated their account');
    }

    await this.authService.resendInvitation(employee);
    return { message: 'Invitation sent' };
  }

  /** Emails a new activation link to an owner who hasn't activated yet. */
  async resendOwnerInvitation(organizationId: Types.ObjectId) {
    const { organizationOwner } = await this.getById(organizationId.toString());
    const owner = organizationOwner && (await this.usersService.findById(organizationOwner.toString()));
    if (!owner) throw new NotFoundException('This organization has no owner');
    if (owner.status !== UserStatus.WAITING_FOR_ACTIVATION) {
      throw new ConflictException('The owner has already activated their account');
    }
    await this.authService.resendInvitation(owner);
    return { message: 'Invitation sent' };
  }

  /** Emails a new activation link to a driver of this organization who hasn't activated yet. */
  async resendDriverInvitation(organizationId: Types.ObjectId | undefined, driverId: Types.ObjectId) {
    const organization = requireOrganization(organizationId);
    const driver = await this.usersService.findDriverInOrganization(driverId.toString(), organization.toString());
    if (!driver) throw new NotFoundException('Driver not found in this organization');
    if (driver.status !== UserStatus.WAITING_FOR_ACTIVATION) {
      throw new ConflictException('This driver has already activated their account');
    }
    await this.authService.resendInvitation(driver);
    return { message: 'Invitation sent' };
  }

  /**
   * Gives the organization a new owner: one of its employees, or someone new who is invited by email. The old owner
   * loses the role and is deactivated. All or nothing.
   */
  async changeOwner(organizationId: Types.ObjectId, adminId: string, { fullName, email }: ChangeOwnerDto) {
    const organization = await this.getById(organizationId.toString());
    const { organizationType, organizationOwner: oldOwnerId } = organization;
    const member = await this.usersService.findByEmailInOrganization(email, organization.id);

    if (member && oldOwnerId?.equals(member._id)) {
      if (member.status !== UserStatus.WAITING_FOR_ACTIVATION) {
        throw new ConflictException('This user is already the owner');
      }
      await this.authService.resendInvitation(member);
      return { message: 'Invitation sent' };
    }
    if (member && (member.role !== EMPLOYEE_ROLES[organizationType] || member.status === UserStatus.INACTIVE)) {
      throw new UnprocessableEntityException('The new owner must be an active employee, or someone new');
    }

    await this.transactions.run(async () => {
      if (oldOwnerId) {
        // Without the role change, reactivating them later would give the organization two owners
        await this.usersService.setRole(oldOwnerId, EMPLOYEE_ROLES[organizationType]);
        await this.authService.deactivateUser(oldOwnerId.toString(), adminId);
      }

      const role = OWNER_ROLES[organizationType];
      if (member) await this.usersService.setRole(member._id, role);
      const owner =
        member ?? (await this.authService.inviteUser({ fullName, email, role, organization: organization.id }));
      await this.organizationsRepository.updateById(organization.id, { $set: { organizationOwner: owner._id } });
    });
    return { message: 'Owner changed' };
  }

  /** The organization, or a 404. Also used by other modules. */
  async getById(id: string) {
    const organization = await this.organizationsRepository.findById(id);
    if (!organization) throw new NotFoundException('Organization not found');
    return organization;
  }

  /** The editor's organization and one of its employees, or a 404: never the owner, a driver, or someone elsewhere. */
  private async findOwnEmployee(editor: UserDocument, employeeId: Types.ObjectId) {
    const org = await this.getById(requireOrganization(editor.organization).toString());
    const employee = await this.usersService.findOne(
      employeeId.toString(),
      org._id.toString(),
      EMPLOYEE_ROLES[org.organizationType],
    );
    if (!employee) throw new NotFoundException('Employee not found in this organization');
    return { org, employee };
  }
}

const toSettings = (
  type: OrganizationTypes,
  { passThreshold, speedLimitKmh, fleet, assessment }: OrganizationSettings,
) => ({
  passThreshold,
  speedLimitKmh,
  fleet: type === OrganizationTypes.FLEET_COMPANY ? (fleet ?? DEFAULT_FLEET_POLICY) : null,
  assessment: type === OrganizationTypes.INSURANCE_COMPANY ? (assessment ?? DEFAULT_ASSESSMENT_REQUIREMENTS) : null,
});

/** The web app's OrganizationProfileDto. */
const toProfile = ({ _id, name, organizationType, settings }: HydratedDocument<Organization>) => ({
  _id: _id.toString(),
  name,
  type: organizationType,
  settings: toSettings(organizationType, settings),
});

/** The web app's EmployeeDto. */
const toEmployee = (employee: UserDocument): EmployeeResponseDto => ({
  _id: employee._id.toString(),
  name: employee.fullName,
  email: employee.email,
  role: employee.role,
  permissions: employee.permissions,
  status: employee.status,
  hasDriverRecord: false, // an account here is either an employee or a driver
  createdAt: (employee.get('createdAt') as Date).toISOString(),
});

function requireEmployeeRole(role: UserRole, type: OrganizationTypes) {
  if (role !== EMPLOYEE_ROLES[type]) throw invalid('org.employees.errors.role', 'This organization has no such role');
}

function requireHeld(editor: UserDocument, permissions: Permission[]) {
  const held = effectivePermissions(editor);
  if (!permissions.every((permission) => held.includes(permission))) {
    throw forbidden('Beyond your own permissions', 'org.employees.errors.authority');
  }
}

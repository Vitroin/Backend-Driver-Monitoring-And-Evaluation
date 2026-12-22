import { UserRole, UserStatus } from '@common/enums';
import { AuthService } from '@modules/auth/auth.service';
import type { UserDocument } from '@modules/users/user.model';
import { UsersService } from '@modules/users/users.service';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { TransactionService } from '@shared/modules/transactions/transactions.service';
import { mongo, Types } from 'mongoose';
import { CreateOrganizationDto } from './dtos/create-organization.dto';
import { InviteEmployeeDto } from './dtos/invite-employee.dto';
import { OrganizationsFactory } from './organization.factory';
import { OrganizationsRepository } from './organization.repository';
import { EMPLOYEE_ROLES, OWNER_ROLES } from './organizations.enum';
import { effectivePermissions, normalizePermissions } from '@modules/access';
import { UpdateEmployeePermissionsDto, UpdateSettingsDto } from './dtos';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly organizationsFactory: OrganizationsFactory,
    private readonly usersService: UsersService,
    private readonly transactions: TransactionService,
    private readonly authService: AuthService,
  ) {}

  findById(id: string) {
    return this.organizationsRepository.findById(id);
  }

  // Every organization except the given one, by name (the privacy page's "share with" dropdown)
  findAllExcept(organizationId: Types.ObjectId) {
    return this.organizationsRepository.find(
      { _id: { $ne: organizationId } },
      { name: 1, organizationType: 1 },
      { sort: { name: 1 } },
    );
  }

  exists(id: Types.ObjectId): Promise<boolean> {
    return this.organizationsRepository.exists({ _id: id });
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

  /** Creates the organization, then its owner as a new invited user (emailed a link to set their password). All or nothing. */
  async createOrganization(createOrganizationDto: CreateOrganizationDto) {
    const { fullName, email, age, gender, organizationType } = createOrganizationDto;
    try {
      const createdOrganization = await this.transactions.run(async () => {
        const organization = await this.organizationsRepository.create(
          this.organizationsFactory.createOrganization(createOrganizationDto),
        );
        await this.authService.inviteUser({
          fullName,
          email,
          age,
          gender,
          role: OWNER_ROLES[organizationType],
          organization: organization.id,
        });
        // inviteUser only returns a message, so the new owner is found by email in the new organization
        const owner = await this.usersService.findByEmailInOrganization(email, organization.id);
        if (!owner) throw new InternalServerErrorException('Organization owner was not created');
        organization.organizationOwner = owner._id;
        return organization.save();
      });
      return {
        success: true,
        data: createdOrganization,
      };
    } catch (error) {
      if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
      throw new ConflictException('Organization already exists');
    }
  }

  /** Creates invites an employee into the organization */
  async inviteEmployee(organizationId: string, inviter: UserDocument, dto: InviteEmployeeDto) {
    const organization = await this.organizationsRepository.findOne({
      _id: new Types.ObjectId(organizationId),
      // a super admin can invite into any organization; an owner only into their own
      ...(inviter.role !== UserRole.SUPER_ADMIN && { organizationOwner: inviter._id }),
    });
    if (!organization) throw new NotFoundException('Organization not found');
    const permissions = normalizePermissions(dto.permissions, organization.organizationType);
    const held = new Set(effectivePermissions(inviter));
    // Nobody grants a permission they don't hold
    if (!permissions.every((p) => held.has(p))) throw new ForbiddenException('Beyond your own permissions');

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

  //Will be used by Super_Admin to assign an owner to an organization. This is useful when the organization is created without an owner and the SuperAdmin wants to assign one later.
  async assignOrganizationOwner(organizationId: string, ownerId: string) {
    const organization = await this.organizationsRepository.findById(organizationId);
    if (!organization) throw new NotFoundException('Organization not found');
    const owner = await this.usersService.findById(ownerId);
    if (!owner) throw new NotFoundException('Owner not found');
    organization.organizationOwner = owner._id;
    await organization.save();
    return {
      success: true,
      message: 'Organization owner assigned successfully',
    };
  }

  /** Creates a DRIVER account in the organization and emails the setup link. 409 if the email is taken. */
  async inviteDriver(organizationId: Types.ObjectId, fullName: string, email: string) {
    await this.authService.inviteUser({
      fullName,
      email,
      role: UserRole.DRIVER,
      organization: organizationId.toString(),
    });
    const driver = await this.usersService.findByEmailInOrganization(email, organizationId.toString());
    if (!driver) throw new InternalServerErrorException('Driver was not created');
    return driver;
  }

  /** Emails a new activation link to a driver of this organization who hasn't activated yet. */
  async resendDriverInvitation(organizationId: Types.ObjectId | undefined, driverId: Types.ObjectId) {
    if (!organizationId) throw new NotFoundException('Organization not found');
    const driver = await this.usersService.findDriverInOrganization(driverId.toString(), organizationId.toString());
    if (!driver) throw new NotFoundException('Driver not found in this organization');
    if (driver.status !== UserStatus.WAITING_FOR_ACTIVATION) {
      throw new ConflictException('This driver has already activated their account');
    }
    await this.authService.resendInvitation(driver);
    return { message: 'Invitation sent' };
  }

  // id is the logged-in user's organization; the super admin has none, so it can be missing
  async getProfile(id: Types.ObjectId | undefined) {
    if (!id) throw new NotFoundException('Organization not found');
    const org = await this.organizationsRepository.findById(id.toString());
    if (!org) throw new NotFoundException('Organization not found');
    return {
      message: 'Organization',
      data: { _id: org._id, name: org.name, type: org.organizationType, settings: org.settings },
    };
  }

  /** The organization's employees (instructors / analysts), by name. id is the logged-in user's organization. */
  async listEmployees(id: Types.ObjectId | undefined) {
    if (!id) throw new NotFoundException('Organization not found');
    const org = await this.organizationsRepository.findById(id.toString());
    if (!org) throw new NotFoundException('Organization not found');

    const employees = await this.usersService.findEmployees(org._id, EMPLOYEE_ROLES[org.organizationType]);
    return {
      message: 'Employees',
      data: employees.map((employee) => ({
        _id: employee._id,
        name: employee.fullName,
        username: employee.username,
        email: employee.email,
        status: employee.status,
        permissions: employee.permissions,
        createdAt: employee.get('createdAt') as Date,
      })),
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

  /** The editor's organization and one of its employees, or a 404: never the owner, a driver, or someone elsewhere. */
  private async findOwnEmployee(editor: UserDocument, employeeId: Types.ObjectId) {
    if (!editor.organization) throw new NotFoundException('Organization not found');
    const org = await this.organizationsRepository.findById(editor.organization.toString());
    if (!org) throw new NotFoundException('Organization not found');
    const employee = await this.usersService.findOne(
      employeeId.toString(),
      org._id.toString(),
      EMPLOYEE_ROLES[org.organizationType],
    );
    if (!employee) throw new NotFoundException('Employee not found in this organization');
    return { org, employee };
  }

  async updateSettings(id: Types.ObjectId, { passThreshold, speedLimitKmh }: UpdateSettingsDto) {
    const org = await this.organizationsRepository.updateById(id.toString(), {
      $set: { 'settings.passThreshold': passThreshold, 'settings.speedLimitKmh': speedLimitKmh },
    });
    if (!org) throw new NotFoundException('Organization not found');
    return {
      message: 'Settings updated',
      data: { _id: org._id, name: org.name, type: org.organizationType, settings: org.settings },
    };
  }
}

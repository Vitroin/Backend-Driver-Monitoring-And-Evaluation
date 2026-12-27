import { OrganizationsService } from '@modules/organizations/organizations.service';
import { UsersService } from '@modules/users/users.service';
import { SupervisionRepository } from './supervision.repository';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { EMPLOYEE_ROLES, OrganizationTypes } from '@modules/organizations/organizations.enum';
import { MessageResponseDto } from '@common';
import { UserRole, UserStatus } from '@common/enums';
import type { RegisterDriverDto, UpdateDriverDto } from './dtos';
import { AccessService, type Viewer } from '@modules/access';

@Injectable()
export class SupervisionService {
  constructor(
    private readonly supervisionsRepository: SupervisionRepository,
    private readonly usersService: UsersService,
    private readonly organizationsService: OrganizationsService,
    private readonly accessService: AccessService,
  ) {}

  async assign(organizationId: string, supervisorId: string, driverId: string): Promise<MessageResponseDto> {
    const organization = await this.organizationsService.findById(organizationId);
    if (!organization) throw new NotFoundException('Organization not found');

    const driver = await this.usersService.findDriverInOrganization(driverId, organizationId);
    if (!driver) throw new NotFoundException('Driver not found in this organization');

    // only the employee role of this organization type can supervise (instructor / fleet analyst / insurance analyst)
    const supervisor = await this.usersService.findOne(
      supervisorId,
      organizationId,
      EMPLOYEE_ROLES[organization.organizationType],
    );
    if (!supervisor) throw new NotFoundException('Supervisor not found in this organization');
    if (supervisor.status === UserStatus.INACTIVE) throw new UnprocessableEntityException('This supervisor is deactivated');

    if (organization.organizationType === OrganizationTypes.DRIVING_SCHOOL) {
      await this.supervisionsRepository.replaceInstructor(organization._id, driver._id, supervisor._id);
      return { message: 'Instructor assigned successfully' };
    }
    // fleets: several managers are allowed, so keep the existing create + 11000 → 409 path

    try {
      await this.supervisionsRepository.create({
        organization: organization._id,
        supervisor: supervisor._id,
        driver: driver._id,
      });
    } catch (error) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        throw new ConflictException('Driver is already assigned to this supervisor');
      }
      throw error;
    }
    return { message: 'Driver assigned successfully' };
  }

  /**
   * Registers a driver (a trainee in a driving school) and emails them a setup link. A driving school can give
   * their instructor, a fleet their managers.
   */
  async registerDriver(organizationId: Types.ObjectId, dto: RegisterDriverDto) {
    const organization = await this.organizationsService.findById(organizationId.toString());
    if (!organization) throw new NotFoundException('Organization not found');

    const { _id, organizationType } = organization;
    if (organizationType === OrganizationTypes.INSURANCE_COMPANY) {
      throw new ForbiddenException('Insurance companies have no driver registry');
    }
    if (dto.instructorId && organizationType !== OrganizationTypes.DRIVING_SCHOOL) {
      throw new UnprocessableEntityException('An instructor can only be set in a driving school');
    }
    if (dto.managerIds.length && organizationType !== OrganizationTypes.FLEET_COMPANY) {
      throw new UnprocessableEntityException('Managers can only be set in a fleet company');
    }

    // Checked before the driver is created, so a bad id doesn't leave a driver behind
    const supervisorIds = dto.instructorId ? [dto.instructorId] : dto.managerIds;
    const supervisors = await this.findSupervisors(_id, EMPLOYEE_ROLES[organizationType], supervisorIds);
    const instructor = dto.instructorId ? supervisors[0] : null;
    const managers = instructor ? [] : supervisors;

    // Creates the driver and sends the setup email (409 if the email is taken)
    const driver = await this.organizationsService.inviteDriver(_id, dto.name, dto.email);

    if (instructor) await this.supervisionsRepository.replaceInstructor(_id, driver._id, instructor._id);
    if (managers.length) {
      await this.supervisionsRepository.assignManagers(_id, driver._id, managers.map((manager) => manager._id));
    }

    return {
      message: 'Driver registered',
      data: { _id: driver._id, name: driver.fullName, email: driver.email, status: driver.status, instructor, managers },
    };
  }

  /** These employees' ids and names, by name; 422 if any isn't an active employee of the organization. */
  private async findSupervisors(organizationId: Types.ObjectId, role: UserRole, ids: string[]) {
    if (!ids.length) return [];
    const employees = await this.usersService.findInOrganization(organizationId, [role], { includeInactive: false });
    const found = employees.filter((employee) => ids.includes(employee._id.toString()));
    if (found.length !== ids.length) {
      throw new UnprocessableEntityException('Instructor or manager not found in this organization');
    }
    return found.map((employee) => ({ _id: employee._id, name: employee.fullName }));
  }

  /** Changes what a driver may drive: their license date and hazardous goods qualification. */
  async updateDriver(organizationId: Types.ObjectId, driverId: Types.ObjectId, dto: UpdateDriverDto) {
    const driver = await this.usersService.updateDriver(driverId.toString(), organizationId.toString(), dto);
    if (!driver) throw new NotFoundException('Driver not found in this organization');
    const { _id, fullName, licenseExpiresOn, hazmatQualified } = driver;
    return { message: 'Driver updated', data: { _id, name: fullName, licenseExpiresOn, hazmatQualified } };
  }

  /**
   * The organization's driver registry (trainees in a driving school), by name. A driving school gives each
   * trainee's one instructor; a fleet the managers each driver is assigned to.
   */
  async listDrivers(organizationId: Types.ObjectId) {
    const organization = await this.organizationsService.findById(organizationId.toString());
    if (!organization) throw new NotFoundException('Organization not found');
    if (organization.organizationType === OrganizationTypes.INSURANCE_COMPANY) {
      throw new ForbiddenException('Insurance companies have no driver registry');
    }

    const drivers = await this.usersService.findInOrganization(organization._id, [UserRole.DRIVER]);
    const supervisions = await this.supervisionsRepository.findForDrivers(
      organization._id,
      drivers.map((driver) => driver._id),
    );

    // Drivers by id → their supervisors, skipping any whose supervisor account is gone
    const supervisorsOf = new Map<string, { _id: Types.ObjectId; name: string }[]>();
    for (const { driver, supervisor } of supervisions) {
      if (!supervisor) continue;
      const list = supervisorsOf.get(driver.toString()) ?? [];
      list.push({ _id: supervisor._id, name: supervisor.fullName });
      supervisorsOf.set(driver.toString(), list);
    }

    const isSchool = organization.organizationType === OrganizationTypes.DRIVING_SCHOOL;
    return {
      message: 'Drivers',
      data: drivers.map((driver) => {
        const supervisors = supervisorsOf.get(driver._id.toString()) ?? [];
        return {
          _id: driver._id,
          name: driver.fullName,
          email: driver.email,
          status: driver.status,
          instructor: isSchool ? (supervisors[0] ?? null) : null, // driving schools: exactly one, or none yet
          managers: isSchool ? [] : supervisors, // fleets: any number
          licenseExpiresOn: driver.licenseExpiresOn,
          hazmatQualified: driver.hazmatQualified,
          createdAt: driver.get('createdAt') as Date,
        };
      }),
    };
  }

  /**
   * The drivers the viewer can see, by name: the whole organization with DRIVERS_VIEW, otherwise only the
   * drivers assigned to them. The same DriverScope decides which driver dashboards they can open.
   */
  async listVisibleDrivers(viewer: Viewer) {
    const scope = await this.accessService.resolveScope(viewer);
    if (scope.kind === 'none') return { message: 'Drivers', data: [] };

    const drivers = await this.usersService.findDrivers(
      scope.organization,
      scope.kind === 'drivers' ? scope.drivers : undefined,
    );
    return {
      message: 'Drivers',
      data: drivers.map((driver) => ({
        _id: driver._id,
        name: driver.fullName,
        email: driver.email,
        status: driver.status,
        createdAt: driver.get('createdAt') as Date,
      })),
    };
  }

  
  /** Instructors a trainee can be assigned to: the driving school's active instructors, by name. */
  async listInstructors(organizationId: Types.ObjectId) {
    const organization = await this.organizationsService.findById(organizationId.toString());
    if (!organization) throw new NotFoundException('Organization not found');
    if (organization.organizationType !== OrganizationTypes.DRIVING_SCHOOL) {
      throw new ForbiddenException('Only driving schools have instructors');
    }

    const instructors = await this.usersService.findInOrganization(
      organization._id,
      [EMPLOYEE_ROLES[OrganizationTypes.DRIVING_SCHOOL]],
      { includeInactive: false },
    );
    return {
      message: 'Instructors',
      data: instructors.map((instructor) => ({ _id: instructor._id, name: instructor.fullName })),
    };
  }

  /** Removes the driver's supervision in this organization; without a supervisor, removes all of them. */
  async unassign(organizationId: string, driverId: string, supervisorId?: string): Promise<MessageResponseDto> {
    const driver = await this.usersService.findDriverInOrganization(driverId, organizationId);
    if (!driver) throw new NotFoundException('Driver not found in this organization');

    const { deletedCount } = await this.supervisionsRepository.unassign(
      new Types.ObjectId(organizationId),
      driver._id,
      supervisorId ? new Types.ObjectId(supervisorId) : undefined,
    );
    if (deletedCount === 0) throw new NotFoundException('No matching assignment found for this driver');

    return { message: 'Driver unassigned successfully' };
  }
}

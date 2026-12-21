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
import { UserRole } from '@common/enums';
import type { RegisterDriverDto } from './register-driver.dto';
import { DriverScopeService, type ScopeViewer } from './driver-scope.service';

@Injectable()
export class SupervisionService {
  constructor(
    private readonly supervisionsRepository: SupervisionRepository,
    private readonly usersService: UsersService,
    private readonly organizationsService: OrganizationsService,
    private readonly driverScopeService: DriverScopeService,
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
   * Registers a driver (a trainee in a driving school) and emails them a setup link.
   * The instructor is checked first, so a bad instructorId doesn't leave a driver behind.
   */
  async registerDriver(organizationId: Types.ObjectId, dto: RegisterDriverDto) {
    const organization = await this.organizationsService.findById(organizationId.toString());
    if (!organization) throw new NotFoundException('Organization not found');
    if (organization.organizationType === OrganizationTypes.INSURANCE_COMPANY) {
      throw new ForbiddenException('Insurance companies have no driver registry');
    }

    // 1. Check the instructor, if one was given
    let instructor = null;
    if (dto.instructorId) {
      if (organization.organizationType !== OrganizationTypes.DRIVING_SCHOOL) {
        throw new UnprocessableEntityException('An instructor can only be set in a driving school');
      }
      instructor = await this.usersService.findOne(
        dto.instructorId,
        organizationId.toString(),
        EMPLOYEE_ROLES[organization.organizationType],
      );
      if (!instructor) throw new UnprocessableEntityException('Instructor not found in this organization');
    }

    // 2. Create the driver and send the setup email (409 if the email is taken)
    const driver = await this.organizationsService.inviteDriver(organization._id, dto.name, dto.email);

    // 3. Assign the instructor
    if (instructor) {
      await this.supervisionsRepository.replaceInstructor(organization._id, driver._id, instructor._id);
    }

    return {
      message: 'Driver registered',
      data: {
        _id: driver._id,
        name: driver.fullName,
        email: driver.email,
        status: driver.status,
        instructor: instructor ? { _id: instructor._id, name: instructor.fullName } : null,
      },
    };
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
          createdAt: driver.get('createdAt') as Date,
        };
      }),
    };
  }

  /**
   * The drivers the viewer can see, by name: the whole organization with DRIVERS_VIEW, otherwise only the
   * drivers assigned to them. The same DriverScope decides which driver dashboards they can open.
   */
  async listVisibleDrivers(viewer: ScopeViewer) {
    const scope = await this.driverScopeService.resolve(viewer);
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

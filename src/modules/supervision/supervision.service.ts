import { AuthService } from '@modules/auth/auth.service';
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
import { EMPLOYEE_ROLES, OrganizationTypes, OWNER_ROLES } from '@modules/organizations/organizations.enum';
import { MessageResponseDto } from '@common';
import { UserRole, UserStatus } from '@common/enums';
import type { FleetDriverDto, RegisterDriverDto, UpdateDriverDto } from './dtos';
import type { RegisteredDriverDto } from './registered-driver.response';
import type { OrganizationDocument } from '@modules/organizations/organization.model';
import { invalid } from '@common/errors';
import { EMPLOYEE_REMOVED_EVENT } from '@modules/organizations/employee-removed.event';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import { OnEvent } from '@nestjs/event-emitter';
import { TripsWebService } from '@modules/trips/web/trips-web.service';
import type { UserDocument } from '@modules/users/user.model';

type DriverLinks = Pick<UpdateDriverDto, 'instructorId' | 'vehicleId'> & { fleet?: FleetDriverDto | null };

/** Who may look after a driver. In a fleet that is also the owner. */
const supervisorRoles = (type: OrganizationTypes): UserRole[] =>
  type === OrganizationTypes.FLEET_COMPANY ? [EMPLOYEE_ROLES[type], OWNER_ROLES[type]] : [EMPLOYEE_ROLES[type]];

@Injectable()
export class SupervisionService {
  constructor(
    private readonly supervisionsRepository: SupervisionRepository,
    private readonly usersService: UsersService,
    private readonly organizationsService: OrganizationsService,
    private readonly tripsWebService: TripsWebService,
    private readonly vehiclesService: VehiclesService,
    private readonly authService: AuthService,
  ) {}

  async assign(organizationId: string, supervisorId: string, driverId: string): Promise<MessageResponseDto> {
    const organization = await this.organizationsService.getById(organizationId);

    const driver = await this.usersService.findDriverInOrganization(driverId, organizationId);
    if (!driver) throw new NotFoundException('Driver not found in this organization');

    // only the employee role of this organization type can supervise (instructor / fleet analyst / insurance analyst)
    const supervisor = await this.usersService.findOne(
      supervisorId,
      organizationId,
      EMPLOYEE_ROLES[organization.organizationType],
    );
    if (!supervisor) throw new NotFoundException('Supervisor not found in this organization');
    if (supervisor.status === UserStatus.INACTIVE)
      throw new UnprocessableEntityException('This supervisor is deactivated');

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
   * their instructor, a fleet their qualification and managers.
   */
  async registerDriver(organizationId: Types.ObjectId, dto: RegisterDriverDto): Promise<RegisteredDriverDto> {
    const organization = await this.requireRegistry(organizationId);
    // Checked before the driver is created, so a bad id doesn't leave a driver behind
    await this.checkSupervisors(organization, dto);

    // Creates the driver and sends the setup email (409 if the email is taken)
    const driver = await this.authService.inviteUser({
      fullName: dto.name,
      email: dto.email,
      role: UserRole.DRIVER,
      organization: organization._id.toString(),
    });
    await this.applyDriverFields(organization._id, driver._id, dto);
    return this.describeDriver(organization, driver._id);
  }

  /** Changes a driver's name, access, instructor (driving schools) or qualification and managers (fleets). */
  async updateDriver(
    editorId: Types.ObjectId,
    organizationId: Types.ObjectId,
    driverId: Types.ObjectId,
    dto: UpdateDriverDto,
  ): Promise<RegisteredDriverDto> {
    const organization = await this.requireRegistry(organizationId);
    const driver = await this.usersService.findDriverInOrganization(driverId.toString(), organizationId.toString());
    if (!driver) throw new NotFoundException('Driver not found in this organization');
    if (dto.status && driver.status === UserStatus.WAITING_FOR_ACTIVATION) {
      throw invalid('org.errors.notActivated', 'This driver has not activated their account yet');
    }
    await this.checkSupervisors(organization, dto);

    if (dto.name) {
      await this.usersService.updateDriver(driverId.toString(), organizationId.toString(), { fullName: dto.name });
    }
    if (dto.status && dto.status !== driver.status) {
      if (dto.status === UserStatus.INACTIVE) {
        await this.authService.deactivateUser(driverId.toString(), editorId.toString());
      } else {
        await this.authService.reactivateUser(driverId.toString());
      }
    }
    await this.applyDriverFields(organizationId, driverId, dto);
    return this.describeDriver(organization, driverId);
  }

  /** The organization's driver registry (trainees in a driving school), by name, each with their figures. */
  async listDrivers(organizationId: Types.ObjectId): Promise<RegisteredDriverDto[]> {
    const organization = await this.requireRegistry(organizationId);
    return this.describeDrivers(
      organization,
      await this.usersService.findInOrganization(organizationId, [UserRole.DRIVER]),
    );
  }

  /** Instructors a trainee can be assigned to: the driving school's active instructors, by name. */
  listInstructors(organizationId: Types.ObjectId) {
    return this.listSupervisors(
      organizationId,
      OrganizationTypes.DRIVING_SCHOOL,
      'Only driving schools have instructors',
    );
  }

  /** Managers a driver can be assigned to: the fleet's active analysts, by name. */
  listManagers(organizationId: Types.ObjectId) {
    return this.listSupervisors(organizationId, OrganizationTypes.FLEET_COMPANY, 'Only fleets have managers');
  }

  private async listSupervisors(organizationId: Types.ObjectId, type: OrganizationTypes, otherwise: string) {
    const organization = await this.organizationsService.getById(organizationId.toString());
    if (organization.organizationType !== type) throw new ForbiddenException(otherwise);
    const employees = await this.usersService.findInOrganization(organization._id, supervisorRoles(type), {
      includeInactive: false,
    });
    return employees.map((employee) => ({ _id: employee._id.toString(), name: employee.fullName }));
  }

  private async requireRegistry(organizationId: Types.ObjectId) {
    const organization = await this.organizationsService.getById(organizationId.toString());
    if (organization.organizationType === OrganizationTypes.INSURANCE_COMPANY) {
      throw new ForbiddenException('Insurance companies have no driver registry');
    }
    return organization;
  }

  /** 422 unless the fields fit the organization's type and everyone named is an active employee of it. */
  private async checkSupervisors(
    { _id, organizationType }: OrganizationDocument,
    { instructorId, vehicleId, fleet }: DriverLinks,
  ) {
    if (instructorId && organizationType !== OrganizationTypes.DRIVING_SCHOOL) {
      throw invalid('org.drivers.errors.instructor', 'An instructor can only be set in a driving school');
    }
    if (fleet && organizationType !== OrganizationTypes.FLEET_COMPANY) {
      throw invalid('org.drivers.errors.fleetOnly', 'Managers and qualifications can only be set in a fleet company');
    }
    if (vehicleId) {
      const isFleet = organizationType === OrganizationTypes.FLEET_COMPANY;
      if (!isFleet || !(await this.vehiclesService.exists(_id, vehicleId))) {
        throw invalid('org.drivers.errors.vehicle', 'Choose one of your fleet’s vehicles');
      }
    }
    const ids = instructorId ? [instructorId] : (fleet?.managerIds ?? []);
    if (!ids.length) return;
    const employees = await this.usersService.findInOrganization(_id, supervisorRoles(organizationType), {
      includeInactive: false,
    });
    if (employees.filter((employee) => ids.includes(employee._id.toString())).length !== ids.length) {
      throw invalid(
        instructorId ? 'org.drivers.errors.instructor' : 'org.drivers.errors.manager',
        'Instructor or manager not found in this organization',
      );
    }
  }

  /** Saves the instructor or the fleet fields, if they were sent. */
  private async applyDriverFields(
    organization: Types.ObjectId,
    driver: Types.ObjectId,
    { instructorId, vehicleId, fleet }: DriverLinks,
  ) {
    if (vehicleId !== undefined) {
      const usualVehicle = vehicleId ? new Types.ObjectId(vehicleId) : null;
      await this.usersService.updateDriver(driver.toString(), organization.toString(), { usualVehicle });
    }
    if (instructorId) {
      await this.supervisionsRepository.replaceInstructor(organization, driver, new Types.ObjectId(instructorId));
    } else if (instructorId === null) {
      await this.supervisionsRepository.unassign(organization, driver);
    }
    if (fleet) {
      const { managerIds, ...qualification } = fleet;
      await this.usersService.updateDriver(driver.toString(), organization.toString(), qualification);
      await this.supervisionsRepository.unassign(organization, driver);
      const managers = managerIds.map((id) => new Types.ObjectId(id));
      if (managers.length) await this.supervisionsRepository.assignManagers(organization, driver, managers);
    }
  }

  private async describeDriver(organization: OrganizationDocument, driverId: Types.ObjectId) {
    const driver = await this.usersService.findDriverInOrganization(driverId.toString(), organization._id.toString());
    if (!driver) throw new NotFoundException('Driver not found in this organization');
    const [described] = await this.describeDrivers(organization, [driver]);
    return described;
  }

  /** The web app's RegisteredDriverDto of each driver. */
  private async describeDrivers(
    { _id, organizationType }: OrganizationDocument,
    drivers: UserDocument[],
  ): Promise<RegisteredDriverDto[]> {
    const ids = drivers.map((driver) => driver._id);
    const [supervisions, figures, vehicles] = await Promise.all([
      this.supervisionsRepository.findForDrivers(_id, ids),
      this.tripsWebService.driverFigures(_id, ids),
      this.vehiclesService.findLabels(drivers.flatMap((driver) => driver.usualVehicle ?? [])),
    ]);
    const isSchool = organizationType === OrganizationTypes.DRIVING_SCHOOL;
    return drivers.map((driver) => {
      // Skips a supervisor whose account is gone
      const supervisors = supervisions.flatMap(({ driver: id, supervisor }) =>
        supervisor && id.equals(driver._id) ? [{ _id: supervisor._id.toString(), name: supervisor.fullName }] : [],
      );
      const { longTermScore, riskLevel, tripCount, lastTripAt } = figures.get(driver._id.toString())!;
      return {
        _id: driver._id.toString(),
        name: driver.fullName,
        email: driver.email,
        status: driver.status,
        instructor: isSchool ? (supervisors[0] ?? null) : null, // driving schools: exactly one, or none yet
        vehicle: vehicles.find((vehicle) => vehicle._id === driver.usualVehicle?.toString()) ?? null,
        fleet: isSchool
          ? null
          : {
              licenseExpiresOn: driver.licenseExpiresOn,
              hazmatQualified: driver.hazmatQualified,
              managers: supervisors,
            },
        employeeAccount: false, // an account here is either an employee or a driver
        summary: { longTermScore, riskLevel, tripCount, lastTripAt },
        createdAt: (driver.get('createdAt') as Date).toISOString(),
      };
    });
  }

  @OnEvent(EMPLOYEE_REMOVED_EVENT, { suppressErrors: false })
  async forgetSupervisor(supervisor: Types.ObjectId): Promise<void> {
    await this.supervisionsRepository.removeSupervisor(supervisor);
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

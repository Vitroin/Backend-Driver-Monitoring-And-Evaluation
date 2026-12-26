import type { DataResponseDto } from '@common';
import { DefectOutcome, Permission, VehicleStatus } from '@common/enums';
import { AccessService, effectivePermissions, scopeMatch, type Viewer } from '@modules/access';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { TripsService } from '@modules/trips/trips.service';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { TransactionService } from '@shared/modules/transactions/transactions.service';
import { Types } from 'mongoose';
import type { DefectDto, DefectsPageDto } from './defect.response';
import { DefectsRepository, type DefectRow } from './defects.repository';
import type { CloseDefectDto, DefectsQueryDto, ReportDefectDto } from './dtos';

/** Fleet companies only. */
@Injectable()
export class DefectsService {
  constructor(
    private readonly defectsRepository: DefectsRepository,
    private readonly tripsService: TripsService,
    private readonly vehiclesService: VehiclesService,
    private readonly accessService: AccessService,
    private readonly organizationsService: OrganizationsService,
    private readonly transactions: TransactionService,
  ) {}

  /** Reported from a trip (planned or driven), so a driver can only report vehicles they were given. */
  async report(viewer: Viewer, tripId: Types.ObjectId, dto: ReportDefectDto): Promise<DataResponseDto<DefectDto>> {
    await this.requireFleet(viewer);
    const { organization, driver, vehicleId } = await this.tripsService.findViewableTrip(viewer, tripId);
    if (!vehicleId) throw new UnprocessableEntityException('This trip has no registered vehicle');

    const { _id } = await this.defectsRepository.create({ organization, driver, vehicle: vehicleId, ...dto });
    return { message: 'Defect reported', data: await this.findOne(_id) };
  }

  /**
   * One page of the defect reports this user may see (see visibleTo), newest first.
   * Can be narrowed to open or closed reports, and to one vehicle; without `open`, both kinds are returned.
   */
  async list(
    viewer: Viewer,
    { open, vehicleId, page, limit }: DefectsQueryDto,
  ): Promise<DataResponseDto<DefectsPageDto>> {
    await this.requireFleet(viewer);

    const filter = await this.visibleTo(viewer);
    if (open === 'true') filter.outcome = null; // still open
    if (open === 'false') filter.outcome = { $ne: null }; // already closed
    if (vehicleId) filter.vehicle = vehicleId;

    const [rows, total] = await Promise.all([
      this.defectsRepository.findWithNames(filter, page, limit),
      this.defectsRepository.count(filter),
    ]);
    return {
      message: 'Defects',
      data: { defects: rows.map(toResponse), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    };
  }

  /** The controller checks VEHICLES_MANAGE. */
  async close(
    viewer: Viewer,
    defectId: Types.ObjectId,
    { outcome, reply }: CloseDefectDto,
  ): Promise<DataResponseDto<DefectDto>> {
    const { organization } = viewer;
    if (!organization || !(await this.defectsRepository.exists({ _id: defectId, organization }))) {
      throw new NotFoundException('Defect not found');
    }

    await this.transactions.run(async () => {
      // "Still open" is part of the filter, so two managers can't both close it
      const defect = await this.defectsRepository.updateOne(
        { _id: defectId, outcome: null },
        { $set: { outcome, reply, closedBy: viewer._id, closedAt: new Date() } },
      );
      if (!defect) throw new ConflictException('This defect is already closed');
      if (outcome === DefectOutcome.SENT_TO_MAINTENANCE) {
        await this.vehiclesService.update(organization, defect.vehicle, { status: VehicleStatus.MAINTENANCE });
      }
    });
    return { message: 'Defect closed', data: await this.findOne(defectId) };
  }

  /**
   * Rejects users whose organization is not a fleet company.
   * The controller's role check can't do this alone: driving school trainees also have the DRIVER role,
   * so only the organization type tells them apart from fleet drivers.
   */
  private async requireFleet({ organization }: Viewer) {
    const company = organization && (await this.organizationsService.findById(organization.toString()));
    if (!company || company.organizationType !== OrganizationTypes.FLEET_COMPANY) {
      throw new ForbiddenException('Only fleet companies have defect reports');
    }
  }

  /**
   * Builds the database filter for the defect reports this user may see:
   * - with VEHICLES_MANAGE: every report in the organization, because they are the ones who close them
   * - other staff: reports from the drivers they can see
   * - drivers: only their own reports
   */
  private async visibleTo(viewer: Viewer): Promise<Record<string, unknown>> {
    if (viewer.organization && effectivePermissions(viewer).includes(Permission.VEHICLES_MANAGE)) {
      return { organization: viewer.organization };
    }
    return scopeMatch(await this.accessService.resolveScope(viewer));
  }

  private async findOne(_id: Types.ObjectId): Promise<DefectDto> {
    const [row] = await this.defectsRepository.findWithNames({ _id });
    if (!row) throw new NotFoundException('Defect not found');
    return toResponse(row);
  }
}

function toResponse({ _id, vehicle, driver, area, note, outcome, reply, createdAt, closedAt }: DefectRow): DefectDto {
  return {
    _id: _id.toString(),
    vehicle: vehicle && { _id: vehicle._id.toString(), label: vehicle.label },
    driver: driver && { _id: driver._id.toString(), name: driver.fullName },
    area,
    note,
    outcome,
    reply,
    createdAt: createdAt.toISOString(),
    closedAt: closedAt?.toISOString() ?? null,
  };
}

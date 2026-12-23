import type { DataResponseDto } from '@common';
import { TripRisk, UserStatus, VehicleStatus } from '@common/enums';
import { AccessService, type DriverScope, scopeMatch, type Viewer } from '@modules/access';
import { riskForScore, roundToOneDecimal } from '@modules/trips/helpers';
import { NO_DRIVING, TripStatsService } from '@modules/trips/stats/trip-stats.service';
import { UsersService } from '@modules/users/users.service';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { FleetQueryDto } from './fleet-query.dto';
import type { FleetDriverDto, FleetOverviewDto, FleetVehicleDto } from './response';

const MAX_HIGH_RISK_DRIVERS = 5;
// Under this distance one incident changes the rate too much to compare drivers
const MIN_RANKED_KM = 100;

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

type VisibleScope = Exclude<DriverScope, { kind: 'none' }>;

/**
 * A fleet's figures over the last N days. The owner and staff with DRIVERS_VIEW get the whole company; other
 * managers get figures from their assigned drivers' trips only.
 */
@Injectable()
export class FleetService {
  constructor(
    private readonly accessService: AccessService,
    private readonly tripStatsService: TripStatsService,
    private readonly usersService: UsersService,
    private readonly vehiclesService: VehiclesService,
  ) {}

  async overview(viewer: Viewer, { days }: FleetQueryDto): Promise<DataResponseDto<FleetOverviewDto>> {
    const scope = await this.visibleScope(viewer);
    const [current, previous, drivers, vehicles] = await Promise.all([
      this.tripStatsService.overall(scopeMatch(scope), daysAgo(days)),
      this.tripStatsService.overall(scopeMatch(scope), daysAgo(days * 2), daysAgo(days)),
      this.driverStats(scope, days),
      this.vehiclesService.list(scope.organization, {}),
    ]);

    const hasBothScores = current.averageScore !== null && previous.averageScore !== null;
    return {
      message: 'Fleet overview',
      data: {
        ...current,
        drivers: drivers.length,
        vehicles: vehicles.data.filter((vehicle) => vehicle.status !== VehicleStatus.RETIRED).length,
        scoreChange: hasBothScores ? roundToOneDecimal(current.averageScore! - previous.averageScore!) : null,
        highRiskDrivers: drivers
          .filter((driver) => driver.risk === TripRisk.HIGH)
          .sort((a, b) => a.averageScore! - b.averageScore!)
          .slice(0, MAX_HIGH_RISK_DRIVERS),
      },
    };
  }

  /** Ranked drivers first, safest at the top; then the ones with too little distance, by name. */
  async drivers(viewer: Viewer, { days }: FleetQueryDto): Promise<DataResponseDto<FleetDriverDto[]>> {
    const drivers = await this.driverStats(await this.visibleScope(viewer), days);
    const unranked = drivers.filter((driver) => driver.distanceKm < MIN_RANKED_KM);
    const ranked = drivers
      .filter((driver) => driver.distanceKm >= MIN_RANKED_KM)
      .sort((a, b) => a.incidentsPer100Km! - b.incidentsPer100Km!);
    // Drivers with the same rate share a rank
    const rates = ranked.map((driver) => driver.incidentsPer100Km);

    return {
      message: 'Fleet drivers',
      data: [
        ...ranked.map((driver) => ({ ...driver, rank: rates.indexOf(driver.incidentsPer100Km) + 1 })),
        ...unranked.map((driver) => ({ ...driver, rank: null })),
      ],
    };
  }

  /** Every vehicle of the company, by label, with the figures from the trips the viewer can see. */
  async vehicles(viewer: Viewer, { days }: FleetQueryDto): Promise<DataResponseDto<FleetVehicleDto[]>> {
    const scope = await this.visibleScope(viewer);
    const [vehicles, stats] = await Promise.all([
      this.vehiclesService.list(scope.organization, {}),
      this.tripStatsService.per('vehicleId', scopeMatch(scope), daysAgo(days)),
    ]);
    return {
      message: 'Fleet vehicles',
      data: vehicles.data.map(({ _id, label, plate, status }) => ({
        _id,
        label,
        plate,
        status,
        ...(stats.get(_id) ?? NO_DRIVING),
      })),
    };
  }

  /** The drivers in scope, by name, with their figures and risk level. Deactivated accounts are left out. */
  private async driverStats(scope: VisibleScope, days: number) {
    const [drivers, stats] = await Promise.all([
      this.usersService.findDrivers(scope.organization, scope.kind === 'drivers' ? scope.drivers : undefined),
      this.tripStatsService.per('driver', scopeMatch(scope), daysAgo(days)),
    ]);
    return drivers
      .filter((driver) => driver.status !== UserStatus.INACTIVE)
      .map((driver) => {
        const _id = driver._id.toString();
        const figures = stats.get(_id) ?? NO_DRIVING;
        const risk = figures.averageScore === null ? null : riskForScore(figures.averageScore);
        return { _id, name: driver.fullName, risk, ...figures };
      });
  }

  private async visibleScope(viewer: Viewer): Promise<VisibleScope> {
    const scope = await this.accessService.resolveScope(viewer);
    if (scope.kind === 'none') throw new NotFoundException('Organization not found');
    return scope;
  }
}

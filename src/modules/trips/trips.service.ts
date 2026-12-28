import type { DataResponseDto } from '@common';
import { IncidentType, Permission, ReviewStatus, UserRole } from '@common/enums';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Types } from 'mongoose';
import { type TripsFilterDto } from './dtos/trips-filter.dto';
import { riskForScore, roundToOneDecimal } from './helpers/trip-scoring';
import type { AccelerationPointDto, IncidentsListDto, SpeedPointDto, SteeringPointDto, TripOverallDto, TripTotalsDto } from './response';
import { TripsRepository } from './trips.repository';
import { AccessService, canViewTrips, effectivePermissions, inScope, scopeMatch, type Viewer } from '@modules/access';
import type { IncidentsListQueryDto, TripsListQueryDto } from './dtos/trips-query.dto';
import { TransactionService } from '@shared/modules/transactions/transactions.service';
import type { ReviewEventDto } from './dtos/review-event.dto';

@Injectable()
export class TripsService {
  constructor(
    private readonly tripsRepository: TripsRepository,
    private readonly incidentsService: IncidentsService,
    private readonly accessService: AccessService,
    private readonly transactions: TransactionService,
  ) {}

  //---------- used by the Trip Dashboard ----------
  async getTelemetry(
    viewer: Viewer,
    tripId: Types.ObjectId,
  ): Promise<
    DataResponseDto<{ speeds: SpeedPointDto[]; accelerations: AccelerationPointDto[]; steerings: SteeringPointDto[] }>
  > {
    await this.findViewableTrip(viewer, tripId);

    const { speeds, accelerations, steerings } = await this.tripsRepository.findTelemetry(tripId);
    return {
      message: 'Trip telemetry',
      data: {
        speeds: speeds.map((s) => ({ time: s.time, speed: s.speed })),
        accelerations: accelerations.map((a) => ({ time: a.time, acceleration: a.acceleration })),
        steerings: steerings.map((s) => ({ time: s.time, steeringWheelAngle: s.steeringWheelAngle })),
      },
    };
  }

  //---------- Used By the Trip Report Dashboard's ----------------
  async getTrip(viewer: Viewer, tripId: Types.ObjectId): Promise<DataResponseDto<TripOverallDto>> {
    await this.findViewableTrip(viewer, tripId);

    const trip = await this.tripsRepository.findByIdWithDriver(tripId);
    if (!trip) throw new NotFoundException('Trip not found');

    const {
      startedAt,
      vehicle,
      driver,
      durationSeconds,
      distanceKm,
      averageSpeedKmh,
      topSpeedKmh,
      eventsCount,
      score,
    } = trip;
    return {
      message: 'Trip statistics',
      data: {
        startedAt: startedAt.toISOString(),
        vehicle,
        driverName: driver?.fullName ?? null,
        durationSeconds,
        distanceKm,
        averageSpeedKmh,
        topSpeedKmh,
        eventsCount,
        score,
        risk: typeof score === 'number' ? riskForScore(score) : null,
      },
    };
  }

  async incidentAnalysis(viewer: Viewer, tripId: Types.ObjectId) {
    await this.findViewableTrip(viewer, tripId);

    // Events dismissed as false detections don't count, so the breakdown matches the score
    const incidents = (await this.incidentsService.findByTrip(tripId)).filter(
      (incident) => incident.review?.status !== ReviewStatus.FALSE_POSITIVE,
    );
    const analysis = Object.values(IncidentType).map((incidentType) => {
      const ofType = incidents.filter((incident) => incident.type === incidentType);
      return {
        incidentType,
        count: ofType.length,
        totalDeduction: roundToOneDecimal(ofType.reduce((sum, incident) => sum + incident.pointsDeducted, 0)),
      };
    });

    return { message: 'Incident analysis', data: analysis };
  }

  //---------- -------------- ----------

  // Totals over the driver's completed trips, plus how the last trip compares with the last 5
  async getTotals(driverId: string): Promise<DataResponseDto<TripTotalsDto>> {
    const [totals, [lastTrip], [recentAverage]] = await Promise.all([
      this.tripsRepository.getTotals(driverId),
      this.tripsRepository.findRecentTrip(driverId, 1),
      this.tripsRepository.averageRecentTripScore(driverId, 5),
    ]);

    const lastTripScore = lastTrip?.score ?? null;
    const difference =
      lastTripScore !== null && recentAverage ? roundToOneDecimal(lastTripScore - recentAverage.averageScore) : null;

    return { message: 'Trip totals', data: { ...totals, lastTripScore, difference } };
  }

  async filterTrips(driverId: string, dto: TripsFilterDto) {
    const { trips, total } = await this.tripsRepository.filterTrips(driverId, dto);
    return {
      message: 'Filtered trips',
      data: {
        trips,
        pagination: { page: dto.page, limit: dto.limit, total, totalPages: Math.ceil(total / dto.limit) },
      },
    };
  }

  //--------------------------------------------------------

  // Average of the last 5 scored trips minus the average of the first 5; null until the driver has one
  async changeSinceStart(driverId: string) {
    const [recent] = await this.tripsRepository.averageRecentTripScore(driverId, 5);
    const [first] = await this.tripsRepository.averageLastTripScore(driverId, 5);

    return recent && first ? roundToOneDecimal(recent.averageScore - first.averageScore) : null;
  }

  async progressComponentsData(driverId: string) {
    const [recent] = await this.tripsRepository.averageRecentTripScore(driverId, 5);
    const changeSinceStart = await this.changeSinceStart(driverId);
    const [longTermAverage] = await this.tripsRepository.averageLongTermScore(driverId);
    const [bestTrip] = await this.tripsRepository.bestTripScore(driverId);

    return {
      message: 'Progress components data',
      data: {
        recentAverage: recent?.averageScore ?? null,
        changeSinceStart,
        longTermAverage: longTermAverage?.averageScore ?? null,
        bestTrip: bestTrip?.bestScore ?? null,
      },
    };
  }

  // Used by the reports module
  async averageLongTermScore(driverId: string) {
    return this.tripsRepository.averageLongTermScore(driverId);
  }

  async progressGraph(driverId: string) {
    const [graphData] = await this.tripsRepository.progressGraph(driverId);
    return {
      message: 'Progress graph data',
      data: graphData?.trips ?? [],
    };
  }

  //---------- Event review (PATCH /events/:id/review) ----------

  // A driving school reviews with EVALUATIONS_MANAGE, a fleet with INCIDENTS_MANAGE (to mark false detections).
  // Marking an event FALSE_POSITIVE takes it out of the trip's score, so the trip is re-scored here.
  async reviewEvent(viewer: Viewer, incidentId: Types.ObjectId, dto: ReviewEventDto) {
    const held = effectivePermissions(viewer);
    if (!held.includes(Permission.EVALUATIONS_MANAGE) && !held.includes(Permission.INCIDENTS_MANAGE)) {
      throw new ForbiddenException('You are not allowed to do this');
    }

    const incident = await this.incidentsService.findById(incidentId);
    if (!incident) throw new NotFoundException('Event not found');
    // Same rule as the trip: a viewer who can't see the trip can't review its events
    await this.findViewableTrip(viewer, incident.trip);

    // Reviewing an event also settles the driver's dispute, if one is open
    const hasOpenDispute = !!incident.dispute?.open;
    if (dto.reply && !hasOpenDispute) throw new UnprocessableEntityException('There is no open dispute to reply to');

    return this.transactions.run(async () => {
      const { status, comment, action, reply } = dto;
      const review = { status, comment, action, reviewer: viewer._id, reviewedAt: new Date() };
      const updated = await this.incidentsService.setReview(incidentId, review, hasOpenDispute ? reply : undefined);

      // Re-score from the events that still count (simplified: each event keeps its stored pointsDeducted)
      const { points, count } = await this.incidentsService.countedSummary(incident.trip);
      await this.tripsRepository.updateById(incident.trip.toString(), {
        score: roundToOneDecimal(Math.max(0, 100 - points)),
        eventsCount: count,
      });

      return { message: 'Event reviewed', data: updated };
    });
  }

  // A trip the viewer may not see gets the same 404 as a missing one, so trip ids can't be probed.
  // Drivers see their own trips; staff also need TRIPS_VIEW, so insurers (never offered it) see none.
  async findViewableTrip(viewer: Viewer, tripId: Types.ObjectId) {
    const [trip, scope] = await Promise.all([
      this.tripsRepository.findMapTrip(tripId),
      this.accessService.resolveScope(viewer),
    ]);
    if (!trip) throw new NotFoundException('Trip not found');
    if (!canViewTrips(viewer) || !inScope(scope, trip)) throw new NotFoundException('Trip not found');
    return trip;
  }

  /**
   * The driver whose dashboard is asked for. "me" is the logged-in driver. Otherwise drivers may only name
   * themselves, and staff need TRIPS_VIEW and the driver inside their DriverScope. Anything else is a 404.
   */
  async resolveDashboardDriver(viewer: Viewer, driverId: string): Promise<string> {
    if (driverId === 'me') {
      if (viewer.role !== UserRole.DRIVER) throw new NotFoundException('Driver not found');
      return viewer._id.toString();
    }

    if (!canViewTrips(viewer) || !(await this.accessService.canSeeDriver(viewer, new Types.ObjectId(driverId)))) {
      throw new NotFoundException('Driver not found');
    }
    return driverId;
  }

  /** Trips the viewer can see across their scope (or one driver in it), sorted and paginated. */
  async listTrips(viewer: Viewer, { driverId, ...query }: TripsListQueryDto) {
    const match = await this.listMatch(viewer, driverId);
    const tripIds = query.eventType && (await this.incidentsService.findTripIds(match, query.eventType));
    const { trips, total } = await this.tripsRepository.listTrips(match, { ...query, tripIds });
    return {
      message: 'Trips',
      data: {
        trips,
        pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
      },
    };
  }

  /** Incidents across the viewer's scope (or one driver or vehicle in it), paginated, each with the driver's name. */
  async listIncidents(
    viewer: Viewer,
    { driverId, vehicleId, tripId, ...query }: IncidentsListQueryDto,
  ): Promise<DataResponseDto<IncidentsListDto>> {
    const match = await this.listMatch(viewer, driverId);
    if (vehicleId) {
      // Incidents don't store their vehicle, so go through its trips
      match.trip = { $in: await this.tripsRepository.findIds({ ...match, vehicleId, ...(tripId && { _id: tripId }) }) };
    } else if (tripId) {
      match.trip = new Types.ObjectId(tripId);
    }

    const { message, data } = await this.incidentsService.getScopedIncidents(match, query);
    const { page, limit } = query;
    return {
      message,
      data: { ...data, pagination: { page, limit, total: data.total, totalPages: Math.ceil(data.total / limit) } },
    };
  }

  /**
   * The filter for a list: the viewer's DriverScope, narrowed to one driver if asked (404 if that driver isn't
   * visible). Staff need TRIPS_VIEW; drivers always see only themselves.
   */
  private async listMatch(viewer: Viewer, driverId?: string): Promise<Record<string, unknown>> {
    if (!canViewTrips(viewer)) {
      throw new ForbiddenException('Needs trips_view');
    }
    const match = scopeMatch(await this.accessService.resolveScope(viewer));
    if (driverId) match.driver = new Types.ObjectId(await this.resolveDashboardDriver(viewer, driverId));
    return match;
  }
}

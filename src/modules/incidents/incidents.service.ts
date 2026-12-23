import type { DataResponseDto } from '@common';
import { ReviewStatus } from '@common/enums';
import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { IncidentsRepository } from './incidents.repository';
import type { IncidentRow, TripIncidentFilter } from './incidents.types';
import type { IncidentsOverviewDto } from './response/incidents-overall.response';
import type { MyIncidentsQueryDto } from './dtos/my-incidents.query';
import type { IncidentReview } from './incidents.model';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

/** GET /incidents: the drivers' filters, plus the review status and paging. */
export type ScopedIncidentsQuery = MyIncidentsQueryDto & { reviewStatus?: ReviewStatus; page?: number };

@Injectable()
export class IncidentsService {
  constructor(private readonly incidentsRepository: IncidentsRepository) {}

  // Main Dashboard, Trip Report, car widget and major events all use this, each with different filters
  getMyIncidents(driverId: string, query: MyIncidentsQueryDto): Promise<DataResponseDto<IncidentsOverviewDto>> {
    return this.overview({ driver: new Types.ObjectId(driverId) }, query, false);
  }

  /** Staff lists: incidents across the drivers matched by `scope` (scopeMatch()), each with the driver's name. */
  getScopedIncidents(
    scope: Record<string, unknown>,
    query: ScopedIncidentsQuery,
  ): Promise<DataResponseDto<IncidentsOverviewDto>> {
    return this.overview(scope, query, true);
  }

  private async overview(
    match: Record<string, unknown>,
    { tripId, sinceDays, severity, limit, reviewStatus, page = 1 }: ScopedIncidentsQuery,
    withDriverName: boolean,
  ): Promise<DataResponseDto<IncidentsOverviewDto>> {
    const { incidents, total, byType } = await this.incidentsRepository.findOverview(
      {
        match,
        trip: tripId,
        since: sinceDays ? daysAgo(sinceDays) : undefined,
        severities: severity,
        reviewStatus,
      },
      limit,
      { withDriverName, skip: (page - 1) * limit },
    );

    return {
      message: 'Incidents',
      data: {
        incidents: incidents.map((i) => ({
          id: i._id.toString(),
          tripId: i.trip.toString(),
          ...(withDriverName && { driverId: i.driver.toString(), driverName: i.driverName ?? null }),
          type: i.type,
          severity: i.severity,
          occurredAt: i.occurredAt.toISOString(),
          location: i.location,
          speedKmh: i.speedKmh,
          clipUrl: i.clipUrl,
          pointsDeducted: i.pointsDeducted,
          reviewStatus: i.review?.status ?? ReviewStatus.PENDING,
        })),
        total,
        byType,
      },
    };
  }

  // ---------- used by other modules ----------

  // One trip's incidents, oldest first (the trip map's markers and timeline)
  findByTrip(tripId: Types.ObjectId, filter?: TripIncidentFilter): Promise<IncidentRow[]> {
    return this.incidentsRepository.findByTrip(tripId, filter);
  }

  findById(id: Types.ObjectId) {
    return this.incidentsRepository.findById(id.toString());
  }

  // Used by TripsService.reviewEvent, which re-scores the trip afterwards
  setReview(id: Types.ObjectId, review: IncidentReview) {
    return this.incidentsRepository.setReview(id, review);
  }

  countedSummary(tripId: Types.ObjectId) {
    return this.incidentsRepository.countedSummary(tripId);
  }
}

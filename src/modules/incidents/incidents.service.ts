import type { DataResponseDto } from '@common';
import { type IncidentType, ReviewStatus } from '@common/enums';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { IncidentsRepository } from './incidents.repository';
import type { IncidentRow, TripIncidentFilter } from './incidents.types';
import type { IncidentsOverviewDto } from './response/incidents-overall.response';
import type { MyIncidentsQueryDto } from './dtos/my-incidents.query';
import type { Incident, IncidentReview } from './incidents.model';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

/** GET /incidents: the drivers' filters, plus the review status, open disputes and paging. */
export type ScopedIncidentsQuery = MyIncidentsQueryDto & { reviewStatus?: ReviewStatus; disputed?: 'true'; page?: number };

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
    { tripId, sinceDays, severity, limit, reviewStatus, disputed, page = 1 }: ScopedIncidentsQuery,
    withDriverName: boolean,
  ): Promise<DataResponseDto<IncidentsOverviewDto>> {
    const { incidents, total, byType } = await this.incidentsRepository.findOverview(
      {
        match,
        trip: tripId,
        since: sinceDays ? daysAgo(sinceDays) : undefined,
        severities: severity,
        reviewStatus,
        disputed: disputed === 'true',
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
          action: i.review?.action ?? null,
          dispute: i.dispute
            ? { comment: i.dispute.comment, open: i.dispute.open, reply: i.dispute.reply, disputedAt: i.dispute.disputedAt.toISOString() }
            : null,
        })),
        total,
        byType,
      },
    };
  }

  /** A driver disagrees with one of their own events. Staff answer it by reviewing the event. */
  async dispute(driverId: Types.ObjectId, id: Types.ObjectId, comment: string): Promise<{ message: string }> {
    const incident = await this.incidentsRepository.findOne({ _id: id, driver: driverId });
    if (!incident) throw new NotFoundException('Event not found');
    if (!(await this.incidentsRepository.addDispute(id, comment))) {
      throw new ConflictException('This event was already disputed or dismissed');
    }
    return { message: 'Dispute sent' };
  }

  // ---------- used by other modules ----------

  // One trip's incidents, oldest first (the trip map's markers and timeline)
  findByTrip(tripId: Types.ObjectId, filter?: TripIncidentFilter): Promise<IncidentRow[]> {
    return this.incidentsRepository.findByTrip(tripId, filter);
  }

  /** The trips with at least one incident of this type. `scope` is a scopeMatch(): incidents copy both of its fields. */
  findTripIds(scope: Record<string, unknown>, type: IncidentType): Promise<Types.ObjectId[]> {
    return this.incidentsRepository.findTripIds({ ...scope, type });
  }

  findById(id: Types.ObjectId) {
    return this.incidentsRepository.findById(id.toString());
  }

  // Used by TripsService.reviewEvent, which re-scores the trip afterwards
  setReview(id: Types.ObjectId, review: IncidentReview, disputeReply?: string | null) {
    return this.incidentsRepository.setReview(id, review, disputeReply);
  }

  /** The incidents found in a trip, when it is processed. */
  createMany(incidents: Partial<Incident>[]): Promise<void> {
    return this.incidentsRepository.createMany(incidents);
  }

  countedSummary(tripId: Types.ObjectId) {
    return this.incidentsRepository.countedSummary(tripId);
  }
}

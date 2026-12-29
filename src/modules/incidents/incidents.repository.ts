import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { ReviewStatus } from '@common/enums';
import { Incident, IncidentReview } from './incidents.model';
import type { IncidentOverview, IncidentOverviewFilter, IncidentRow, TripIncidentFilter } from './incidents.types';

@Injectable()
export class IncidentsRepository extends BaseRepository<Incident> {
  constructor(@InjectModel(Incident.name) private readonly incidentModel: Model<Incident>) {
    super(incidentModel);
  }

  /** The distinct trips of the matching incidents. */
  findTripIds(filter: QueryFilter<Incident>): Promise<Types.ObjectId[]> {
    return this.incidentModel.distinct('trip', filter).exec();
  }

  // One query for both the list (`limit` by points, after `skip`) and the counts (all matching incidents).
  // `match` is one driver (uses the { driver, occurredAt } index) or a DriverScope for staff lists.
  // aggregate() doesn't auto-cast strings to ObjectId like find() does, so `match` must hold ObjectIds.
  async findOverview(
    { match, trip, since, severities, reviewStatus, disputed }: IncidentOverviewFilter,
    limit: number,
    { withDriverName = false, skip = 0 } = {},
  ) {
    const [result] = await this.incidentModel
      .aggregate<IncidentOverview>([
        {
          $match: {
            ...match,
            ...(trip ? { trip: new Types.ObjectId(trip) } : {}),
            ...(since ? { occurredAt: { $gte: since } } : {}),
            ...(severities?.length ? { severity: { $in: severities } } : {}),
            // Events dismissed as false detections don't count, unless they are asked for
            'review.status': reviewStatus ?? { $ne: ReviewStatus.FALSE_POSITIVE },
            ...(disputed ? { 'dispute.open': true } : {}),
          },
        },
        {
          $facet: {
            incidents: [
              // _id as tie-breaker so pages don't overlap
              { $sort: { pointsDeducted: -1, occurredAt: -1, _id: -1 } },
              { $skip: skip },
              { $limit: limit },
              {
                $project: {
                  trip: 1,
                  driver: 1,
                  type: 1,
                  severity: 1,
                  occurredAt: 1,
                  location: 1,
                  speedKmh: 1,
                  clipUrl: 1,
                  pointsDeducted: 1,
                  'review.status': 1,
                  'review.action': 1,
                  dispute: 1,
                },
              },
              // Staff lists: the driver's name, looked up only for the incidents returned
              ...(withDriverName
                ? [
                    {
                      $lookup: {
                        from: 'users',
                        localField: 'driver',
                        foreignField: '_id',
                        pipeline: [{ $project: { fullName: 1 } }],
                        as: 'driverInfo',
                      },
                    },
                    { $set: { driverName: { $ifNull: [{ $first: '$driverInfo.fullName' }, null] } } },
                    { $project: { driverInfo: 0 } },
                  ]
                : []),
            ],
            byType: [
              { $group: { _id: '$type', count: { $sum: 1 }, pointsLost: { $sum: '$pointsDeducted' } } },
              { $project: { _id: 0, type: '$_id', count: 1, pointsLost: 1 } },
              { $sort: { pointsLost: -1 } },
            ],
            total: [{ $count: 'value' }],
          },
        },
        // $count returns [] when nothing matched, so turn it into 0
        { $project: { incidents: 1, byType: 1, total: { $ifNull: [{ $first: '$total.value' }, 0] } } },
      ])
      .exec();

    return result; // $facet always returns exactly one document, even when nothing matched
  }

  async createMany(incidents: Partial<Incident>[]): Promise<void> {
    await this.incidentModel.insertMany(incidents);
  }

  // A trip's incidents, oldest first, optionally only one type and/or severity (used by the trip map)
  findByTrip(tripId: string | Types.ObjectId, { eventType, severity, driver }: TripIncidentFilter = {}) {
    const filter: QueryFilter<Incident> = { trip: tripId };
    if (eventType) filter.type = eventType;
    if (severity) filter.severity = severity;
    if (driver) filter.driver = driver;

    return this.incidentModel
      .find(filter)
      .select('trip type severity occurredAt location speedKmh clipUrl pointsDeducted review durationMs verified peak threshold penalty')
      .sort({ occurredAt: 1 })
      .lean<IncidentRow[]>()
      .exec();
  }

  // Event review: replaces the review, settles the dispute if there is one, and returns the updated incident
  setReview(id: Types.ObjectId, review: IncidentReview, disputeReply?: string | null) {
    const settled = disputeReply === undefined ? {} : { 'dispute.open': false, 'dispute.reply': disputeReply };
    return this.updateById(id.toString(), { $set: { review, ...settled } });
  }

  // null when the event was already disputed, or already dismissed as a false detection
  addDispute(id: Types.ObjectId, comment: string) {
    return this.updateOne(
      { _id: id, dispute: null, 'review.status': { $ne: ReviewStatus.FALSE_POSITIVE } },
      { $set: { dispute: { comment, disputedAt: new Date(), open: true, reply: null } } },
    );
  }

  // Points lost and number of events over the trip's events that still count (not FALSE_POSITIVE)
  async countedSummary(trip: Types.ObjectId): Promise<{ points: number; count: number }> {
    const [row] = await this.incidentModel
      .aggregate<{ points: number; count: number }>([
        { $match: { trip, 'review.status': { $ne: ReviewStatus.FALSE_POSITIVE } } },
        { $group: { _id: null, points: { $sum: '$pointsDeducted' }, count: { $sum: 1 } } },
      ])
      .exec();
    return { points: row?.points ?? 0, count: row?.count ?? 0 };
  }
}

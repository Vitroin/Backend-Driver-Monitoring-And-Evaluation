import { type IncidentSeverity, type IncidentType, ReviewStatus, TripStatus } from '@common/enums';
import { Incident } from '@modules/incidents/incidents.model';
import { User } from '@modules/users/user.model';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type PipelineStage, Types } from 'mongoose';
import { Trip } from '../trips.model';

export type NamedUser = { _id: Types.ObjectId; fullName: string };
export type TripRow = Trip & {
  _id: Types.ObjectId;
  driverUser?: NamedUser;
  evaluatorUser?: NamedUser;
  declaredByUser?: NamedUser;
  counts: { type: IncidentType; count: number }[];
};
export type EventRow = Incident & {
  _id: Types.ObjectId;
  driverUser?: NamedUser;
  reviewerUser?: NamedUser;
  tripStartedAt?: Date;
};
export type ScoredTripRow = Pick<Trip, 'driver' | 'startedAt' | 'durationSeconds' | 'distanceKm'> & {
  _id: Types.ObjectId;
  score: number;
};

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const userOf = (localField: string, as: string): PipelineStage.FacetPipelineStage[] => [
  { $lookup: { from: 'users', localField, foreignField: '_id', pipeline: [{ $project: { fullName: 1 } }], as } },
  { $set: { [as]: { $first: `$${as}` } } },
];

/** The queries behind the web app's lists. `match` is always the viewer's scope (scopeMatch()). */
@Injectable()
export class TripsWebRepository {
  constructor(
    @InjectModel(Trip.name) private readonly tripModel: Model<Trip>,
    @InjectModel(Incident.name) private readonly incidentModel: Model<Incident>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
  ) {}

  /** One page of trips with the names and the incidents counted per type, and how many trips match. */
  async findTrips(
    filter: Record<string, unknown>,
    { field, direction, page, limit }: { field: string; direction: 1 | -1; page: number; limit: number },
  ): Promise<{ trips: TripRow[]; total: number }> {
    const [trips, total] = await Promise.all([
      this.tripModel
        .aggregate<TripRow>([
          { $match: filter },
          // _id as tie-breaker so pages don't overlap
          { $sort: { [field]: direction, _id: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { tripSpeeds: 0, tripAccelerations: 0, steeringWheelAngle: 0 } },
          {
            $lookup: {
              from: 'incidents',
              localField: '_id',
              foreignField: 'trip',
              pipeline: [
                { $match: { 'review.status': { $ne: ReviewStatus.FALSE_POSITIVE } } },
                { $group: { _id: '$type', count: { $sum: 1 } } },
                { $project: { _id: 0, type: '$_id', count: 1 } },
              ],
              as: 'counts',
            },
          },
          ...userOf('driver', 'driverUser'),
          ...userOf('decision.evaluator', 'evaluatorUser'),
          ...userOf('declaredBy', 'declaredByUser'),
        ])
        .exec(),
      this.tripModel.countDocuments(filter).exec(),
    ]);
    return { trips, total };
  }

  /** A filter for the trips whose code, vehicle or driver's name contains the text. */
  async searchFilter(organization: Types.ObjectId, text: string): Promise<Record<string, unknown>> {
    const pattern = { $regex: escapeRegex(text), $options: 'i' };
    const drivers = await this.userModel.distinct('_id', { organization, fullName: pattern }).exec();
    return { $or: [{ code: pattern }, { vehicle: pattern }, { driver: { $in: drivers } }] };
  }

  /** Every incident matching the filter, in this order. */
  findAllEvents(match: Record<string, unknown>, sort: Record<string, 1 | -1>, limit?: number): Promise<EventRow[]> {
    return this.incidentModel
      .aggregate<EventRow>([
        { $match: match },
        { $sort: { ...sort, _id: -1 } },
        ...(limit ? [{ $limit: limit }] : []),
        ...userOf('driver', 'driverUser'),
        ...userOf('review.reviewer', 'reviewerUser'),
        {
          $lookup: {
            from: 'trips',
            localField: 'trip',
            foreignField: '_id',
            pipeline: [{ $project: { startedAt: 1 } }],
            as: 'tripInfo',
          },
        },
        { $set: { tripStartedAt: { $first: '$tripInfo.startedAt' } } },
        { $project: { tripInfo: 0 } },
      ])
      .exec();
  }

  /** The incidents that cost points, most points first. */
  findEvents(
    match: Record<string, unknown>,
    { limit, minSeverity, from }: { limit: number; minSeverity: IncidentSeverity; from?: Date },
  ): Promise<EventRow[]> {
    const counted = {
      ...match,
      severity: { $gte: minSeverity },
      pointsDeducted: { $gt: 0 },
      'review.status': { $ne: ReviewStatus.FALSE_POSITIVE },
      ...(from && { occurredAt: { $gte: from } }),
    };
    return this.findAllEvents(counted, { pointsDeducted: -1, occurredAt: -1 }, limit);
  }

  /** The driver's last completed trips before this moment, newest first, with the types of their counted incidents. */
  findEarlierTrips(organization: Types.ObjectId, driver: Types.ObjectId, before: Date, limit: number) {
    return this.tripModel
      .aggregate<{ score: number | null; types: IncidentType[] }>([
        { $match: { organization, driver, status: TripStatus.COMPLETED, startedAt: { $lt: before } } },
        { $sort: { startedAt: -1 } },
        { $limit: limit },
        {
          $lookup: {
            from: 'incidents',
            localField: '_id',
            foreignField: 'trip',
            pipeline: [
              { $match: { pointsDeducted: { $gt: 0 }, 'review.status': { $ne: ReviewStatus.FALSE_POSITIVE } } },
              { $project: { type: 1 } },
            ],
            as: 'incidents',
          },
        },
        { $project: { _id: 0, score: 1, types: '$incidents.type' } },
      ])
      .exec();
  }

  /** These drivers' completed, scored trips in the organization, newest first. */
  findScoredTrips(organization: Types.ObjectId, drivers: Types.ObjectId[]): Promise<ScoredTripRow[]> {
    return this.tripModel
      .find(
        { organization, driver: { $in: drivers }, status: TripStatus.COMPLETED, score: { $ne: null } },
        { driver: 1, startedAt: 1, durationSeconds: 1, distanceKm: 1, score: 1 },
      )
      .sort({ startedAt: -1, _id: -1 })
      .lean<ScoredTripRow[]>()
      .exec();
  }

  /** Points a driver lost per incident type, most first. */
  pointsByType(organization: Types.ObjectId, driver: Types.ObjectId) {
    return this.incidentModel
      .aggregate<{ type: IncidentType; count: number; penalty: number }>([
        {
          $match: {
            organization,
            driver,
            pointsDeducted: { $gt: 0 },
            'review.status': { $ne: ReviewStatus.FALSE_POSITIVE },
          },
        },
        { $group: { _id: '$type', count: { $sum: 1 }, penalty: { $sum: '$pointsDeducted' } } },
        { $project: { _id: 0, type: '$_id', count: 1, penalty: { $round: ['$penalty', 1] } } },
        { $sort: { penalty: -1 } },
      ])
      .exec();
  }
}

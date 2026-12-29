import { type IncidentType, ReviewStatus, TripStatus } from '@common/enums';
import { Trip } from '@modules/trips/trips.model';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

export type DrivenTrip = Pick<Trip, 'driver' | 'vehicle' | 'startedAt' | 'declaration' | 'score'> & {
  _id: Types.ObjectId;
  vehicleId: Types.ObjectId | null;
  distanceKm: number;
  durationSeconds: number;
  types: IncidentType[]; // one entry per incident that counts
};

@Injectable()
export class AnalyticsRepository {
  constructor(@InjectModel(Trip.name) private readonly tripModel: Model<Trip>) {}

  /** Completed trips matching a scope, each with the incidents that count. */
  findDriven(match: Record<string, unknown>, since?: Date): Promise<DrivenTrip[]> {
    return this.tripModel
      .aggregate<DrivenTrip>([
        { $match: { ...match, status: TripStatus.COMPLETED, ...(since && { startedAt: { $gte: since } }) } },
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
        {
          $project: {
            driver: 1,
            vehicle: 1,
            vehicleId: 1,
            startedAt: 1,
            declaration: 1,
            score: 1,
            distanceKm: { $ifNull: ['$distanceKm', 0] },
            durationSeconds: { $ifNull: ['$durationSeconds', 0] },
            types: '$incidents.type',
          },
        },
      ])
      .exec();
  }

  /** When each vehicle last drove, by its id. */
  async lastTrips(match: Record<string, unknown>): Promise<Map<string, Date>> {
    const rows = await this.tripModel
      .aggregate<{ _id: Types.ObjectId; at: Date }>([
        {
          $match: { ...match, vehicleId: { $ne: null }, status: { $nin: [TripStatus.PLANNED, TripStatus.CANCELLED] } },
        },
        { $group: { _id: '$vehicleId', at: { $max: '$startedAt' } } },
      ])
      .exec();
    return new Map(rows.map(({ _id, at }) => [_id.toString(), at]));
  }
}

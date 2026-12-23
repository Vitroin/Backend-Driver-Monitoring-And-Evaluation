import { TripStatus } from '@common/enums';
import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Trip } from '../trips.model';

export type TripSums = {
  _id: Types.ObjectId | null;
  trips: number;
  distanceKm: number;
  durationSeconds: number;
  incidents: number;
  averageScore: number;
  lastTripAt: Date;
};

@Injectable()
export class TripStatsRepository extends BaseRepository<Trip> {
  constructor(@InjectModel(Trip.name) tripModel: Model<Trip>) {
    super(tripModel);
  }

  /** Completed, scored trips added up: per driver, per vehicle, or all together (null). */
  sum(by: '$driver' | '$vehicleId' | null, match: Record<string, unknown>, from: Date, to: Date): Promise<TripSums[]> {
    return this.model
      .aggregate<TripSums>([
        { $match: { ...match, status: TripStatus.COMPLETED, score: { $ne: null }, startedAt: { $gte: from, $lt: to } } },
        {
          $group: {
            _id: by,
            trips: { $sum: 1 },
            distanceKm: { $sum: '$distanceKm' },
            durationSeconds: { $sum: '$durationSeconds' },
            incidents: { $sum: '$eventsCount' }, // false detections are already left out
            averageScore: { $avg: '$score' },
            lastTripAt: { $max: '$startedAt' },
          },
        },
      ])
      .exec();
  }
}

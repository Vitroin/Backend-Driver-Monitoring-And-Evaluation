import type { TripStatus } from '@common/enums';
import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Trip } from '../trips.model';

export type TripSummary = {
  _id: Types.ObjectId;
  driver: Types.ObjectId;
  code: string;
  status: TripStatus;
  startedAt: Date;
  distanceKm: number | null;
  durationSeconds: number | null;
  topSpeedKmh: number | null;
  score: number | null;
};

@Injectable()
export class TripRecordingRepository extends BaseRepository<Trip> {
  constructor(@InjectModel(Trip.name) tripModel: Model<Trip>) {
    super(tripModel);
  }

  /** These drivers' trips, newest first. */
  findOfDrivers(driverIds: Types.ObjectId[]): Promise<TripSummary[]> {
    return this.model
      .find({ driver: { $in: driverIds } })
      .select('driver code status startedAt distanceKm durationSeconds topSpeedKmh score')
      .sort({ startedAt: -1 })
      .lean<TripSummary[]>()
      .exec();
  }
}

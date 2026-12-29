import { TripSource } from '@common/enums';
import { BaseRepository } from '@common/repositories';
import { Trip } from '@modules/trips/trips.model';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

const RIDE_FIELDS =
  'code status startedAt speedLimitKmh durationSeconds distanceKm averageSpeedKmh topSpeedKmh eventsCount score detection';

export type RideRow = Pick<
  Trip,
  | 'code'
  | 'status'
  | 'startedAt'
  | 'speedLimitKmh'
  | 'durationSeconds'
  | 'distanceKm'
  | 'averageSpeedKmh'
  | 'topSpeedKmh'
  | 'eventsCount'
  | 'score'
  | 'detection'
> & { _id: Types.ObjectId };

/** The trips drivers recorded with their own phone. Every query names the driver. */
@Injectable()
export class RidesRepository extends BaseRepository<Trip> {
  constructor(@InjectModel(Trip.name) tripModel: Model<Trip>) {
    super(tripModel);
  }

  /** Newest first. */
  findPage(driver: Types.ObjectId, page: number, limit: number): Promise<RideRow[]> {
    return this.model
      .find({ driver, source: TripSource.PHONE }, RIDE_FIELDS)
      .sort({ startedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<RideRow[]>()
      .exec();
  }

  countRides(driver: Types.ObjectId): Promise<number> {
    return this.count({ driver, source: TripSource.PHONE });
  }

  findRide(driver: Types.ObjectId, _id: Types.ObjectId): Promise<RideRow | null> {
    return this.model.findOne({ _id, driver, source: TripSource.PHONE }, RIDE_FIELDS).lean<RideRow>().exec();
  }
}

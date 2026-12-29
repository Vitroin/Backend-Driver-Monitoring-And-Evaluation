import { TripStatus } from '@common/enums';
import { Trip } from '@modules/trips/trips.model';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

const FINISHED = [TripStatus.COMPLETED, TripStatus.FAILED];
/** A driver may report the minute they stopped. */
const AFTER_STOP_MS = 10 * 60 * 1000;

@Injectable()
export class AssessmentTripsRepository {
  constructor(@InjectModel(Trip.name) private readonly tripModel: Model<Trip>) {}

  hasUnfinished(assessment: Types.ObjectId) {
    return this.tripModel.exists({ assessment, status: { $nin: FINISHED } }).exec();
  }

  async detachUnfinished(assessments: Types.ObjectId[]): Promise<void> {
    await this.tripModel
      .updateMany({ assessment: { $in: assessments }, status: { $nin: FINISHED } }, { $set: { assessment: null } })
      .exec();
  }

  /** The driver's trip that was under way at this moment, or ended just before. */
  async findAt(driver: Types.ObjectId, at: Date): Promise<Types.ObjectId | null> {
    const trip = await this.tripModel
      .findOne(
        { driver, status: TripStatus.COMPLETED, startedAt: { $lte: at } },
        { startedAt: 1, durationSeconds: 1 },
        { autopopulate: false },
      )
      .sort({ startedAt: -1 })
      .lean()
      .exec();
    if (!trip) return null;
    const endedAt = trip.startedAt.getTime() + (trip.durationSeconds ?? 0) * 1000;
    return at.getTime() <= endedAt + AFTER_STOP_MS ? (trip._id as Types.ObjectId) : null;
  }
}

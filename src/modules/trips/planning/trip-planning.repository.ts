import { TripStatus } from '@common/enums';
import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Trip } from '../trips.model';

@Injectable()
export class TripPlanningRepository extends BaseRepository<Trip> {
  constructor(@InjectModel(Trip.name) tripModel: Model<Trip>) {
    super(tripModel);
  }

  // Both return null if the trip has already started
  updatePlanned(_id: Types.ObjectId, fields: Partial<Trip>) {
    return this.updateOne({ _id, status: TripStatus.PLANNED }, { $set: fields });
  }

  deletePlanned(_id: Types.ObjectId) {
    return this.model.findOneAndDelete({ _id, status: TripStatus.PLANNED }).exec();
  }

  findWithDriver(_id: Types.ObjectId) {
    return this.model
      .findById(_id, 'code status startedAt vehicle vehicleId cargo speedLimitKmh driver')
      .populate<{ driver: { _id: Types.ObjectId; fullName: string } | null }>('driver', 'fullName')
      .lean()
      .exec();
  }
}

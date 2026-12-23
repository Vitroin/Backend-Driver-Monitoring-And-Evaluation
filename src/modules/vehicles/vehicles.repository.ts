import type { VehicleStatus } from '@common/enums';
import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Vehicle, VEHICLE_COLLATION } from './vehicle.model';

@Injectable()
export class VehiclesRepository extends BaseRepository<Vehicle> {
  constructor(@InjectModel(Vehicle.name) private readonly vehicleModel: Model<Vehicle>) {
    super(vehicleModel);
  }

  /** The organization's vehicles by label, optionally only those with one status. */
  findInOrganization(organization: Types.ObjectId, status?: VehicleStatus) {
    return this.vehicleModel
      .find({ organization, ...(status && { status }) })
      .collation(VEHICLE_COLLATION)
      .sort({ label: 1 })
      .exec();
  }
}

import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Supervision } from './supervision.model';
import { Model, Types } from 'mongoose';

@Injectable()
export class SupervisionRepository extends BaseRepository<Supervision> {
  constructor(@InjectModel('Supervision') private readonly supervisionModel: Model<Supervision>) {
    super(supervisionModel);
  }

  async findDriverIds(supervisorId: Types.ObjectId, organizationId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const rows = await this.model
      .find({ supervisor: supervisorId, organization: organizationId })
      .select('driver _id')
      .lean<{ driver: Types.ObjectId }[]>()
      .exec();
    return rows.map((row) => row.driver);
  }


  //Todo: LOOK OVER MODULAR ARCHITECTURE OF SUPERVISIORS TO KEEP OR NOT 

  /** Sets the driver's one instructor, replacing any earlier one. */
  replaceInstructor(organization: Types.ObjectId, driver: Types.ObjectId, supervisor: Types.ObjectId) {
    return this.model
      .findOneAndUpdate(
        { organization, driver, exclusive: true },
        { $set: { supervisor } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      )
      .exec();
  }

  unassign(organization: Types.ObjectId, driver: Types.ObjectId, supervisor?: Types.ObjectId) {
    return this.model.deleteMany({ organization, driver, ...(supervisor && { supervisor }) }).exec();
  }
}

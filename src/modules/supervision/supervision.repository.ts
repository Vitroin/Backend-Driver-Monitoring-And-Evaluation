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

  /** Assigns a newly registered fleet driver to their managers. */
  assignManagers(organization: Types.ObjectId, driver: Types.ObjectId, managers: Types.ObjectId[]) {
    const assignments = managers.map((supervisor) => ({ organization, driver, supervisor }));
    return this.model.insertMany(assignments);
  }

  /** The supervisions of these drivers in the organization, each with its supervisor's name. */
  findForDrivers(organization: Types.ObjectId, drivers: Types.ObjectId[]) {
    return this.model
      .find({ organization, driver: { $in: drivers } }, { driver: 1, supervisor: 1, exclusive: 1 })
      .populate<{ supervisor: { _id: Types.ObjectId; fullName: string } | null }>({
        path: 'supervisor',
        select: 'fullName',
      })
      .lean()
      .exec();
  }

  findAssignments(organization: Types.ObjectId): Promise<{ driver: Types.ObjectId; supervisor: Types.ObjectId }[]> {
    return this.model
      .find({ organization }, { driver: 1, supervisor: 1, _id: 0 })
      .lean<{ driver: Types.ObjectId; supervisor: Types.ObjectId }[]>()
      .exec();
  }

  async removeSupervisor(supervisor: Types.ObjectId): Promise<void> {
    await this.model.deleteMany({ supervisor }).exec();
  }

  unassign(organization: Types.ObjectId, driver: Types.ObjectId, supervisor?: Types.ObjectId) {
    return this.model.deleteMany({ organization, driver, ...(supervisor && { supervisor }) }).exec();
  }
}

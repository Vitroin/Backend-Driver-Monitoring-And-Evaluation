import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { Defect } from './defect.model';

type Named<K extends string> = ({ _id: Types.ObjectId } & Record<K, string>) | null;

/** A defect as findWithNames returns it: vehicle and driver are objects instead of ids. */
export type DefectRow = Omit<Defect, 'vehicle' | 'driver'> & {
  _id: Types.ObjectId;
  vehicle: Named<'label'>;
  driver: Named<'fullName'>;
};

@Injectable()
export class DefectsRepository extends BaseRepository<Defect> {
  constructor(@InjectModel(Defect.name) defectModel: Model<Defect>) {
    super(defectModel);
  }

  /**
   * Finds one page of defects, newest first, each with its vehicle's label and its driver's full name.
   *
   * `vehicle` or `driver` is `null` when the referenced document no longer exists.
   *
   * @param filter - Which defects to match.
   * @param page - Page number, starting at 1.
   * @param limit - Defects per page. Defaults to 1, so pass it when you want a list.
   * @returns Plain objects (lean), not Mongoose documents. Empty array when nothing matches.
   */
  findWithNames(filter: QueryFilter<Defect>, page = 1, limit = 1) {
    return this.model
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate<{ vehicle: Named<'label'> }>('vehicle', 'label')
      .populate<{ driver: Named<'fullName'> }>('driver', 'fullName')
      .lean()
      .exec();
  }
}

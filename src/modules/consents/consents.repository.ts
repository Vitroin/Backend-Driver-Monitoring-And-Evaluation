import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Consent } from './consent.model';

@Injectable()
export class ConsentsRepository extends BaseRepository<Consent> {
  constructor(@InjectModel(Consent.name) consentModel: Model<Consent>) {
    super(consentModel);
  }

  /** A driver's consents, newest first, each with the insurance company's name. */
  findOfDriver(driver: Types.ObjectId) {
    return this.model
      .find({ driver })
      .sort({ requestedAt: -1 })
      .populate<{ organization: { _id: Types.ObjectId; name: string } | null }>('organization', 'name')
      .lean()
      .exec();
  }
}

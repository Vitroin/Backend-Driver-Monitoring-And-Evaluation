import type { UserStatus } from '@common/enums';
import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { InsuranceClient } from './client.model';

type Account = { _id: Types.ObjectId; fullName: string; email: string; status: UserStatus };

/** A client with their account instead of its id; null if the account no longer exists. */
export type ClientRow = Omit<InsuranceClient, 'driver'> & { _id: Types.ObjectId; driver: Account | null };

@Injectable()
export class ClientsRepository extends BaseRepository<InsuranceClient> {
  constructor(@InjectModel(InsuranceClient.name) clientModel: Model<InsuranceClient>) {
    super(clientModel);
  }

  /** One page of clients, newest first, each with their account. */
  findWithAccount(filter: QueryFilter<InsuranceClient>, page = 1, limit = 1): Promise<ClientRow[]> {
    return this.model
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate<{ driver: Account | null }>('driver', 'fullName email status')
      .lean()
      .exec();
  }
}

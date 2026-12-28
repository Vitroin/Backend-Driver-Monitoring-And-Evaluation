import type { UserStatus } from '@common/enums';
import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { ClientStatus, InsuranceClient } from './client.model';

type Account = { _id: Types.ObjectId; fullName: string; email: string; status: UserStatus };

/** A client with their account instead of its id; null if the account no longer exists. */
export type ClientRow = Omit<InsuranceClient, 'driver'> & { _id: Types.ObjectId; driver: Account | null };

@Injectable()
export class ClientsRepository extends BaseRepository<InsuranceClient> {
  constructor(@InjectModel(InsuranceClient.name) clientModel: Model<InsuranceClient>) {
    super(clientModel);
  }

  /** One page of clients, newest first, each with their account. */
  findWithAccount(filter: QueryFilter<InsuranceClient>, page: number, limit: number): Promise<ClientRow[]> {
    return this.model
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate<{ driver: Account | null }>('driver', 'fullName email status')
      .lean()
      .exec();
  }

  /** One client with their account; null if none matches. */
  findOneWithAccount(filter: QueryFilter<InsuranceClient>): Promise<ClientRow | null> {
    return this.model
      .findOne(filter)
      .populate<{ driver: Account | null }>('driver', 'fullName email status')
      .lean()
      .exec();
  }

  /** How many of the company's clients have each status. Statuses nobody has are missing. */
  async countByStatus(organization: Types.ObjectId): Promise<Map<ClientStatus, number>> {
    const rows = await this.model
      .aggregate<{ _id: ClientStatus; count: number }>([
        { $match: { organization } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ])
      .exec();
    return new Map(rows.map(({ _id, count }) => [_id, count]));
  }

  async markUnderReview(ids: Types.ObjectId[]): Promise<void> {
    // "Still in progress" is part of the filter, so a client who just stopped isn't moved
    await this.model
      .updateMany(
        { _id: { $in: ids }, status: ClientStatus.IN_PROGRESS },
        { $set: { status: ClientStatus.UNDER_REVIEW } },
      )
      .exec();
  }
}

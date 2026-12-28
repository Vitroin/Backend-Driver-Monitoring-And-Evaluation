import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { Claim, ClaimNote, ClaimStatus } from './claim.model';

type Person = { _id: Types.ObjectId; fullName: string; email: string };

/** A claim with names instead of ids; null where the account no longer exists. */
export type ClaimRow = Omit<Claim, 'driver' | 'client' | 'notes'> & {
  _id: Types.ObjectId;
  driver: Person | null;
  client: { _id: Types.ObjectId; car: string } | null;
  notes: (Omit<ClaimNote, 'author'> & { author: Person | null })[];
};

@Injectable()
export class ClaimsRepository extends BaseRepository<Claim> {
  constructor(@InjectModel(Claim.name) claimModel: Model<Claim>) {
    super(claimModel);
  }

  /** One page of claims, newest first, each with its names. */
  findWithNames(filter: QueryFilter<Claim>, page: number, limit: number): Promise<ClaimRow[]> {
    return this.model
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(NAMES)
      .lean<ClaimRow[]>()
      .exec();
  }

  /** One claim with its names; null if none matches. */
  findOneWithNames(filter: QueryFilter<Claim>): Promise<ClaimRow | null> {
    return this.model.findOne(filter).populate(NAMES).lean<ClaimRow>().exec();
  }

  /** How many of the company's claims have each status. Statuses nobody has are missing. */
  async countByStatus(organization: Types.ObjectId): Promise<Map<ClaimStatus, number>> {
    const rows = await this.model
      .aggregate<{ _id: ClaimStatus; count: number }>([
        { $match: { organization } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ])
      .exec();
    return new Map(rows.map(({ _id, count }) => [_id, count]));
  }
}

const NAMES = [
  { path: 'driver', select: 'fullName email' },
  { path: 'client', select: 'car' },
  { path: 'notes.author', select: 'fullName email' },
];

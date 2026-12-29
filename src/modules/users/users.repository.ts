import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { User, UserDocument } from './user.model';
import { Model, QueryFilter, Types } from 'mongoose';
import { UserRole, UserStatus } from '@common/enums';
import type { OrganizationTypes } from '@modules/organizations/organizations.enum';

@Injectable()
export class UsersRepository extends BaseRepository<User> {
  constructor(@InjectModel(User.name) private readonly userModel: Model<User>) {
    super(userModel);
  }

  override create(data: Partial<User>): Promise<UserDocument> {
    return new this.userModel(data).save();
  }

  async findOrganizationOf(userId: string) {
    const user = await this.userModel
      .findById(userId, 'organization')
      .populate<{ organization: { _id: Types.ObjectId; name: string; organizationType: OrganizationTypes } | null }>(
        'organization',
        'name organizationType',
      )
      .lean()
      .exec();
    const organization = user?.organization;
    return organization
      ? { id: organization._id.toString(), name: organization.name, type: organization.organizationType }
      : null;
  }

  /** Users with their organization's name and type, newest first. */
  findWithOrganization(filter: QueryFilter<User>) {
    return this.userModel
      .find(filter, 'username fullName email role status permissions language organization createdAt')
      .populate<{ organization: { _id: Types.ObjectId; name: string; organizationType: OrganizationTypes } | null }>(
        'organization',
        'name organizationType',
      )
      .sort({ createdAt: -1 })
      .exec();
  }

  countByOrganizationAndRole() {
    return this.userModel
      .aggregate<{ _id: { organization: Types.ObjectId; role: UserRole }; count: number }>([
        { $match: { organization: { $type: 'objectId' }, removedAt: null } },
        { $group: { _id: { organization: '$organization', role: '$role' }, count: { $sum: 1 } } },
      ])
      .exec();
  }

  deactivateUser(userId: string) {
    return this.updateOne(
      { _id: userId, role: { $ne: UserRole.SUPER_ADMIN } },
      { status: UserStatus.INACTIVE, securityStamp: new Types.ObjectId() },
    );
  }

  reactivateUser(userId: string) {
    return this.updateOne({ _id: userId, status: UserStatus.INACTIVE, removedAt: null }, { status: UserStatus.ACTIVE });
  }
}

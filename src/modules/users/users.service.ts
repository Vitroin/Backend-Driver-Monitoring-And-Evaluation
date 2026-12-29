import { Injectable, NotFoundException } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { UsersFactory } from './users.factory';
import { Types } from 'mongoose';
import type { User, UserDocument } from './user.model';
import { CreateUserDto } from './dto/create-user.dto';
import { Permission, UserRole, UserStatus } from '@common/enums';
import type { DataResponseDto, MessageResponseDto } from '@common';
import type { FullNameResponseDto } from './response/full-name.response';

@Injectable()
export class UsersService {
  constructor(
    readonly usersRepository: UsersRepository,
    readonly usersFactory: UsersFactory,
  ) {}

  //ToDo Pagination
  async findAllUsers(role?: UserRole) {
    const filter = role ? { role } : {};

    const users = await this.usersRepository.find(filter, {
      fullName: 1,
      email: 1,
      username: 1,
      status: 1,
      organization: 1,
      role: 1,
      createdAt: 1,
    });

    return {
      success: true,
      message: 'Users retrieved successfully',
      data: users,
    };
  }

  async updateFullName(id: string, fullName: string): Promise<DataResponseDto<FullNameResponseDto>> {
    const user = await this.usersRepository.updateById(id, { fullName });
    if (!user) throw new NotFoundException('User not found');
    return { message: 'Full name updated successfully', data: { fullName: user.fullName } };
  }

  /** Records a deletion request. Repeating it keeps the first request's date. */
  async requestDeletion(id: string | Types.ObjectId): Promise<MessageResponseDto> {
    const user = await this.usersRepository.updateOne(
      { _id: new Types.ObjectId(id), deletionRequestedAt: null },
      { deletionRequestedAt: new Date() },
    );
    return { message: user ? 'Your deletion request was recorded' : 'Your deletion request was already recorded' };
  }

  /** Returns Enrolled Organizations */
  async showEnrolledOrganizations(id: string) {
    const user = await this.usersRepository.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return user.organization;
  }

  /** Sets a new password, clears mustChangePassword and rotates the stamp (old tokens stop working). @returns The new stamp. */
  async changePassword(id: string, passwordHash: string): Promise<string> {
    const securityStamp = new Types.ObjectId();
    await this.usersRepository.updateById(id, { passwordHash, securityStamp, mustChangePassword: false });
    return securityStamp.toString();
  }

  /** Activates an invited user with the password they chose. */
  async activate(id: string, passwordHash: string): Promise<void> {
    const user = await this.usersRepository.updateOne(
      { _id: id, status: UserStatus.WAITING_FOR_ACTIVATION },
      { passwordHash, status: UserStatus.ACTIVE, mustChangePassword: false, securityStamp: new Types.ObjectId() },
    );
    if (!user) throw new NotFoundException('No pending invitation for this user');
  }

  async rotateSecurityStamp(id: string): Promise<string> {
    const securityStamp = new Types.ObjectId();
    const user = await this.usersRepository.updateById(id, { securityStamp });
    if (!user) throw new NotFoundException('User not found');
    return securityStamp.toString();
  }

  async findByUsername(username: string) {
    const user = await this.usersRepository.findOne({ username });
    return user;
  }

  // Email is unique only inside one organization (one person can have accounts in several), so a lookup
  // by email always names the organization.
  async findByEmailInOrganization(email: string, organizationId: string) {
    return this.usersRepository.findOne({
      email: email.toLowerCase(),
      organization: new Types.ObjectId(organizationId),
    });
  }

  /**
   * The organization's users with one of these roles, by name. Without `includeInactive`, deactivated accounts
   * are left out (they can't be picked as an instructor, for example).
   */
  findInOrganization(organizationId: Types.ObjectId, roles: UserRole[], { includeInactive = true } = {}) {
    return this.usersRepository.find(
      {
        organization: organizationId,
        role: { $in: roles },
        ...(!includeInactive && { status: { $ne: UserStatus.INACTIVE } }),
      },
      { fullName: 1, email: 1, status: 1, createdAt: 1, licenseExpiresOn: 1, hazmatQualified: 1 },
      { sort: { fullName: 1 } },
    );
  }

  /** Every driver account with this email, in any organization. Deactivated ones are left out. */
  findDriversByEmail(email: string) {
    return this.usersRepository.find({ email, role: UserRole.DRIVER, status: { $ne: UserStatus.INACTIVE } }, { organization: 1 });
  }

  /** An organization's drivers by name; with `driverIds`, only those. Inactive ones included. */
  findDrivers(organizationId: Types.ObjectId, driverIds?: Types.ObjectId[]) {
    return this.usersRepository.find(
      {
        organization: organizationId,
        role: UserRole.DRIVER,
        ...(driverIds && { _id: { $in: driverIds } }),
      },
      { fullName: 1, email: 1, status: 1, createdAt: 1 },
      { sort: { fullName: 1 } },
    );
  }

  /** An organization's employees with the fields the owner's staff page needs. Inactive ones included. */
  findEmployees(organizationId: Types.ObjectId, role: UserRole) {
    return this.usersRepository.find(
      { organization: organizationId, role },
      { fullName: 1, username: 1, email: 1, status: 1, permissions: 1, createdAt: 1 },
      { sort: { fullName: 1 } },
    );
  }

  /** Replaces a user's stored permissions. They apply on the user's next request (the guard reloads the user). */
  setPermissions(id: Types.ObjectId, permissions: Permission[]) {
    return this.usersRepository.updateById(id.toString(), { $set: { permissions } });
  }

  /** Changes a user's role. Stored permissions are cleared, because they belonged to the old role. */
  setRole(id: Types.ObjectId, role: UserRole) {
    return this.usersRepository.updateById(id.toString(), { $set: { role, permissions: [] } });
  }

  findDriverInOrganization(driverId: string, organizationId: string) {
    return this.usersRepository.findOne({ _id: driverId, organization: organizationId, role: UserRole.DRIVER });
  }

  /** Changes a driver's license date or hazardous goods qualification; null if there is no such driver. */
  updateDriver(driverId: string, organizationId: string, fields: { licenseExpiresOn?: string | null; hazmatQualified?: boolean }) {
    return this.usersRepository.updateOne(
      { _id: driverId, organization: organizationId, role: UserRole.DRIVER },
      { $set: fields },
    );
  }

  async createUser(dto: CreateUserDto, hashedPassword: string) {
    const user = this.usersFactory.createUser(dto, hashedPassword);
    // The random part makes a clash unlikely; if one happens, generate another
    while (await this.usersRepository.exists({ username: user.username })) {
      user.username = this.usersFactory.generateUsername(dto.email);
    }
    return this.usersRepository.create(user);
  }

  /** Someone who signs up alone: they chose their username and password, so the account works right away. */
  createIndependentDriver(
    fields: Pick<User, 'fullName' | 'email' | 'username'>,
    passwordHash: string,
  ): Promise<UserDocument> {
    return this.usersRepository.create({
      ...fields,
      passwordHash,
      role: UserRole.INDEPENDENT_DRIVER,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
    });
  }

  /** The name and type of the user's organization; null for users without one. */
  findOrganizationOf(userId: string) {
    return this.usersRepository.findOrganizationOf(userId);
  }

  async findWithCredentialsById(id: string) {
    return this.usersRepository.findOne({ _id: new Types.ObjectId(id) });
  }

  findById(id: string) {
    return this.usersRepository.findById(id);
  }

  async deactivateUser(id: string): Promise<void> {
    const user = await this.usersRepository.deactivateUser(id);
    if (!user) throw new NotFoundException('User not found, or is a super admin');
  }

  async reactivateUser(id: string): Promise<void> {
    const user = await this.usersRepository.reactivateUser(id);
    if (!user) throw new NotFoundException('No deactivated user with this id');
  }

  /** Used by the guard and refresh: same as findById, kept separate so you can add a projection or cache later. */
  findForAuthentication(id: string) {
    return this.usersRepository.findById(id);
  }

  findOne(id: string, organizationId: string, role: UserRole) {
    return this.usersRepository.findOne({
      _id: id,
      organization: organizationId,
      role,
    });
  }
}

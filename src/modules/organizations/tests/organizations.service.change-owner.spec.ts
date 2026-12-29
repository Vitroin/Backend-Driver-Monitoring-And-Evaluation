import { UserRole, UserStatus } from '@common/enums';
import { Types } from 'mongoose';
import { OrganizationTypes } from '../organizations.enum';
import { OrganizationsService } from '../organizations.service';

describe('OrganizationsService.changeOwner', () => {
  const orgId = new Types.ObjectId();
  const oldOwnerId = new Types.ObjectId();
  const dto = { fullName: 'Sara Adel', email: 'sara@example.com' };

  const organizations = { findById: vi.fn(), updateById: vi.fn() };
  const users = { findByEmailInOrganization: vi.fn(), setRole: vi.fn() };
  const auth = { inviteUser: vi.fn(), resendInvitation: vi.fn(), deactivateUser: vi.fn() };
  const transactions = { run: vi.fn((work: () => Promise<unknown>) => work()) };
  const service = new OrganizationsService(organizations as never, {} as never, users as never, transactions as never, auth as never, {} as never);

  const change = () => service.changeOwner(orgId, 'admin-id', dto);
  const member = (role: UserRole, status = UserStatus.ACTIVE, _id = new Types.ObjectId()) => ({ _id, role, status });
  const organizationOwnedBy = (organizationOwner: Types.ObjectId | null) =>
    organizations.findById.mockResolvedValue({
      id: orgId.toString(),
      organizationType: OrganizationTypes.DRIVING_SCHOOL,
      organizationOwner,
    });
  const expectNothingChanged = () => {
    for (const write of [organizations.updateById, users.setRole, auth.inviteUser, auth.deactivateUser]) {
      expect(write).not.toHaveBeenCalled();
    }
  };

  beforeEach(() => {
    vi.clearAllMocks();
    users.findByEmailInOrganization.mockReset();
    organizationOwnedBy(oldOwnerId);
  });

  it('invites someone new as the owner, and removes the old one', async () => {
    const invited = member(UserRole.SCHOOL_ADMINISTRATOR, UserStatus.WAITING_FOR_ACTIVATION);
    users.findByEmailInOrganization.mockResolvedValue(null);
    auth.inviteUser.mockResolvedValueOnce(invited);
    await change();

    expect(auth.inviteUser).toHaveBeenCalledWith({ ...dto, role: UserRole.SCHOOL_ADMINISTRATOR, organization: orgId.toString() });
    expect(users.setRole.mock.calls).toEqual([[oldOwnerId, UserRole.DRIVER_INSTRUCTOR]]);
    expect(auth.deactivateUser).toHaveBeenCalledWith(oldOwnerId.toString(), 'admin-id');
    expect(organizations.updateById).toHaveBeenCalledWith(orgId.toString(), { $set: { organizationOwner: invited._id } });
  });

  it('makes an employee the owner without inviting them', async () => {
    const employee = member(UserRole.DRIVER_INSTRUCTOR);
    users.findByEmailInOrganization.mockResolvedValue(employee);
    await change();

    expect(users.setRole).toHaveBeenCalledWith(employee._id, UserRole.SCHOOL_ADMINISTRATOR);
    expect(auth.inviteUser).not.toHaveBeenCalled();
    expect(auth.deactivateUser).toHaveBeenCalledOnce();
    expect(organizations.updateById).toHaveBeenCalledWith(orgId.toString(), { $set: { organizationOwner: employee._id } });
  });

  it('works for an organization without an owner', async () => {
    organizationOwnedBy(null);
    users.findByEmailInOrganization.mockResolvedValue(member(UserRole.DRIVER_INSTRUCTOR));
    await change();
    expect(auth.deactivateUser).not.toHaveBeenCalled();
    expect(organizations.updateById).toHaveBeenCalledOnce();
  });

  it('sends the invitation again to an owner who has not activated', async () => {
    const owner = member(UserRole.SCHOOL_ADMINISTRATOR, UserStatus.WAITING_FOR_ACTIVATION, oldOwnerId);
    users.findByEmailInOrganization.mockResolvedValue(owner);
    await expect(change()).resolves.toEqual({ message: 'Invitation sent' });
    expect(auth.resendInvitation).toHaveBeenCalledWith(owner);
    expectNothingChanged();
  });

  it('is a 409 for the current owner', async () => {
    users.findByEmailInOrganization.mockResolvedValue(member(UserRole.SCHOOL_ADMINISTRATOR, UserStatus.ACTIVE, oldOwnerId));
    await expect(change()).rejects.toMatchObject({ status: 409 });
    expectNothingChanged();
  });

  it.each([
    ['a driver', UserRole.DRIVER, UserStatus.ACTIVE],
    ['a deactivated employee', UserRole.DRIVER_INSTRUCTOR, UserStatus.INACTIVE],
  ])('is a 422 for %s', async (_, role, status) => {
    users.findByEmailInOrganization.mockResolvedValue(member(role, status));
    await expect(change()).rejects.toMatchObject({ status: 422 });
    expectNothingChanged();
  });

  it('is a 404 for an unknown organization', async () => {
    organizations.findById.mockResolvedValue(null);
    await expect(change()).rejects.toMatchObject({ status: 404 });
    expectNothingChanged();
  });
});

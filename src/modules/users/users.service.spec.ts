import { UserRole } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { Types } from 'mongoose';
import { buildUser } from '../../../test/factories/user.factory';
import { userListItemSchema } from './response/user-list.response';
import { UsersService } from './users.service';

describe('UsersService.findAllUsers', () => {
  const repository = { findWithOrganization: vi.fn() };
  const service = new UsersService(repository as never, {} as never);
  const get = () => new Date('2026-12-29T00:00:00.000Z');

  it('lists accounts with and without an organization, and no secrets', async () => {
    const organization = { _id: new Types.ObjectId(), name: 'Cairo School', organizationType: OrganizationTypes.DRIVING_SCHOOL };
    repository.findWithOrganization.mockResolvedValue([
      { ...buildUser({ role: UserRole.INDEPENDENT_DRIVER }), organization: undefined, passwordHash: 'hash', get },
      { ...buildUser({ role: UserRole.SCHOOL_ADMINISTRATOR }), organization, get },
    ]);

    const { data } = await service.findAllUsers();

    // Strict: an extra field such as the password hash fails
    expect(() => userListItemSchema.strict().array().parse(data)).not.toThrow();
    expect(data[0].organization).toBeNull();
    expect(data[1].organization).toEqual({
      id: organization._id.toString(),
      name: 'Cairo School',
      type: OrganizationTypes.DRIVING_SCHOOL,
    });
    expect(data[1].permissions).not.toHaveLength(0);
  });

  it('filters by role only when asked', async () => {
    repository.findWithOrganization.mockResolvedValue([]);
    await service.findAllUsers();
    expect(repository.findWithOrganization).toHaveBeenLastCalledWith({ removedAt: null });
    await service.findAllUsers(UserRole.DRIVER);
    expect(repository.findWithOrganization).toHaveBeenLastCalledWith({ removedAt: null, role: UserRole.DRIVER });
  });
});

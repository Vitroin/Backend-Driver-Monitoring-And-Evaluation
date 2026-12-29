import { UserRole, UserStatus } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { Types } from 'mongoose';
import { SupervisionService } from '../supervision.service';

describe('SupervisionService.assign', () => {
  const organizationId = new Types.ObjectId();
  const driver = { _id: new Types.ObjectId() };
  const supervisorId = new Types.ObjectId();
  const repository = { replaceInstructor: vi.fn(), create: vi.fn() };
  const users = { findDriverInOrganization: vi.fn(), findOne: vi.fn() };
  const organizations = { getById: vi.fn() };
  const service = new SupervisionService(repository as never, users as never, organizations as never, {} as never, {} as never, {} as never);

  const assign = (organizationType: OrganizationTypes, status: UserStatus) => {
    organizations.getById.mockResolvedValue({ _id: organizationId, organizationType });
    users.findDriverInOrganization.mockResolvedValue(driver);
    users.findOne.mockResolvedValue({ _id: supervisorId, status });
    return service.assign(organizationId.toString(), supervisorId.toString(), driver._id.toString());
  };

  beforeEach(() => vi.resetAllMocks());

  it.each([OrganizationTypes.DRIVING_SCHOOL, OrganizationTypes.FLEET_COMPANY])(
    'refuses a deactivated supervisor with a 422 and saves nothing (%s)',
    async (type) => {
      await expect(assign(type, UserStatus.INACTIVE)).rejects.toMatchObject({ status: 422 });
      expect(repository.replaceInstructor).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
    },
  );

  it.each([UserStatus.ACTIVE, UserStatus.WAITING_FOR_ACTIVATION])('replaces the trainee’s instructor (%s)', async (status) => {
    await assign(OrganizationTypes.DRIVING_SCHOOL, status);
    expect(users.findOne).toHaveBeenCalledWith(supervisorId.toString(), organizationId.toString(), UserRole.DRIVER_INSTRUCTOR);
    expect(repository.replaceInstructor).toHaveBeenCalledWith(organizationId, driver._id, supervisorId);
  });

  it('adds one more manager in a fleet', async () => {
    await assign(OrganizationTypes.FLEET_COMPANY, UserStatus.ACTIVE);
    expect(repository.create).toHaveBeenCalledWith({ organization: organizationId, supervisor: supervisorId, driver: driver._id });
  });
});

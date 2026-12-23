import { UserRole } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { UnprocessableEntityException } from '@nestjs/common';
import { Types } from 'mongoose';
import { registerDriverSchema } from './register-driver.dto';
import { SupervisionService } from './supervision.service';

describe('SupervisionService.registerDriver', () => {
  const organizationId = new Types.ObjectId();
  const driver = { _id: new Types.ObjectId(), fullName: 'Youssef Nabil', email: 'y@example.com', status: 'waiting_for_activation' };
  const mona = { _id: new Types.ObjectId(), fullName: 'Mona Hassan' };
  const omar = { _id: new Types.ObjectId(), fullName: 'Omar Ali' };

  const supervisions = { replaceInstructor: vi.fn(), assignManagers: vi.fn() };
  const users = { findInOrganization: vi.fn() };
  const organizations = { findById: vi.fn(), inviteDriver: vi.fn() };
  const service = new SupervisionService(supervisions as never, users as never, organizations as never, {} as never);

  const register = (organizationType: OrganizationTypes, extra: object = {}) => {
    organizations.findById.mockResolvedValue({ _id: organizationId, organizationType });
    return service.registerDriver(
      organizationId,
      registerDriverSchema.parse({ name: 'Youssef Nabil', email: 'y@example.com', ...extra }),
    );
  };

  beforeEach(() => {
    vi.resetAllMocks();
    users.findInOrganization.mockResolvedValue([mona, omar]);
    organizations.inviteDriver.mockResolvedValue(driver);
  });

  it('assigns a fleet driver to their managers, ignoring repeats', async () => {
    const ids = [mona, omar, mona].map((manager) => manager._id.toString());
    const { data } = await register(OrganizationTypes.FLEET_COMPANY, { managerIds: ids });
    expect(users.findInOrganization).toHaveBeenCalledWith(organizationId, [UserRole.FLEET_ANALYST], { includeInactive: false });
    expect(supervisions.assignManagers).toHaveBeenCalledWith(organizationId, driver._id, [mona._id, omar._id]);
    expect(data).toMatchObject({ instructor: null, managers: [{ name: 'Mona Hassan' }, { name: 'Omar Ali' }] });
  });

  it('assigns a trainee to their instructor', async () => {
    const { data } = await register(OrganizationTypes.DRIVING_SCHOOL, { instructorId: mona._id.toString() });
    expect(supervisions.replaceInstructor).toHaveBeenCalledWith(organizationId, driver._id, mona._id);
    expect(data).toMatchObject({ instructor: { name: 'Mona Hassan' }, managers: [] });
  });

  it.each([OrganizationTypes.FLEET_COMPANY, OrganizationTypes.DRIVING_SCHOOL])('registers without anyone (%s)', async (type) => {
    const { data } = await register(type);
    expect(data).toMatchObject({ instructor: null, managers: [] });
    expect(supervisions.replaceInstructor).not.toHaveBeenCalled();
    expect(supervisions.assignManagers).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown or deactivated manager', OrganizationTypes.FLEET_COMPANY, { managerIds: [mona._id.toString(), new Types.ObjectId().toString()] }],
    ['an unknown or deactivated instructor', OrganizationTypes.DRIVING_SCHOOL, { instructorId: new Types.ObjectId().toString() }],
    ['an instructor in a fleet', OrganizationTypes.FLEET_COMPANY, { instructorId: mona._id.toString() }],
    ['managers in a school', OrganizationTypes.DRIVING_SCHOOL, { managerIds: [mona._id.toString()] }],
  ])('refuses %s before creating the driver', async (_case, type, extra) => {
    await expect(register(type, extra)).rejects.toThrow(UnprocessableEntityException);
    expect(organizations.inviteDriver).not.toHaveBeenCalled();
  });

  it('refuses fields it does not know', () => {
    const body = { name: 'Youssef Nabil', email: 'y@example.com' };
    expect(registerDriverSchema.safeParse(body).success).toBe(true);
    expect(registerDriverSchema.safeParse({ ...body, vehicleId: mona._id.toString() }).success).toBe(false);
    expect(registerDriverSchema.safeParse({ ...body, fleet: {} }).success).toBe(false);
  });
});

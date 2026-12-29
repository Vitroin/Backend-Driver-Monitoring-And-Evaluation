import { UserRole } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { Types } from 'mongoose';
import { registerDriverSchema } from '../dtos';
import { SupervisionService } from '../supervision.service';

describe('SupervisionService.registerDriver', () => {
  const organizationId = new Types.ObjectId();
  const driver = { _id: new Types.ObjectId(), fullName: 'Youssef Nabil', email: 'y@example.com', status: 'waiting_for_activation', licenseExpiresOn: null, hazmatQualified: false, usualVehicle: null, get: () => new Date(0) };
  const mona = { _id: new Types.ObjectId(), fullName: 'Mona Hassan' };
  const omar = { _id: new Types.ObjectId(), fullName: 'Omar Ali' };

  const supervisions = { replaceInstructor: vi.fn(), assignManagers: vi.fn(), unassign: vi.fn(), findForDrivers: vi.fn() };
  const users = { findInOrganization: vi.fn(), findDriverInOrganization: vi.fn(), updateDriver: vi.fn() };
  const figures = { longTermScore: null, riskLevel: null, tripCount: 0, lastTripAt: null };
  const trips = { driverFigures: vi.fn() };
  const organizations = { getById: vi.fn() };
  const auth = { inviteUser: vi.fn() };
  const vehicles = { exists: vi.fn(), findLabels: vi.fn() };
  const service = new SupervisionService(supervisions as never, users as never, organizations as never, trips as never, vehicles as never, auth as never);

  const fleet = (managerIds: string[]) => ({ licenseExpiresOn: '2027-05-01', hazmatQualified: true, managerIds });
  const register = (organizationType: OrganizationTypes, extra: object = {}) => {
    organizations.getById.mockResolvedValue({ _id: organizationId, organizationType });
    return service.registerDriver(
      organizationId,
      registerDriverSchema.parse({ name: 'Youssef Nabil', email: 'y@example.com', ...extra }),
    );
  };

  beforeEach(() => {
    vi.resetAllMocks();
    users.findInOrganization.mockResolvedValue([mona, omar]);
    auth.inviteUser.mockResolvedValue(driver);
    users.findDriverInOrganization.mockResolvedValue(driver);
    vehicles.findLabels.mockResolvedValue([]);
    supervisions.findForDrivers.mockResolvedValue([{ driver: driver._id, supervisor: mona }]);
    trips.driverFigures.mockResolvedValue(new Map([[driver._id.toString(), figures]]));
  });

  it('assigns a fleet driver to their managers, ignoring repeats', async () => {
    const ids = [mona, omar, mona].map((manager) => manager._id.toString());
    const data = await register(OrganizationTypes.FLEET_COMPANY, { fleet: fleet(ids) });
    expect(users.findInOrganization).toHaveBeenCalledWith(organizationId, [UserRole.FLEET_ANALYST, UserRole.FLEET_MANAGER], { includeInactive: false });
    expect(supervisions.assignManagers).toHaveBeenCalledWith(organizationId, driver._id, [mona._id, omar._id]);
    expect(users.updateDriver).toHaveBeenCalledWith(driver._id.toString(), organizationId.toString(), {
      licenseExpiresOn: '2027-05-01',
      hazmatQualified: true,
    });
    expect(data).toMatchObject({ instructor: null, fleet: { managers: [{ name: 'Mona Hassan' }] }, summary: figures });
  });

  it('assigns a trainee to their instructor', async () => {
    const data = await register(OrganizationTypes.DRIVING_SCHOOL, { instructorId: mona._id.toString() });
    expect(supervisions.replaceInstructor).toHaveBeenCalledWith(organizationId, driver._id, mona._id);
    expect(data).toMatchObject({ instructor: { name: 'Mona Hassan' }, fleet: null, summary: figures });
  });

  it.each([OrganizationTypes.FLEET_COMPANY, OrganizationTypes.DRIVING_SCHOOL])('registers without anyone (%s)', async (type) => {
    supervisions.findForDrivers.mockResolvedValue([]);
    const data = await register(type);
    expect(auth.inviteUser).toHaveBeenCalledWith({
      fullName: 'Youssef Nabil',
      email: 'y@example.com',
      role: UserRole.DRIVER,
      organization: organizationId.toString(),
    });
    expect(data).toMatchObject({ _id: driver._id.toString(), instructor: null });
    expect(supervisions.replaceInstructor).not.toHaveBeenCalled();
    expect(supervisions.assignManagers).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown or deactivated manager', OrganizationTypes.FLEET_COMPANY, { fleet: fleet([mona._id.toString(), new Types.ObjectId().toString()]) }],
    ['an unknown or deactivated instructor', OrganizationTypes.DRIVING_SCHOOL, { instructorId: new Types.ObjectId().toString() }],
    ['an instructor in a fleet', OrganizationTypes.FLEET_COMPANY, { instructorId: mona._id.toString() }],
    ['a vehicle of another fleet', OrganizationTypes.FLEET_COMPANY, { vehicleId: new Types.ObjectId().toString() }],
    ['a vehicle in a school', OrganizationTypes.DRIVING_SCHOOL, { vehicleId: new Types.ObjectId().toString() }],
    ['managers in a school', OrganizationTypes.DRIVING_SCHOOL, { fleet: fleet([mona._id.toString()]) }],
  ])('refuses %s before creating the driver', async (_case, type, extra) => {
    await expect(register(type, extra)).rejects.toMatchObject({ status: 422 });
    expect(auth.inviteUser).not.toHaveBeenCalled();
  });

  it('refuses fields it does not know', () => {
    const body = { name: 'Youssef Nabil', email: 'y@example.com' };
    expect(registerDriverSchema.safeParse(body).success).toBe(true);
    expect(registerDriverSchema.safeParse({ ...body, role: 'super_admin' }).success).toBe(false);
    expect(registerDriverSchema.safeParse({ ...body, fleet: {} }).success).toBe(false);
  });
});

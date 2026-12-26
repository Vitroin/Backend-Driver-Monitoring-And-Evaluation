import { DefectArea, DefectOutcome, Permission, UserRole, VehicleStatus } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { Types } from 'mongoose';
import { DefectsService } from './defects.service';

describe('DefectsService', () => {
  const [organization, driver, vehicle, tripId, defectId] = Array.from({ length: 5 }, () => new Types.ObjectId());
  const manager = { _id: new Types.ObjectId(), role: UserRole.FLEET_MANAGER, organization };
  const analyst = (permissions: Permission[]) => ({ ...manager, role: UserRole.FLEET_ANALYST, permissions });
  const row = {
    _id: defectId,
    vehicle: { _id: vehicle, label: 'Van 1' },
    driver: { _id: driver, fullName: 'Youssef Nabil' },
    area: DefectArea.BRAKES,
    note: 'They squeal',
    outcome: null,
    reply: null,
    createdAt: new Date('2026-12-23T00:00:00.000Z'),
    closedAt: null,
  };
  const query = { page: 1, limit: 20 };

  const defects = { create: vi.fn(), findWithNames: vi.fn(), count: vi.fn(), exists: vi.fn(), updateOne: vi.fn() };
  const trips = { findViewableTrip: vi.fn() };
  const vehicles = { update: vi.fn() };
  const access = { resolveScope: vi.fn() };
  const organizations = { findById: vi.fn() };
  const transactions = { run: (work: () => Promise<unknown>) => work() };
  const service = new DefectsService(
    defects as never,
    trips as never,
    vehicles as never,
    access as never,
    organizations as never,
    transactions as never,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    organizations.findById.mockResolvedValue({ organizationType: OrganizationTypes.FLEET_COMPANY });
    defects.create.mockResolvedValue({ _id: defectId });
    defects.findWithNames.mockResolvedValue([row]);
    defects.count.mockResolvedValue(1);
    defects.exists.mockResolvedValue(true);
    defects.updateOne.mockResolvedValue({ vehicle });
    access.resolveScope.mockResolvedValue({ kind: 'drivers', organization, drivers: [driver] });
  });

  it("takes the vehicle, driver and organization from the trip", async () => {
    trips.findViewableTrip.mockResolvedValue({ organization, driver, vehicleId: vehicle });
    const dto = { area: DefectArea.BRAKES, note: 'They squeal' };
    const { data } = await service.report({ _id: driver, role: UserRole.DRIVER, organization }, tripId, dto);
    expect(defects.create).toHaveBeenCalledWith({ organization, driver, vehicle, ...dto });
    expect(data).toMatchObject({ vehicle: { label: 'Van 1' }, driver: { name: 'Youssef Nabil' }, outcome: null });
  });

  it.each([OrganizationTypes.DRIVING_SCHOOL, OrganizationTypes.INSURANCE_COMPANY])('is refused in a %s', async (organizationType) => {
    organizations.findById.mockResolvedValue({ organizationType });
    const trainee = { _id: driver, role: UserRole.DRIVER, organization };
    await expect(service.report(trainee, tripId, { area: DefectArea.BRAKES, note: 'xyz' })).rejects.toMatchObject({ status: 403 });
    await expect(service.list(trainee, query)).rejects.toMatchObject({ status: 403 });
    expect(trips.findViewableTrip).not.toHaveBeenCalled();
    expect(defects.create).not.toHaveBeenCalled();
  });

  it('refuses a trip without a registered vehicle', async () => {
    trips.findViewableTrip.mockResolvedValue({ organization, driver, vehicleId: null });
    await expect(service.report(manager, tripId, { area: DefectArea.OTHER, note: 'xyz' })).rejects.toMatchObject({ status: 422 });
  });

  it('shows vehicle managers every report, and other staff only those of their drivers', async () => {
    await service.list(analyst([Permission.VEHICLES_MANAGE]), { ...query, open: 'true' });
    expect(defects.count).toHaveBeenLastCalledWith({ organization, outcome: null });
    await service.list(analyst([Permission.TRIPS_VIEW]), query);
    expect(defects.count).toHaveBeenLastCalledWith({ organization, driver: { $in: [driver] } });
  });

  it('sends the vehicle to maintenance only for that outcome', async () => {
    await service.close(manager, defectId, { outcome: DefectOutcome.FIXED, reply: null });
    expect(vehicles.update).not.toHaveBeenCalled();
    await service.close(manager, defectId, { outcome: DefectOutcome.SENT_TO_MAINTENANCE, reply: null });
    expect(vehicles.update).toHaveBeenCalledWith(organization, vehicle, { status: VehicleStatus.MAINTENANCE });
  });

  it('answers 404 outside the organization and 409 when already closed', async () => {
    const dto = { outcome: DefectOutcome.SENT_TO_MAINTENANCE, reply: null };
    defects.updateOne.mockResolvedValue(null);
    await expect(service.close(manager, defectId, dto)).rejects.toMatchObject({ status: 409 });
    defects.exists.mockResolvedValue(false);
    await expect(service.close(manager, defectId, dto)).rejects.toMatchObject({ status: 404 });
    expect(vehicles.update).not.toHaveBeenCalled();
  });
});

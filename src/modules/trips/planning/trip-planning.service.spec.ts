import { AlertMode, Permission, TripOrigin, TripStatus, UserRole, UserStatus } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { Types } from 'mongoose';
import { declareTripSchema, planTripSchema } from './plan-trip.dto';
import { TripPlanningService } from './trip-planning.service';

describe('TripPlanningService', () => {
  const organization = new Types.ObjectId();
  const driverId = new Types.ObjectId();
  const vehicleId = new Types.ObjectId();
  const tripId = new Types.ObjectId();
  const staff = {
    _id: new Types.ObjectId(),
    role: UserRole.FLEET_ANALYST,
    organization,
    permissions: [Permission.TRIPS_MANAGE, Permission.TRIPS_VIEW],
  };
  const driver = { _id: driverId, role: UserRole.DRIVER, organization };
  const job = { loaded: true, cargoCategory: 'Parcels', weightKg: 200 };

  const trips = { create: vi.fn(), findOne: vi.fn(), updateOne: vi.fn(), updateMany: vi.fn(), exists: vi.fn() };
  const recording = { startPlanned: vi.fn(), stop: vi.fn() };
  const tripsService = { findViewableTrip: vi.fn() };
  const access = { canSeeDriver: vi.fn() };
  const users = { findById: vi.fn() };
  const vehicles = { requireActive: vi.fn() };
  const organizations = { getById: vi.fn() };
  const service = new TripPlanningService(
    trips as never,
    { nextCode: () => Promise.resolve('T-10001') } as never,
    recording as never,
    tripsService as never,
    access as never,
    users as never,
    vehicles as never,
    organizations as never,
  );
  const inA = (organizationType: OrganizationTypes) =>
    organizations.getById.mockResolvedValue({ _id: organization, organizationType, settings: { speedLimitKmh: 55, fleet: null } });
  const plan = (extra: object = {}) =>
    service.plan(staff, planTripSchema.parse({ driverId: driverId.toString(), vehicleId: vehicleId.toString(), ...extra }));
  const declare = () => service.declare(driver, declareTripSchema.parse({ vehicleId: vehicleId.toString(), declaration: job }));

  beforeEach(() => {
    vi.resetAllMocks();
    inA(OrganizationTypes.FLEET_COMPANY);
    trips.create.mockResolvedValue({ _id: tripId });
    trips.updateOne.mockResolvedValue({});
    trips.exists.mockResolvedValue(false);
    tripsService.findViewableTrip.mockResolvedValue({ _id: tripId, driver: driverId });
    access.canSeeDriver.mockResolvedValue(true);
    users.findById.mockResolvedValue({ status: UserStatus.ACTIVE });
    vehicles.requireActive.mockResolvedValue({ _id: vehicleId, label: 'Van 1', speedLimitKmh: null });
  });

  it('plans a school’s silent mock exam, ready to start', async () => {
    inA(OrganizationTypes.DRIVING_SCHOOL);
    expect(await plan({ settings: { alertMode: 'SILENT' } })).toBe(tripId);
    expect(trips.create.mock.calls[0][0]).toMatchObject({
      alertMode: AlertMode.SILENT,
      declarationConfirmed: true,
      speedLimitKmh: 55,
      vehicle: 'Van 1',
      status: TripStatus.PLANNED,
    });
  });

  it('gives a fleet driver a job they have to confirm, never silently', async () => {
    await plan({ settings: { alertMode: 'SILENT' }, declaration: job });
    expect(trips.create.mock.calls[0][0]).toMatchObject({
      alertMode: AlertMode.STANDARD,
      declarationConfirmed: false,
      declaration: { cargoCategory: 'Parcels', hazmat: false },
      declaredBy: staff._id,
    });
  });

  it('refuses a driver out of sight or deactivated', async () => {
    users.findById.mockResolvedValue({ status: UserStatus.INACTIVE });
    await expect(plan()).rejects.toMatchObject({ status: 422 });
    access.canSeeDriver.mockResolvedValue(false);
    await expect(plan()).rejects.toMatchObject({ status: 404 });
    expect(trips.create).not.toHaveBeenCalled();
  });

  it('lets a fleet driver declare one trip at a time, on a free vehicle', async () => {
    await declare();
    expect(trips.create.mock.calls[0][0]).toMatchObject({ origin: TripOrigin.DECLARED, declarationConfirmed: true });
    trips.exists.mockResolvedValueOnce(true);
    await expect(declare()).rejects.toMatchObject({ response: { messageKey: 'trips.errors.driverBusy' } });
    trips.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(declare()).rejects.toMatchObject({ response: { messageKey: 'trips.errors.vehicleBusy' } });
  });

  it('has no declarations in a driving school', async () => {
    inA(OrganizationTypes.DRIVING_SCHOOL);
    await expect(declare()).rejects.toMatchObject({ status: 403 });
  });

  it('starts for the driver or staff who manage trips, nobody else', async () => {
    await service.start(driver, tripId);
    await service.start(staff, tripId);
    expect(recording.startPlanned).toHaveBeenCalledTimes(2);
    const reader = { ...staff, permissions: [Permission.TRIPS_VIEW] };
    await expect(service.start(reader, tripId)).rejects.toMatchObject({ status: 403 });
  });

  it('cancels only planned trips; drivers only the ones they declared', async () => {
    await expect(service.cancel(driver, tripId)).rejects.toMatchObject({ status: 403 });
    trips.exists.mockResolvedValue(true);
    await service.cancel(driver, tripId);
    expect(trips.updateOne).toHaveBeenCalledWith(
      { _id: tripId, status: TripStatus.PLANNED },
      { $set: { status: TripStatus.CANCELLED } },
    );
    trips.updateOne.mockResolvedValue(null);
    await expect(service.cancel(staff, tripId)).rejects.toMatchObject({ status: 409 });
  });

  it('cancels declarations nobody started within two hours', async () => {
    await service.cancelExpired();
    const [filter] = trips.updateMany.mock.calls[0];
    expect(filter).toMatchObject({ status: TripStatus.PLANNED, origin: TripOrigin.DECLARED });
    expect(Date.now() - filter.declaredAt.$lt.getTime()).toBeCloseTo(2 * 60 * 60 * 1000, -3);
  });
});

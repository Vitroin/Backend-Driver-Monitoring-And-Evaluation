import { Permission, TripStatus, UserRole, UserStatus } from '@common/enums';
import { UnprocessableEntityException } from '@nestjs/common';
import { Types } from 'mongoose';
import { planTripSchema, updatePlannedTripSchema } from './dtos';
import { TripPlanningService } from './trip-planning.service';

describe('TripPlanningService', () => {
  const organization = new Types.ObjectId();
  const driverId = new Types.ObjectId();
  const vehicleId = new Types.ObjectId();
  const tripId = new Types.ObjectId();
  const startedAt = new Date(Date.now() + 60 * 60 * 1000);
  const viewer = {
    _id: new Types.ObjectId(),
    role: UserRole.FLEET_ANALYST,
    organization,
    permissions: [Permission.TRIPS_MANAGE],
  };
  const row = {
    _id: tripId,
    code: 'T-10001',
    status: TripStatus.PLANNED,
    startedAt,
    driver: { _id: driverId, fullName: 'Youssef Nabil' },
    vehicleId,
    vehicle: 'Van 1',
    speedLimitKmh: 55,
  };
  const dto = { driverId: driverId.toString(), vehicleId: vehicleId.toString(), startedAt };

  const planning = { create: vi.fn(), findById: vi.fn(), updatePlanned: vi.fn(), deletePlanned: vi.fn(), findWithDriver: vi.fn() };
  const counter = { nextCode: vi.fn() };
  const trips = { findViewableTrip: vi.fn() };
  const access = { canSeeDriver: vi.fn() };
  const users = { findDriverInOrganization: vi.fn() };
  const vehicles = { requireActive: vi.fn() };
  const organizations = { findById: vi.fn() };
  const service = new TripPlanningService(
    planning as never,
    counter as never,
    trips as never,
    access as never,
    users as never,
    vehicles as never,
    organizations as never,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    planning.create.mockResolvedValue({ _id: tripId });
    planning.findById.mockResolvedValue({ driver: driverId, vehicleId, startedAt, cargo: null });
    planning.updatePlanned.mockResolvedValue({ _id: tripId });
    planning.deletePlanned.mockResolvedValue({ _id: tripId });
    planning.findWithDriver.mockResolvedValue(row);
    counter.nextCode.mockResolvedValue('T-10001');
    trips.findViewableTrip.mockResolvedValue({ _id: tripId, organization, status: TripStatus.PLANNED });
    access.canSeeDriver.mockResolvedValue(true);
    users.findDriverInOrganization.mockResolvedValue({ _id: driverId, status: UserStatus.ACTIVE });
    vehicles.requireActive.mockResolvedValue({ _id: vehicleId, label: 'Van 1', speedLimitKmh: null });
    organizations.findById.mockResolvedValue({ settings: { speedLimitKmh: 55 } });
  });

  it('plans a trip with the vehicle label and the organization speed limit', async () => {
    const { data } = await service.plan(viewer, dto);
    expect(planning.create).toHaveBeenCalledWith({
      code: 'T-10001',
      organization,
      driver: driverId,
      vehicleId,
      vehicle: 'Van 1',
      speedLimitKmh: 55,
      startedAt,
      cargo: null,
    });
    expect(data).toMatchObject({ _id: tripId.toString(), driver: { name: 'Youssef Nabil' } });
  });

  it("uses the vehicle's own speed limit when it has one", async () => {
    vehicles.requireActive.mockResolvedValue({ _id: vehicleId, label: 'Van 1', speedLimitKmh: 90 });
    await service.plan(viewer, dto);
    expect(planning.create).toHaveBeenCalledWith(expect.objectContaining({ speedLimitKmh: 90 }));
    expect(organizations.findById).not.toHaveBeenCalled();
  });

  it.each([
    ['is outside the viewer’s scope', () => access.canSeeDriver.mockResolvedValue(false)],
    ['does not exist', () => users.findDriverInOrganization.mockResolvedValue(null)],
    ['is deactivated', () => users.findDriverInOrganization.mockResolvedValue({ _id: driverId, status: UserStatus.INACTIVE })],
  ])('refuses a driver who %s, without using up a trip code', async (_case, arrange) => {
    arrange();
    await expect(service.plan(viewer, dto)).rejects.toThrow(UnprocessableEntityException);
    expect(counter.nextCode).not.toHaveBeenCalled();
    expect(planning.create).not.toHaveBeenCalled();
  });

  it('keeps the fields that were not sent', async () => {
    const cargo = { description: null, weightKg: 300, hazardous: false };
    planning.findById.mockResolvedValue({ driver: driverId, vehicleId, startedAt, cargo });
    const later = new Date(startedAt.getTime() + 60 * 60 * 1000);
    await service.update(viewer, tripId, { startedAt: later });
    expect(planning.updatePlanned).toHaveBeenCalledWith(
      tripId,
      expect.objectContaining({ driver: driverId, vehicleId, cargo, startedAt: later }),
    );
  });

  it('removes the cargo with null', async () => {
    planning.findById.mockResolvedValue({ driver: driverId, vehicleId, startedAt, cargo: { weightKg: 300 } });
    await service.update(viewer, tripId, { cargo: null });
    expect(planning.updatePlanned).toHaveBeenCalledWith(tripId, expect.objectContaining({ cargo: null }));
  });

  it('takes the label and speed limit of a new vehicle', async () => {
    vehicles.requireActive.mockResolvedValue({ _id: vehicleId, label: 'Van 2', speedLimitKmh: 90 });
    await service.update(viewer, tripId, { vehicleId: vehicleId.toString() });
    expect(planning.updatePlanned).toHaveBeenCalledWith(
      tripId,
      expect.objectContaining({ vehicleId, vehicle: 'Van 2', speedLimitKmh: 90 }),
    );
  });

  it('refuses an unsafe trip with every reason, and writes nothing', async () => {
    vehicles.requireActive.mockResolvedValue({ _id: vehicleId, label: 'Van 1', maxLoadKg: 500, hazmatApproved: false });
    const cargo = { description: null, weightKg: 800, hazardous: true };
    for (const attempt of [service.plan(viewer, { ...dto, cargo }), service.update(viewer, tripId, { cargo })]) {
      const error = await attempt.catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect((error as Error).message).toMatch(/500 kg.*vehicle is not approved.*driver is not qualified/);
    }
    expect(counter.nextCode).not.toHaveBeenCalled();
    expect(planning.create).not.toHaveBeenCalled();
    expect(planning.updatePlanned).not.toHaveBeenCalled();
  });

  it('answers 409 for a trip that has started, and writes nothing', async () => {
    trips.findViewableTrip.mockResolvedValue({ _id: tripId, organization, status: TripStatus.RECORDING });
    await expect(service.update(viewer, tripId, { startedAt })).rejects.toMatchObject({ status: 409 });
    await expect(service.cancel(viewer, tripId)).rejects.toMatchObject({ status: 409 });
    expect(planning.updatePlanned).not.toHaveBeenCalled();
    expect(planning.deletePlanned).not.toHaveBeenCalled();
  });

  it('answers 409 if the trip starts between the check and the write', async () => {
    planning.updatePlanned.mockResolvedValue(null);
    planning.deletePlanned.mockResolvedValue(null);
    await expect(service.update(viewer, tripId, { startedAt })).rejects.toMatchObject({ status: 409 });
    await expect(service.cancel(viewer, tripId)).rejects.toMatchObject({ status: 409 });
  });

  it('DTOs refuse a past start, unknown fields and an empty update', () => {
    const body = { ...dto, startedAt: startedAt.toISOString() };
    expect(planTripSchema.safeParse(body).success).toBe(true);
    expect(planTripSchema.safeParse({ ...body, startedAt: '2020-01-01T00:00:00.000Z' }).success).toBe(false);
    expect(planTripSchema.safeParse({ ...body, speedLimitKmh: 200 }).success).toBe(false);
    expect(updatePlannedTripSchema.safeParse({}).success).toBe(false);
  });
});

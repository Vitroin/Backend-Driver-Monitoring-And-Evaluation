import { AllowedRoles } from '@common/decorators';
import { TripRisk, TripSource, TripStatus, UserRole } from '@common/enums';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { buildUser } from '../../../test/factories/user.factory';
import { startRideSchema } from './dtos';
import { RidesController } from './rides.controller';
import { RidesService } from './rides.service';

describe('RidesService', () => {
  const driver = buildUser({ role: UserRole.INDEPENDENT_DRIVER });
  const ride = {
    _id: new Types.ObjectId(),
    code: 'T-1',
    status: TripStatus.COMPLETED,
    startedAt: new Date(),
    speedLimitKmh: 60,
    durationSeconds: 600,
    distanceKm: 5,
    averageSpeedKmh: 30,
    topSpeedKmh: 62,
    eventsCount: 1,
    score: 80.6,
    detection: { parametersVersion: 'v1', evaluated: [], notEvaluated: ['drowsiness'] },
  };
  const rides = { findRide: vi.fn(), findPage: vi.fn(), countRides: vi.fn() };
  const recording = { start: vi.fn(), stop: vi.fn() };
  const map = { getDriverTripMap: vi.fn() };
  const incidents = { findByTrip: vi.fn() };
  const service = new RidesService(rides as never, recording as never, map as never, incidents as never);

  beforeEach(() => {
    vi.resetAllMocks();
    rides.findRide.mockResolvedValue(ride);
    incidents.findByTrip.mockResolvedValue([]);
    map.getDriverTripMap.mockResolvedValue({ route: { points: [] } });
  });

  it('starts a ride of the phone, without an organization', async () => {
    recording.start.mockResolvedValue({ ...ride, status: TripStatus.RECORDING, score: null });
    const { data } = await service.start(driver, { speedLimitKmh: 60 });
    expect(recording.start).toHaveBeenCalledWith(
      expect.objectContaining({ driver: driver._id, organization: null, source: TripSource.PHONE, speedLimitKmh: 60 }),
    );
    expect(data).toMatchObject({ status: TripStatus.RECORDING, score: null, risk: null });
  });

  it("is a 404 for another driver's ride, whatever the route", async () => {
    rides.findRide.mockResolvedValue(null);
    await expect(service.get(driver, ride._id)).rejects.toThrow(NotFoundException);
    await expect(service.stop(driver, ride._id)).rejects.toThrow(NotFoundException);
    expect(rides.findRide).toHaveBeenCalledWith(driver._id, ride._id);
    expect(recording.stop).not.toHaveBeenCalled();
    expect(incidents.findByTrip).not.toHaveBeenCalled();
  });

  it('passes on that the ride is not recording', async () => {
    recording.stop.mockRejectedValue(new ConflictException());
    await expect(service.stop(driver, ride._id)).rejects.toThrow(ConflictException);
  });

  it('shows the score with its risk, and what was not measured', async () => {
    const { data } = await service.get(driver, ride._id);
    expect(data).toMatchObject({ score: 80.6, risk: TripRisk.MEDIUM, notEvaluated: ['drowsiness'] });
  });
});

describe('RidesController', () => {
  it('is for independent drivers only', () => {
    expect(new Reflector().get(AllowedRoles, RidesController)).toEqual([UserRole.INDEPENDENT_DRIVER]);
  });

  it('needs a sensible speed limit', () => {
    const accepts = (speedLimitKmh: unknown) => startRideSchema.safeParse({ speedLimitKmh }).success;
    expect([20, 60, 140].every(accepts)).toBe(true);
    expect([undefined, null, 0, 19, 141, 50.5, '60'].some(accepts)).toBe(false);
  });
});

import { IncidentType, TripStatus, UserRole } from '@common/enums';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { telemetryBatchSchema, type TelemetrySampleDto } from './dtos';
import { routePoints, TelemetryService } from './telemetry.service';

const T0 = Date.UTC(2027, 0, 10, 8);
const sample = (fields: Partial<TelemetrySampleDto> = {}): TelemetrySampleDto => ({
  recordedAt: T0,
  latitude: 30.05,
  longitude: 31.24,
  headingDeg: 90,
  speedKmh: 32.5,
  accelXMs2: -1.2,
  accelYMs2: 0,
  accelZMs2: 9.8,
  yawRateDegS: 0,
  steeringDeg: 3,
  wheelRpm: 410,
  brakeOn: false,
  headwayM: null,
  ...fields,
});

describe('TelemetryService', () => {
  const driver = {
    _id: new Types.ObjectId(),
    role: UserRole.DRIVER,
    organization: new Types.ObjectId(),
    permissions: [],
  };
  const tripId = new Types.ObjectId().toString();
  const batches = { saveOnce: vi.fn(), findSequences: vi.fn(), exists: vi.fn() };
  const trips = { findOne: vi.fn(), updateOne: vi.fn() };
  const routes = { addPoints: vi.fn() };
  const queue = { add: vi.fn() };
  const service = new TelemetryService(batches as never, trips as never, routes as never, queue as never);
  const batch = { tripId, sequence: 3, samples: [sample()], detections: [] };

  beforeEach(() => {
    vi.resetAllMocks();
    trips.findOne.mockResolvedValue({ status: TripStatus.RECORDING });
  });

  it("looks for the trip among the driver's own, and answers 404 otherwise", async () => {
    trips.findOne.mockResolvedValue(null);
    await expect(service.saveBatch(driver, batch)).rejects.toThrow(NotFoundException);
    expect(trips.findOne.mock.calls[0][0]).toEqual({ _id: new Types.ObjectId(tripId), driver: driver._id });
    expect(batches.saveOnce).not.toHaveBeenCalled();
  });

  it.each([TripStatus.RECORDING, TripStatus.UPLOADING])('stores a batch while the trip is %s', async (status) => {
    trips.findOne.mockResolvedValue({ status });
    await expect(service.saveBatch(driver, batch)).resolves.toEqual({ sequence: 3 });
    expect(batches.saveOnce).toHaveBeenCalledTimes(1);
  });

  it('writes the batch after the route points, so a half-saved batch is sent again', async () => {
    routes.addPoints.mockRejectedValue(new Error('database down'));
    await expect(service.saveBatch(driver, batch)).rejects.toThrow('database down');
    expect(batches.saveOnce).not.toHaveBeenCalled();
  });

  it('refuses new data once the trip is complete, but accepts a late copy', async () => {
    trips.findOne.mockResolvedValue({ status: TripStatus.PROCESSING });
    batches.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(service.saveBatch(driver, batch)).rejects.toThrow(ConflictException);
    await expect(service.saveBatch(driver, batch)).resolves.toEqual({ sequence: 3 });
    expect(batches.saveOnce).not.toHaveBeenCalled();
  });

  it('lists the missing batches and keeps waiting', async () => {
    trips.findOne.mockResolvedValue({ status: TripStatus.UPLOADING });
    batches.findSequences.mockResolvedValue([0, 2]);
    await expect(service.complete(driver, { tripId, batchCount: 4 })).resolves.toEqual({
      complete: false,
      missing: [1, 3],
    });
    expect(trips.updateOne).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('moves the trip to processing when nothing is missing', async () => {
    trips.findOne.mockResolvedValue({ status: TripStatus.UPLOADING });
    batches.findSequences.mockResolvedValue([0, 1]);
    await expect(service.complete(driver, { tripId, batchCount: 2 })).resolves.toEqual({ complete: true, missing: [] });
    expect(trips.updateOne.mock.calls[0][1]).toEqual({ $set: { status: TripStatus.PROCESSING } });
    expect(queue.add).toHaveBeenCalledWith(tripId);
    expect(trips.updateOne).toHaveBeenCalledBefore(queue.add);
  });

  it('queues the trip again when the phone asks again', async () => {
    trips.findOne.mockResolvedValue({ status: TripStatus.PROCESSING });
    await expect(service.complete(driver, { tripId, batchCount: 2 })).resolves.toEqual({ complete: true, missing: [] });
    expect(queue.add).toHaveBeenCalledWith(tripId);
  });

  it('leaves a finished trip alone', async () => {
    trips.findOne.mockResolvedValue({ status: TripStatus.COMPLETED });
    await service.complete(driver, { tripId, batchCount: 2 });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('refuses to complete a trip that is still recording', async () => {
    await expect(service.complete(driver, { tripId, batchCount: 1 })).rejects.toThrow(ConflictException);
  });
});

describe('routePoints', () => {
  const trip = new Types.ObjectId();

  it('keeps one GPS fix per second and skips samples without one', () => {
    const points = routePoints(trip, [
      sample({ recordedAt: T0, latitude: null, longitude: null }),
      sample({ recordedAt: T0 + 100 }),
      sample({ recordedAt: T0 + 200 }),
      sample({ recordedAt: T0 + 1000, speedKmh: null }),
    ]);
    expect(points.map(({ recordedAt }) => recordedAt.getTime() - T0)).toEqual([100, 1000]);
    expect(points[1].speedKmh).toBeNull();
  });
});

describe('telemetryBatchSchema', () => {
  const tripId = new Types.ObjectId().toString();
  const parse = (fields: object) =>
    telemetryBatchSchema.safeParse({ tripId, sequence: 0, samples: [sample()], detections: [], ...fields }).success;

  it('accepts a normal batch', () => expect(parse({})).toBe(true));
  it('refuses half a position', () => expect(parse({ samples: [sample({ longitude: null })] })).toBe(false));
  it('refuses a reading that was left out', () => {
    const { brakeOn: _, ...incomplete } = sample();
    expect(parse({ samples: [incomplete] })).toBe(false);
  });
  it('refuses driving actions as detections', () => {
    const detection = { startedAt: T0, durationMs: 1000, confidence: 0.9 };
    expect(parse({ detections: [{ ...detection, type: IncidentType.PHONE_USAGE }] })).toBe(true);
    expect(parse({ detections: [{ ...detection, type: IncidentType.HARSH_BRAKING }] })).toBe(false);
  });
});

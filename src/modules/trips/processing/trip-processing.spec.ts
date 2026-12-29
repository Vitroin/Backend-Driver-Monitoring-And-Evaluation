import { IncidentSeverity, IncidentType, TripSource, TripStatus } from '@common/enums';
import { Types } from 'mongoose';
import { TripProcessingQueue } from './trip-processing.queue';
import { TripProcessingService } from './trip-processing.service';

const tripId = new Types.ObjectId().toString();

describe('TripProcessingService', () => {
  const _id = new Types.ObjectId(tripId);
  const sample = (recordedAt: number) => ({
    recordedAt,
    speedKmh: 36,
    latitude: null,
    longitude: null,
    accelXMs2: 1,
    accelYMs2: 2,
    yawRateDegS: null,
    steeringDeg: null,
    wheelRpm: null as number | null,
    brakeOn: null,
  });
  const batches = {
    async *streamBatches() {
      yield { samples: [sample(0), sample(1000)] };
      yield { samples: [sample(2000), sample(100_000)] };
    },
  };
  const trips = { findOne: vi.fn(), updateOne: vi.fn() };
  const fastApi = { analyzeTrip: vi.fn() };
  const incidents = { createMany: vi.fn() };
  const transactions = { run: (work: () => Promise<unknown>) => work() };
  const events = { emitAsync: vi.fn() };
  const service = new TripProcessingService(
    batches as never,
    trips as never,
    fastApi as never,
    incidents as never,
    transactions as never,
    events as never,
  );
  const measured = { durationSeconds: 100, distanceKm: 0.02, averageSpeedKmh: 0.7, topSpeedKmh: 36 };
  const ride = { _id, id: tripId, source: TripSource.PHONE, driver: 'driver', organization: null, speedLimitKmh: 60 };
  const braking = {
    type: IncidentType.HARSH_BRAKING,
    started_at: 1000,
    duration_ms: 1500,
    severity: IncidentSeverity.MEDIUM,
    verified: true,
    peak: 7.5,
    threshold: 5.98,
    speed_kmh: 50,
    latitude: 30,
    longitude: 31,
  };
  const analysis = {
    trip_id: tripId,
    parameters_version: 'v1',
    evaluated: [IncidentType.HARSH_BRAKING, IncidentType.HARSH_ACCELERATION, IncidentType.SPEEDING],
    not_evaluated: [IncidentType.DROWSINESS],
    incidents: [braking, { ...braking, started_at: 5000, verified: false }],
  };
  const saved = () => trips.updateOne.mock.calls[0][1].$set;

  beforeEach(() => {
    vi.resetAllMocks();
    trips.findOne.mockResolvedValue(ride);
    trips.updateOne.mockResolvedValue({});
    fastApi.analyzeTrip.mockResolvedValue(analysis);
  });

  it('only measures a trip the unit in the car recorded', async () => {
    trips.findOne.mockResolvedValue({ ...ride, source: TripSource.CAR });
    vi.spyOn(batches, 'streamBatches').mockImplementationOnce(async function* () {
      yield { samples: [sample(0), sample(1000)] };
      yield { samples: [sample(2000), { ...sample(100_000), wheelRpm: 300 }] };
    });
    await service.process(tripId);
    expect(trips.updateOne).toHaveBeenCalledWith({ _id, status: TripStatus.PROCESSING }, { $set: measured });
    expect(fastApi.analyzeTrip).not.toHaveBeenCalled();
  });

  it('scores a school or fleet trip that the driver recorded with their phone, and tells the others', async () => {
    trips.findOne.mockResolvedValue({ ...ride, source: TripSource.CAR });
    await service.process(tripId);
    expect(saved()).toMatchObject({ status: TripStatus.COMPLETED, source: TripSource.PHONE });
    expect(events.emitAsync).toHaveBeenCalledWith('trip.completed', _id);
  });

  it('completes a ride with its score, and charges only verified incidents', async () => {
    await service.process(tripId);
    expect(saved()).toMatchObject({ ...measured, status: TripStatus.COMPLETED, score: 96, eventsCount: 1 });
    expect(saved().detection).toEqual({
      parametersVersion: 'v1',
      evaluated: analysis.evaluated,
      notEvaluated: analysis.not_evaluated,
    });
    const [stored] = incidents.createMany.mock.calls[0];
    expect(stored.map((each: { pointsDeducted: number }) => each.pointsDeducted)).toEqual([4, 0]);
    expect(stored[0]).toMatchObject({ trip: _id, driver: 'driver', organization: null, durationMs: 1500 });
    expect(stored[0].penalty).toEqual({ risk: 2, frequency: 1, duration: 1, severity: 2, correlation: 1 });
  });

  it('sends missing readings as null', async () => {
    await service.process(tripId);
    const { samples } = fastApi.analyzeTrip.mock.calls[0][0];
    expect(samples).toHaveLength(4);
    expect(samples[0]).toEqual({
      recorded_at: 0,
      speed_kmh: 36,
      accel_x_ms2: 1,
      accel_y_ms2: 2,
      yaw_rate_deg_s: null,
      latitude: null,
      longitude: null,
    });
  });

  it('gives no score when harsh driving could not be measured, instead of 100', async () => {
    fastApi.analyzeTrip.mockResolvedValue({ ...analysis, evaluated: [IncidentType.SPEEDING], incidents: [] });
    await service.process(tripId);
    expect(saved()).toMatchObject({ status: TripStatus.COMPLETED, score: null, eventsCount: 0 });
  });

  it('changes nothing when the analysis fails or is not understood, so the job is tried again', async () => {
    fastApi.analyzeTrip.mockRejectedValueOnce(new Error('down'));
    await expect(service.process(tripId)).rejects.toThrow('down');
    fastApi.analyzeTrip.mockResolvedValueOnce({ success: true });
    await expect(service.process(tripId)).rejects.toThrow();
    expect(trips.updateOne).not.toHaveBeenCalled();
    expect(incidents.createMany).not.toHaveBeenCalled();
  });

  it('adds no incidents twice when it runs again', async () => {
    trips.findOne.mockResolvedValueOnce(null); // already completed
    await service.process(tripId);
    trips.updateOne.mockResolvedValueOnce(null); // completed meanwhile by another worker
    await service.process(tripId);
    expect(incidents.createMany).not.toHaveBeenCalled();
  });
});

describe('TripProcessingQueue', () => {
  const queue = { add: vi.fn(), getJob: vi.fn() };
  const trips = { find: vi.fn() };
  const service = new TripProcessingQueue(queue as never, trips as never);
  beforeEach(() => vi.resetAllMocks());

  it("uses the trip's id as the job's id, so a trip is queued once", async () => {
    await service.add(tripId);
    expect(queue.add.mock.calls[0].slice(1)).toMatchObject([{ tripId }, { jobId: tripId, attempts: 10 }]);
  });

  it('queues the trips that were left waiting', async () => {
    trips.find.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    await service.addWaiting();
    expect(trips.find.mock.calls[0][0]).toEqual({ status: TripStatus.PROCESSING, durationSeconds: null });
    expect(queue.add.mock.calls.map(([, data]) => data.tripId)).toEqual(['a', 'b']);
  });

  it('starts again when the tries are used up, and leaves a job alone that is still being tried', async () => {
    const failed = { isFailed: () => Promise.resolve(true), remove: vi.fn() };
    const waiting = { isFailed: () => Promise.resolve(false), remove: vi.fn() };
    trips.find.mockResolvedValue([{ id: 'failed' }, { id: 'waiting' }]);
    queue.getJob.mockImplementation((id: string) => Promise.resolve(id === 'failed' ? failed : waiting));
    await service.addWaiting();
    // Removed first: BullMQ ignores a new job with the id of one it still has
    expect(failed.remove.mock.invocationCallOrder[0]).toBeLessThan(queue.add.mock.invocationCallOrder[0]);
    expect(queue.add.mock.calls.map(([, data]) => data.tripId)).toEqual(['failed']);
    expect(waiting.remove).not.toHaveBeenCalled();
  });

  it('never rejects, because nobody waits for it when the API starts', async () => {
    vi.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
    trips.find.mockRejectedValue(new Error('database down'));
    await expect(service.addWaiting()).resolves.toBeUndefined();
  });
});

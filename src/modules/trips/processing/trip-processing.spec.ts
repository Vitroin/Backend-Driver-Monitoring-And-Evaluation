import { TripStatus } from '@common/enums';
import { Types } from 'mongoose';
import { TripProcessingQueue } from './trip-processing.queue';
import { TripProcessingService } from './trip-processing.service';

const tripId = new Types.ObjectId().toString();

describe('TripProcessingService', () => {
  it('measures all batches as one trip, and saves only while it is processing', async () => {
    const sample = (recordedAt: number) => ({ recordedAt, speedKmh: 36, latitude: null, longitude: null });
    const batches = {
      async *streamBatches() {
        yield { samples: [sample(0), sample(1000)] };
        yield { samples: [sample(2000), sample(100_000)] };
      },
    };
    const trips = { updateOne: vi.fn() };
    await new TripProcessingService(batches as never, trips as never).process(tripId);
    expect(trips.updateOne).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(tripId), status: TripStatus.PROCESSING },
      { $set: { durationSeconds: 100, distanceKm: 0.02, averageSpeedKmh: 0.7, topSpeedKmh: 36 } },
    );
  });
});

describe('TripProcessingQueue', () => {
  const queue = { add: vi.fn() };
  const trips = { find: vi.fn() };
  const service = new TripProcessingQueue(queue as never, trips as never);
  beforeEach(() => vi.resetAllMocks());

  it("uses the trip's id as the job's id, so a trip is queued once", async () => {
    await service.add(tripId);
    expect(queue.add.mock.calls[0].slice(1)).toMatchObject([{ tripId }, { jobId: tripId, attempts: 5 }]);
  });

  it('queues the trips that were left waiting', async () => {
    trips.find.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    await service.addWaiting();
    expect(trips.find.mock.calls[0][0]).toEqual({ status: TripStatus.PROCESSING, durationSeconds: null });
    expect(queue.add.mock.calls.map(([, data]) => data.tripId)).toEqual(['a', 'b']);
  });

  it('never rejects, because nobody waits for it when the API starts', async () => {
    vi.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
    trips.find.mockRejectedValue(new Error('database down'));
    await expect(service.addWaiting()).resolves.toBeUndefined();
  });
});

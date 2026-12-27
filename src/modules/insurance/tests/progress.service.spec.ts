import { TripStatus } from '@common/enums';
import { Types } from 'mongoose';
import { ClientStatus } from '../clients/client.model';
import { ProgressService } from '../progress/progress.service';

describe('ProgressService', () => {
  const [a, b] = Array.from({ length: 2 }, () => new Types.ObjectId());
  const [driverA, driverB] = Array.from({ length: 2 }, () => new Types.ObjectId());
  const trip = (driver: Types.ObjectId, status: TripStatus, distanceKm: number | null = null) => ({
    driver,
    status,
    distanceKm,
  });

  const clients = { find: vi.fn(), markUnderReview: vi.fn() };
  const trips = { findOfDrivers: vi.fn() };
  const service = new ProgressService(clients as never, trips as never);

  beforeEach(() => {
    vi.resetAllMocks();
    trips.findOfDrivers.mockResolvedValue([
      trip(driverA, TripStatus.COMPLETED, 5), // exactly the minimum counts
      trip(driverA, TripStatus.COMPLETED, 4.9),
      trip(driverA, TripStatus.FAILED),
      trip(driverA, TripStatus.RECORDING),
      trip(driverA, TripStatus.PROCESSING),
      trip(driverB, TripStatus.COMPLETED, 12),
    ]);
  });

  it("sorts each client's own trips by whether they count", async () => {
    const tripCounts = await service.countTrips([
      { _id: a, driver: driverA, minTripKm: 5 },
      { _id: b, driver: { _id: driverB }, minTripKm: 5 }, // the looked-up account works too
    ]);
    expect(tripCounts.get(a.toString())).toEqual({ valid: 1, unfinished: 2, tooShort: 1, failed: 1 });
    expect(tripCounts.get(b.toString())).toEqual({ valid: 1, unfinished: 0, tooShort: 0, failed: 0 });
  });

  it('moves only the clients who drove enough trips to under review', async () => {
    clients.find.mockResolvedValue([
      { _id: a, driver: driverA, minTripKm: 5, requiredTrips: 2 },
      { _id: b, driver: driverB, minTripKm: 5, requiredTrips: 1 },
    ]);
    await service.moveFinishedToReview({ driver: a });
    expect(clients.find).toHaveBeenCalledWith({ driver: a, status: ClientStatus.IN_PROGRESS });
    expect(clients.markUnderReview).toHaveBeenCalledWith([b]);
  });
});

import { TripStatus, UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { ClientTripsService } from '../client-trips/client-trips.service';
import { ClientStatus } from '../clients/client.model';
import { TripState } from '../progress/trip-state';

describe('ClientTripsService', () => {
  const [organization, driver, clientId, tripId] = Array.from({ length: 4 }, () => new Types.ObjectId());
  const employee = { _id: new Types.ObjectId(), role: UserRole.INSURANCE_MANAGER, organization };
  const query = { maxPoints: 100 };

  const clients = { findOne: vi.fn() };
  const trips = { findOfDrivers: vi.fn() };
  const maps = { getDriverTripMap: vi.fn() };
  const progress = { moveFinishedToReview: vi.fn() };
  const service = new ClientTripsService(clients as never, trips as never, maps as never, progress as never);

  const clientIs = (status: ClientStatus) => clients.findOne.mockResolvedValue({ driver, minTripKm: 5, status });
  const mapOf = (status: TripStatus) => ({
    trip: { status, distanceKm: 12 },
    incidents: [{ id: '1', clipUrl: 'https://video' }],
  });

  beforeEach(() => {
    vi.resetAllMocks();
    clientIs(ClientStatus.IN_PROGRESS);
    maps.getDriverTripMap.mockResolvedValue(mapOf(TripStatus.COMPLETED));
  });

  it("lists only this client's trips, also those too short to count", async () => {
    trips.findOfDrivers.mockResolvedValue([
      { _id: tripId, status: TripStatus.COMPLETED, distanceKm: 3, startedAt: new Date() },
    ]);
    const { data } = await service.list(employee, clientId);
    expect(progress.moveFinishedToReview).toHaveBeenCalledWith({ _id: clientId, organization });
    expect(clients.findOne).toHaveBeenCalledWith({ _id: clientId, organization });
    expect(trips.findOfDrivers).toHaveBeenCalledWith([driver]);
    expect(data).toMatchObject([{ _id: tripId.toString(), state: TripState.TOO_SHORT }]);
  });

  it('opens a finished trip without video', async () => {
    const { data } = await service.getMap(employee, clientId, tripId, query);
    expect(maps.getDriverTripMap).toHaveBeenCalledWith(driver, tripId, query);
    expect(data.incidents).toEqual([{ id: '1' }]);
  });

  it('refuses a trip that is still recording', async () => {
    maps.getDriverTripMap.mockResolvedValue(mapOf(TripStatus.RECORDING));
    await expect(service.getMap(employee, clientId, tripId, query)).rejects.toMatchObject({ status: 409 });
  });

  it.each([ClientStatus.INVITED, ClientStatus.REFUSED, ClientStatus.STOPPED, ClientStatus.WITHDRAWN])(
    'shows no trips when the application is %s',
    async (status) => {
      clientIs(status);
      await expect(service.list(employee, clientId)).rejects.toMatchObject({ status: 403 });
      await expect(service.getMap(employee, clientId, tripId, query)).rejects.toMatchObject({ status: 403 });
      expect(trips.findOfDrivers).not.toHaveBeenCalled();
      expect(maps.getDriverTripMap).not.toHaveBeenCalled();
    },
  );

  it("is a 404 for another company's client", async () => {
    clients.findOne.mockResolvedValue(null);
    await expect(service.list(employee, clientId)).rejects.toMatchObject({ status: 404 });
  });
});

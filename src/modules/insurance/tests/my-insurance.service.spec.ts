import { TripStatus, UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { ClientStatus } from '../clients/client.model';
import { MyInsuranceService } from '../my-insurance/my-insurance.service';
import { TripState } from '../progress/trip-state';

describe('MyInsuranceService', () => {
  const [organization, driverId, clientId] = Array.from({ length: 3 }, () => new Types.ObjectId());
  const driver = { _id: driverId, role: UserRole.DRIVER, organization };
  const terms = { requiredTrips: 10, minTripKm: 5 };
  const application = (status: ClientStatus) => ({
    _id: clientId,
    organization,
    car: 'Elantra 2022',
    ...terms,
    status,
    acceptedAt: null,
  });

  const clients = { findOne: vi.fn(), updateOne: vi.fn() };
  const organizations = { getById: vi.fn() };
  const trips = { start: vi.fn(), findOfDrivers: vi.fn() };
  const progress = { moveFinishedToReview: vi.fn(), countTrips: vi.fn() };
  const service = new MyInsuranceService(clients as never, organizations as never, trips as never, progress as never);

  const progressIs = (valid: number, unfinished: number) =>
    progress.countTrips.mockResolvedValue(new Map([[clientId.toString(), { valid, unfinished, tooShort: 0, failed: 0 }]]));

  beforeEach(() => {
    vi.resetAllMocks();
    organizations.getById.mockResolvedValue({ name: 'Nile Insurance', settings: { speedLimitKmh: 60 } });
    clients.findOne.mockResolvedValue(application(ClientStatus.INVITED));
    clients.updateOne.mockResolvedValue({});
    progressIs(0, 0);
  });

  it("shows the insurer's name and terms", async () => {
    const { data } = await service.get(driver);
    expect(clients.findOne).toHaveBeenCalledWith({ driver: driverId });
    expect(data).toMatchObject({ insurer: 'Nile Insurance', ...terms, status: ClientStatus.INVITED });
  });

  it('accepts only the terms the client read', async () => {
    await service.accept(driver, terms);
    expect(clients.updateOne).toHaveBeenCalledWith(
      { driver: driverId, status: ClientStatus.INVITED, ...terms },
      { $set: { status: ClientStatus.IN_PROGRESS, acceptedAt: expect.any(Date) } },
    );

    clients.updateOne.mockResolvedValue(null);
    await expect(service.accept(driver, terms)).rejects.toThrow('The terms have changed');
    clients.findOne.mockResolvedValue(application(ClientStatus.REFUSED));
    await expect(service.accept(driver, terms)).rejects.toThrow('your application is refused');
  });

  it('insures for one year, only at the price the client read', async () => {
    vi.useFakeTimers({ now: new Date('2028-02-28T22:30:00Z') }); // 29 February in Egypt
    await service.acceptOffer(driver, { yearlyPriceEgp: 12500 });
    vi.useRealTimers();
    expect(clients.updateOne).toHaveBeenCalledWith(
      { driver: driverId, status: ClientStatus.OFFERED, yearlyPriceEgp: 12500 },
      { $set: { status: ClientStatus.INSURED, insuredFrom: '2028-02-29', insuredUntil: '2029-02-28' } },
    );

    clients.updateOne.mockResolvedValue(null);
    clients.findOne.mockResolvedValue(application(ClientStatus.OFFERED));
    await expect(service.acceptOffer(driver, { yearlyPriceEgp: 9000 })).rejects.toThrow('The price has changed');
  });

  it.each([
    ['refuse', [ClientStatus.INVITED], ClientStatus.REFUSED],
    ['refuseOffer', [ClientStatus.OFFERED], ClientStatus.REFUSED],
    ['stop', [ClientStatus.IN_PROGRESS, ClientStatus.UNDER_REVIEW], ClientStatus.STOPPED],
  ] as const)('%s only works while the application is %s', async (action, from, to) => {
    await service[action](driver);
    expect(clients.updateOne).toHaveBeenCalledWith({ driver: driverId, status: { $in: from } }, { $set: { status: to } });

    clients.updateOne.mockResolvedValue(null);
    await expect(service[action](driver)).rejects.toMatchObject({ status: 409 });
  });

  it('starts a trip for the insurer', async () => {
    clients.findOne.mockResolvedValue(application(ClientStatus.IN_PROGRESS));
    progressIs(8, 1);
    trips.start.mockResolvedValue({ _id: clientId, status: TripStatus.RECORDING, startedAt: new Date(), distanceKm: null });
    const { data } = await service.startTrip(driver);
    expect(trips.start).toHaveBeenCalledWith({
      driver: driverId,
      organization,
      vehicle: 'Elantra 2022',
      speedLimitKmh: 60,
    });
    expect(data.state).toBe(TripState.UNFINISHED);
  });

  it('refuses a trip before accepting, and one more than needed', async () => {
    await expect(service.startTrip(driver)).rejects.toMatchObject({ status: 409 });
    clients.findOne.mockResolvedValue(application(ClientStatus.IN_PROGRESS));
    progressIs(9, 1);
    await expect(service.startTrip(driver)).rejects.toMatchObject({ status: 409 });
    expect(trips.start).not.toHaveBeenCalled();
  });

  it('is a 404 for a driver without an application', async () => {
    clients.findOne.mockResolvedValue(null);
    clients.updateOne.mockResolvedValue(null);
    for (const call of [service.get(driver), service.accept(driver, terms), service.refuse(driver), service.stop(driver)]) {
      await expect(call).rejects.toMatchObject({ status: 404 });
    }
  });
});

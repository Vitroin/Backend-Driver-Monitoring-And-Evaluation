import { UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { ClientStatus } from '../clients/client.model';
import { MyInsuranceService } from '../my-insurance/my-insurance.service';

describe('MyInsuranceService', () => {
  const [organization, driverId] = Array.from({ length: 2 }, () => new Types.ObjectId());
  const driver = { _id: driverId, role: UserRole.DRIVER, organization };
  const terms = { requiredTrips: 10, minTripKm: 5 };
  const application = (status: ClientStatus) => ({ organization, car: 'Elantra 2022', ...terms, status, acceptedAt: null });

  const clients = { findOne: vi.fn(), updateOne: vi.fn() };
  const organizations = { getById: vi.fn() };
  const service = new MyInsuranceService(clients as never, organizations as never);

  beforeEach(() => {
    vi.resetAllMocks();
    organizations.getById.mockResolvedValue({ name: 'Nile Insurance' });
    clients.findOne.mockResolvedValue(application(ClientStatus.INVITED));
    clients.updateOne.mockResolvedValue({});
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
      { $set: { status: ClientStatus.DRIVING, acceptedAt: expect.any(Date) } },
    );

    clients.updateOne.mockResolvedValue(null);
    await expect(service.accept(driver, terms)).rejects.toThrow('The terms have changed');
    clients.findOne.mockResolvedValue(application(ClientStatus.REFUSED));
    await expect(service.accept(driver, terms)).rejects.toThrow('your application is refused');
  });

  it.each([
    ['refuse', ClientStatus.INVITED, ClientStatus.REFUSED],
    ['stop', ClientStatus.DRIVING, ClientStatus.STOPPED],
  ] as const)('%s only works while the application is %s', async (action, from, to) => {
    await service[action](driver);
    expect(clients.updateOne).toHaveBeenCalledWith({ driver: driverId, status: from }, { $set: { status: to } });

    clients.updateOne.mockResolvedValue(null);
    await expect(service[action](driver)).rejects.toMatchObject({ status: 409 });
  });

  it('is a 404 for a driver without an application', async () => {
    clients.findOne.mockResolvedValue(null);
    clients.updateOne.mockResolvedValue(null);
    for (const call of [service.get(driver), service.accept(driver, terms), service.refuse(driver), service.stop(driver)]) {
      await expect(call).rejects.toMatchObject({ status: 404 });
    }
  });
});

import { UserRole } from '@common/enums';
import { mongo, Types } from 'mongoose';
import { ConsentStatus } from '../consent.model';
import { ConsentsService } from '../consents.service';

describe('ConsentsService', () => {
  const [insurer, school, fleet, trainee, fleetDriver, consentId] = Array.from({ length: 6 }, () => new Types.ObjectId());
  const employee = { _id: new Types.ObjectId(), role: UserRole.INSURANCE_ANALYST, organization: insurer };
  const driver = { _id: trainee, role: UserRole.DRIVER, organization: school };
  const email = 'driver@example.com';

  const consents = { create: vi.fn(), exists: vi.fn(), findOfDriver: vi.fn(), updateOne: vi.fn() };
  const users = { findDriversByEmail: vi.fn() };
  const service = new ConsentsService(consents as never, users as never);

  beforeEach(() => {
    vi.resetAllMocks();
    users.findDriversByEmail.mockResolvedValue([{ _id: trainee, organization: school }]);
    consents.exists.mockResolvedValue(false);
    consents.findOfDriver.mockResolvedValue([]);
    consents.updateOne.mockResolvedValue({});
  });

  it('lists whom the driver shares with, not the requests they never accepted', async () => {
    const row = { _id: consentId, driver: trainee, organization: { _id: insurer, name: 'Delta' }, endedAt: null };
    consents.findOfDriver.mockResolvedValue([
      { ...row, acceptedAt: new Date(0) },
      { ...row, _id: fleet, acceptedAt: null },
    ]);
    expect(await service.list(driver)).toEqual([
      {
        _id: consentId.toString(),
        driverId: trainee.toString(),
        organization: { _id: insurer.toString(), name: 'Delta' },
        scopes: ['scores'],
        grantedAt: new Date(0).toISOString(),
        revokedAt: null,
      },
    ]);
  });

  it("asks each of the driver's accounts", async () => {
    users.findDriversByEmail.mockResolvedValue([
      { _id: trainee, organization: school },
      { _id: fleetDriver, organization: fleet },
    ]);
    await service.request(employee, email);
    expect(consents.create.mock.calls.map(([consent]) => consent.driver)).toEqual([trainee, fleetDriver]);
    expect(consents.create).toHaveBeenCalledWith({ driver: trainee, organization: insurer, requestedBy: employee._id });
  });

  it('gives the insurer the same answer whatever happened', async () => {
    const asked = await service.request(employee, email);

    users.findDriversByEmail.mockResolvedValueOnce([]);
    expect(await service.request(employee, email)).toEqual(asked); // no such driver

    consents.exists.mockResolvedValueOnce(true);
    expect(await service.request(employee, email)).toEqual(asked); // refused recently

    consents.create.mockRejectedValueOnce(new mongo.MongoServerError({ message: 'duplicate', code: 11000 }));
    expect(await service.request(employee, email)).toEqual(asked); // already pending or active
  });

  it('does not ask again soon after a refusal', async () => {
    consents.exists.mockResolvedValue(true);
    await service.request(employee, email);
    expect(consents.create).not.toHaveBeenCalled();
  });

  it("does not ask the insurer's own drivers", async () => {
    users.findDriversByEmail.mockResolvedValue([{ _id: trainee, organization: insurer }]);
    await service.request(employee, email);
    expect(consents.create).not.toHaveBeenCalled();
  });

  it.each([
    ['accept', ConsentStatus.PENDING, ConsentStatus.ACTIVE],
    ['refuse', ConsentStatus.PENDING, ConsentStatus.REFUSED],
    ['cancel', ConsentStatus.ACTIVE, ConsentStatus.CANCELLED],
  ] as const)("%s only changes the driver's own %s consent", async (action, from, to) => {
    await service[action](driver, consentId);
    expect(consents.updateOne).toHaveBeenCalledWith(
      { _id: consentId, driver: trainee, status: from },
      { $set: expect.objectContaining({ status: to }) },
    );

    consents.updateOne.mockResolvedValue(null);
    await expect(service[action](driver, consentId)).rejects.toMatchObject({ status: 404 });
  });
});

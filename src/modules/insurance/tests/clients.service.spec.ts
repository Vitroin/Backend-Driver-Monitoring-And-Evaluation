import { UserRole, UserStatus } from '@common/enums';
import { Types } from 'mongoose';
import { ClientStatus } from '../clients/client.model';
import { ClientsService } from '../clients/clients.service';
import { updateClientSchema } from '../clients/dtos';

describe('ClientsService', () => {
  const [organization, driverId, clientId] = Array.from({ length: 3 }, () => new Types.ObjectId());
  const employee = { _id: new Types.ObjectId(), role: UserRole.INSURANCE_ANALYST, organization };
  const terms = { car: 'Elantra 2022', requiredTrips: 10, minTripKm: 5 };
  const row = {
    _id: clientId,
    organization,
    driver: { _id: driverId, fullName: 'Youssef Nabil', email: 'y@example.com', status: UserStatus.WAITING_FOR_ACTIVATION },
    ...terms,
    status: ClientStatus.INVITED,
    acceptedAt: null,
    createdAt: new Date('2026-12-27T00:00:00.000Z'),
  };

  const clients = {
    create: vi.fn(),
    findWithAccount: vi.fn(),
    findOneWithAccount: vi.fn(),
    count: vi.fn(),
    countByStatus: vi.fn(),
    updateOne: vi.fn(),
  };
  const auth = { inviteUser: vi.fn(), deactivateUser: vi.fn() };
  const organizations = { resendDriverInvitation: vi.fn() };
  const transactions = { run: (work: () => Promise<unknown>) => work() };
  const progress = { moveFinishedToReview: vi.fn(), countTrips: vi.fn() };
  const service = new ClientsService(
    clients as never,
    auth as never,
    organizations as never,
    transactions as never,
    progress as never,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    auth.inviteUser.mockResolvedValue({ _id: driverId, passwordHash: 'secret' });
    clients.create.mockResolvedValue({ _id: clientId });
    clients.findWithAccount.mockResolvedValue([row]);
    clients.findOneWithAccount.mockResolvedValue(row);
    clients.updateOne.mockResolvedValue({ driver: driverId, acceptedAt: null });
    progress.countTrips.mockResolvedValue(new Map([[clientId.toString(), { valid: 4, unfinished: 0, tooShort: 1, failed: 0 }]]));
  });

  it("creates a driver account in the insurer's organization, and the client", async () => {
    const { data } = await service.register(employee, { name: 'Youssef Nabil', email: 'y@example.com', ...terms });
    expect(auth.inviteUser).toHaveBeenCalledWith({
      fullName: 'Youssef Nabil',
      email: 'y@example.com',
      role: UserRole.DRIVER,
      organization: organization.toString(),
    });
    expect(clients.create).toHaveBeenCalledWith({ organization, driver: driverId, ...terms });
    expect(data).toMatchObject({ driver: { name: 'Youssef Nabil' }, status: ClientStatus.INVITED, ...terms });
    expect(JSON.stringify(data)).not.toContain('secret');
  });

  it("answers 404 for another insurer's client, and changes nothing", async () => {
    clients.findOneWithAccount.mockResolvedValue(null);
    for (const action of [
      () => service.get(employee, clientId),
      () => service.update(employee, clientId, { requiredTrips: 5 }),
      () => service.resendInvitation(employee, clientId),
      () => service.withdraw(employee, clientId),
    ]) {
      await expect(action()).rejects.toMatchObject({ status: 404 });
    }
    expect(clients.findOneWithAccount).toHaveBeenCalledWith({ _id: clientId, organization });
    expect(clients.updateOne).not.toHaveBeenCalled();
    expect(auth.deactivateUser).not.toHaveBeenCalled();
  });

  it("shows each client's progress, with the status up to date", async () => {
    const { data } = await service.list(employee, { page: 1, limit: 20 });
    expect(progress.moveFinishedToReview).toHaveBeenCalledWith({ organization });
    expect(data.clients[0]).toMatchObject({ requiredTrips: 10, tripCounts: { valid: 4, tooShort: 1 } });
  });

  it('counts the clients of every status, with zeros, and the policies still active', async () => {
    clients.countByStatus.mockResolvedValue(new Map([[ClientStatus.INSURED, 3], [ClientStatus.UNDER_REVIEW, 1]]));
    clients.count.mockResolvedValue(2);
    const counts = await service.count(employee);
    expect(progress.moveFinishedToReview).toHaveBeenCalledWith({ organization });
    expect(counts).toMatchObject({ total: 4, activePolicies: 2, byStatus: { insured: 3, under_review: 1, declined: 0 } });
  });

  it('only changes the terms while the client is invited', async () => {
    await service.update(employee, clientId, { requiredTrips: 5 });
    expect(clients.updateOne).toHaveBeenCalledWith(
      { _id: clientId, status: { $in: [ClientStatus.INVITED] } },
      { $set: { requiredTrips: 5 } },
    );
    clients.updateOne.mockResolvedValue(null);
    await expect(service.update(employee, clientId, { requiredTrips: 5 })).rejects.toMatchObject({ status: 409 });
  });

  it("offers the insurer's price, also a corrected one, and declines only before an offer", async () => {
    await service.offer(employee, clientId, { yearlyPriceEgp: 12500 });
    expect(clients.updateOne).toHaveBeenCalledWith(
      { _id: clientId, status: { $in: [ClientStatus.UNDER_REVIEW, ClientStatus.OFFERED] } },
      { $set: { status: ClientStatus.OFFERED, yearlyPriceEgp: 12500, decidedBy: employee._id } },
    );
    await service.decline(employee, clientId, { reason: 'Too much speeding' });
    expect(clients.updateOne).toHaveBeenLastCalledWith(
      { _id: clientId, status: { $in: [ClientStatus.UNDER_REVIEW] } },
      { $set: { status: ClientStatus.DECLINED, declineReason: 'Too much speeding', decidedBy: employee._id } },
    );
    clients.updateOne.mockResolvedValue(null);
    await expect(service.offer(employee, clientId, { yearlyPriceEgp: 1 })).rejects.toMatchObject({ status: 409 });
  });

  it('closes the account of a withdrawn client who never accepted, and keeps it for one who did', async () => {
    await service.withdraw(employee, clientId);
    expect(auth.deactivateUser).toHaveBeenCalledWith(driverId.toString(), employee._id.toString());

    auth.deactivateUser.mockClear();
    clients.updateOne.mockResolvedValue({ driver: driverId, acceptedAt: new Date() });
    await service.withdraw(employee, clientId);
    expect(auth.deactivateUser).not.toHaveBeenCalled();
  });

  it('does not send a new link to a withdrawn client', async () => {
    clients.findOneWithAccount.mockResolvedValue({ ...row, status: ClientStatus.WITHDRAWN });
    await expect(service.resendInvitation(employee, clientId)).rejects.toMatchObject({ status: 409 });
    expect(organizations.resendDriverInvitation).not.toHaveBeenCalled();
  });

  it('refuses an empty change, and changing the name or email', () => {
    expect(updateClientSchema.safeParse({}).success).toBe(false);
    expect(updateClientSchema.safeParse({ email: 'new@example.com' }).success).toBe(false);
    expect(updateClientSchema.safeParse({ minTripKm: 3 }).data).toEqual({ minTripKm: 3 });
  });
});

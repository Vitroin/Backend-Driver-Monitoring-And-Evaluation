import { Permission, UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { OverviewService } from '../overview/overview.service';

describe('OverviewService', () => {
  const employee = (permissions: Permission[], role = UserRole.INSURANCE_ANALYST) => ({
    _id: new Types.ObjectId(),
    role,
    organization: new Types.ObjectId(),
    permissions,
  });
  const clients = { count: vi.fn() };
  const claims = { count: vi.fn() };
  const service = new OverviewService(clients as never, claims as never);

  beforeEach(() => {
    vi.resetAllMocks();
    clients.count.mockResolvedValue({ total: 4 });
    claims.count.mockResolvedValue({ total: 2 });
  });

  it('gives the owner everything', async () => {
    const { data } = await service.get(employee([], UserRole.INSURANCE_MANAGER));
    expect(data).toEqual({ clients: { total: 4 }, claims: { total: 2 } });
  });

  it('gives an employee only the parts they may work on, and never reads the rest', async () => {
    expect((await service.get(employee([Permission.DRIVERS_VIEW]))).data).toEqual({ clients: { total: 4 }, claims: null });
    expect(claims.count).not.toHaveBeenCalled();
    expect((await service.get(employee([Permission.CLAIMS_MANAGE]))).data).toEqual({ clients: null, claims: { total: 2 } });
    expect(clients.count).toHaveBeenCalledTimes(1);
  });
});

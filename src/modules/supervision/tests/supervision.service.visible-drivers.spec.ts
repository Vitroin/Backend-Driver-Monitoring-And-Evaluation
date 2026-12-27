import { UserRole, UserStatus } from '@common/enums';
import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupervisionService } from '../supervision.service';

describe('SupervisionService.listVisibleDrivers', () => {
  const usersService = { findDrivers: vi.fn() };
  const accessService = { resolveScope: vi.fn() };
  const service = new SupervisionService({} as never, usersService as never, {} as never, accessService as never, {} as never);

  const org = new Types.ObjectId();
  const viewer = { _id: new Types.ObjectId(), role: UserRole.DRIVER_INSTRUCTOR, organization: org };
  const driverDoc = (name: string) => ({
    _id: new Types.ObjectId(), fullName: name, email: `${name}@x.dev`, status: UserStatus.ACTIVE,
    get: (key: string) => (key === 'createdAt' ? new Date('2026-01-01') : undefined),
  });

  beforeEach(() => vi.clearAllMocks());

  it('lists the whole organization for an organization scope', async () => {
    accessService.resolveScope.mockResolvedValue({ kind: 'organization', organization: org });
    usersService.findDrivers.mockResolvedValue([driverDoc('ana')]);
    const res = await service.listVisibleDrivers(viewer);
    expect(usersService.findDrivers).toHaveBeenCalledWith(org, undefined);
    expect(res.data[0]).toMatchObject({ name: 'ana', email: 'ana@x.dev', status: UserStatus.ACTIVE });
  });

  it('lists only the assigned drivers for a drivers scope', async () => {
    const assigned = [new Types.ObjectId()];
    accessService.resolveScope.mockResolvedValue({ kind: 'drivers', organization: org, drivers: assigned });
    usersService.findDrivers.mockResolvedValue([]);
    await service.listVisibleDrivers(viewer);
    expect(usersService.findDrivers).toHaveBeenCalledWith(org, assigned);
  });

  it('returns an empty list without querying for no scope', async () => {
    accessService.resolveScope.mockResolvedValue({ kind: 'none' });
    expect(await service.listVisibleDrivers(viewer)).toEqual({ message: 'Drivers', data: [] });
    expect(usersService.findDrivers).not.toHaveBeenCalled();
  });
});

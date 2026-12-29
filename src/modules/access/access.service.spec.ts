import { Permission, UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessService } from './access.service';

describe('AccessService', () => {
  const supervisionRepository = { findDriverIds: vi.fn() };
  const usersService = { findDriverInOrganization: vi.fn(), findById: vi.fn() };
  const service = new AccessService(supervisionRepository as never, usersService as never);

  const org = new Types.ObjectId();
  const driver = new Types.ObjectId();
  const other = new Types.ObjectId();
  const staff = (role: UserRole, permissions: Permission[] = []) => ({ _id: new Types.ObjectId(), role, organization: org, permissions });

  beforeEach(() => vi.clearAllMocks());

  describe('resolveScope', () => {
    it('gives a super admin and a user without organization no scope', async () => {
      expect(await service.resolveScope({ _id: driver, role: UserRole.SUPER_ADMIN, organization: org })).toEqual({ kind: 'none' });
      expect(await service.resolveScope({ _id: driver, role: UserRole.DRIVER, organization: null })).toEqual({ kind: 'none' });
    });

    it('limits a driver to themselves', async () => {
      expect(await service.resolveScope({ _id: driver, role: UserRole.DRIVER, organization: org })).toEqual({
        kind: 'drivers', drivers: [driver], organization: org,
      });
    });

    it('gives owners and staff with DRIVERS_VIEW the whole organization', async () => {
      expect(await service.resolveScope(staff(UserRole.SCHOOL_ADMINISTRATOR))).toEqual({ kind: 'organization', organization: org });
      expect(await service.resolveScope(staff(UserRole.DRIVER_INSTRUCTOR, [Permission.DRIVERS_VIEW]))).toEqual({ kind: 'organization', organization: org });
      expect(supervisionRepository.findDriverIds).not.toHaveBeenCalled();
    });

    it('limits other staff to the drivers assigned to them', async () => {
      supervisionRepository.findDriverIds.mockResolvedValue([driver]);
      const viewer = staff(UserRole.DRIVER_INSTRUCTOR, [Permission.TRIPS_VIEW]);
      expect(await service.resolveScope(viewer)).toEqual({ kind: 'drivers', drivers: [driver], organization: org });
      expect(supervisionRepository.findDriverIds).toHaveBeenCalledWith(viewer._id, org);
    });
  });

  describe('canSeeDriver', () => {
    it('is false with no scope', async () => {
      expect(await service.canSeeDriver({ _id: driver, role: UserRole.SUPER_ADMIN, organization: org }, driver)).toBe(false);
    });

    it('checks the assigned list without a database lookup', async () => {
      supervisionRepository.findDriverIds.mockResolvedValue([driver]);
      const viewer = staff(UserRole.DRIVER_INSTRUCTOR, [Permission.TRIPS_VIEW]);
      expect(await service.canSeeDriver(viewer, new Types.ObjectId(driver.toString()))).toBe(true);
      expect(await service.canSeeDriver(viewer, other)).toBe(false);
      expect(usersService.findDriverInOrganization).not.toHaveBeenCalled();
    });

    it('lets a driver see only themselves', async () => {
      const self = { _id: driver, role: UserRole.DRIVER, organization: org };
      expect(await service.canSeeDriver(self, driver)).toBe(true);
      expect(await service.canSeeDriver(self, other)).toBe(false);
    });

    it('for a whole-organization scope, requires a driver of that organization', async () => {
      const owner = staff(UserRole.SCHOOL_ADMINISTRATOR);
      usersService.findDriverInOrganization.mockResolvedValueOnce({ _id: driver }).mockResolvedValueOnce(null);
      expect(await service.canSeeDriver(owner, driver)).toBe(true);
      expect(await service.canSeeDriver(owner, other)).toBe(false);
      expect(usersService.findDriverInOrganization).toHaveBeenNthCalledWith(1, driver.toString(), org.toString());
    });
  });

  describe('resolveManagerScope', () => {
    const fleetOwner = staff(UserRole.FLEET_MANAGER);
    const manager = { _id: new Types.ObjectId(), role: UserRole.FLEET_ANALYST, organization: org };

    it("narrows an owner to one manager's drivers, or to their own", async () => {
      usersService.findById.mockResolvedValue(manager);
      supervisionRepository.findDriverIds.mockResolvedValue([driver]);
      const narrowed = { kind: 'drivers', organization: org, drivers: [driver] };
      expect(await service.resolveManagerScope(fleetOwner, manager._id.toString())).toEqual(narrowed);
      expect(await service.resolveManagerScope(fleetOwner, fleetOwner._id.toString())).toEqual(narrowed);
      expect(await service.resolveManagerScope(fleetOwner)).toEqual({ kind: 'organization', organization: org });
    });

    it("refuses another manager's drivers without DRIVERS_VIEW, and managers of another company", async () => {
      supervisionRepository.findDriverIds.mockResolvedValue([]);
      usersService.findById.mockResolvedValue(manager);
      const limited = staff(UserRole.FLEET_ANALYST, [Permission.TRIPS_VIEW]);
      await expect(service.resolveManagerScope(limited, manager._id.toString())).rejects.toMatchObject({ status: 403 });
      usersService.findById.mockResolvedValue({ ...manager, organization: new Types.ObjectId() });
      await expect(service.resolveManagerScope(fleetOwner, manager._id.toString())).rejects.toMatchObject({ status: 403 });
    });
  });
});

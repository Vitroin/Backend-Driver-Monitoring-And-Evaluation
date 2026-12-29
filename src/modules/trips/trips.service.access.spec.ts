import { Permission, UserRole } from '@common/enums';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TripsService } from './trips.service';

describe('TripsService: driver dashboards and scoped lists', () => {
  const tripsRepository = { findIds: vi.fn() };
  const incidentsService = { getScopedIncidents: vi.fn() };
  const accessService = { resolveScope: vi.fn(), resolveManagerScope: vi.fn(), canSeeDriver: vi.fn() };
  const service = new TripsService(tripsRepository as never, incidentsService as never, accessService as never, {} as never);

  const org = new Types.ObjectId();
  const driverId = new Types.ObjectId();
  const driver = { _id: driverId, role: UserRole.DRIVER, organization: org };
  const owner = { _id: new Types.ObjectId(), role: UserRole.SCHOOL_ADMINISTRATOR, organization: org };
  const instructor = (permissions: Permission[]) => ({ _id: new Types.ObjectId(), role: UserRole.DRIVER_INSTRUCTOR, organization: org, permissions });
  const someone = new Types.ObjectId().toString();
  const incidentsQuery = { page: 1, limit: 5 };

  beforeEach(() => {
    vi.clearAllMocks();
    incidentsService.getScopedIncidents.mockResolvedValue({ message: 'Incidents', data: { incidents: [], total: 12, byType: [] } });
  });

  describe('resolveDashboardDriver', () => {
    it('"me" is the logged-in driver', async () => {
      expect(await service.resolveDashboardDriver(driver, 'me')).toBe(driverId.toString());
      expect(accessService.canSeeDriver).not.toHaveBeenCalled();
    });

    it('"me" is a 404 for staff', async () => {
      await expect(service.resolveDashboardDriver(owner, 'me')).rejects.toThrow(NotFoundException);
    });

    it('returns a driver inside the scope', async () => {
      accessService.canSeeDriver.mockResolvedValue(true);
      expect(await service.resolveDashboardDriver(owner, someone)).toBe(someone);
      expect(accessService.canSeeDriver).toHaveBeenCalledWith(owner, new Types.ObjectId(someone));
    });

    it('is a 404 for a driver outside the scope', async () => {
      accessService.canSeeDriver.mockResolvedValue(false);
      await expect(service.resolveDashboardDriver(owner, someone)).rejects.toThrow(NotFoundException);
    });

    it('is a 404 for staff without TRIPS_VIEW, before any scope lookup', async () => {
      await expect(service.resolveDashboardDriver(instructor([Permission.DRIVERS_VIEW]), someone)).rejects.toThrow(NotFoundException);
      expect(accessService.canSeeDriver).not.toHaveBeenCalled();
    });

    it('accepts TRIPS_VIEW implied by EVALUATIONS_MANAGE as stored', async () => {
      accessService.canSeeDriver.mockResolvedValue(true);
      expect(await service.resolveDashboardDriver(instructor([Permission.TRIPS_VIEW, Permission.EVALUATIONS_MANAGE]), someone)).toBe(someone);
    });
  });

  describe('listMatch / listIncidents', () => {
    it('is a 404 when driverId is outside the scope', async () => {
      accessService.resolveManagerScope.mockResolvedValue({ kind: 'organization', organization: org });
      accessService.canSeeDriver.mockResolvedValue(false);
      await expect(service.listMatch(owner, someone)).rejects.toThrow(NotFoundException);
    });

    it('is a 403 for staff without TRIPS_VIEW', async () => {
      await expect(service.listMatch(instructor([]))).rejects.toThrow(ForbiddenException);
      await expect(service.listIncidents(instructor([]), incidentsQuery)).rejects.toThrow(ForbiddenException);
    });

    it('passes the scope filter to the incidents query', async () => {
      const scope = { kind: 'drivers', organization: org, drivers: [driverId] };
      accessService.resolveManagerScope.mockResolvedValue(scope);
      const { data } = await service.listIncidents(driver, incidentsQuery);
      expect(incidentsService.getScopedIncidents).toHaveBeenCalledWith(
        { organization: org, driver: { $in: [driverId] } },
        incidentsQuery,
      );
      expect(data.pagination).toEqual({ page: 1, limit: 5, total: 12, totalPages: 3 });
    });

    it('finds a vehicle’s incidents through its trips, inside the scope', async () => {
      accessService.resolveManagerScope.mockResolvedValue({ kind: 'organization', organization: org });
      const [vehicleId, tripId] = [new Types.ObjectId().toString(), new Types.ObjectId()];
      tripsRepository.findIds.mockResolvedValue([tripId]);

      await service.listIncidents(owner, { ...incidentsQuery, vehicleId, tripId: tripId.toString() });

      expect(tripsRepository.findIds).toHaveBeenCalledWith({ organization: org, vehicleId, _id: tripId.toString() });
      expect(incidentsService.getScopedIncidents).toHaveBeenCalledWith(
        { organization: org, trip: { $in: [tripId] } },
        incidentsQuery,
      );
    });
  });
});

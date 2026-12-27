import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportsService } from '../reports.service';

describe('ReportsService.getVisibleDriverReport', () => {
  const tripsService = { resolveDashboardDriver: vi.fn() };
  const usersService = { findById: vi.fn() };
  const service = new ReportsService({} as never, tripsService as never, {} as never, usersService as never);
  const build = vi.spyOn(service, 'buildReportData').mockResolvedValue('report' as never);

  const viewer = { id: 'viewer-id' } as never;

  beforeEach(() => vi.clearAllMocks());

  it('loads the viewer for "me"', async () => {
    tripsService.resolveDashboardDriver.mockResolvedValue('viewer-id');
    usersService.findById.mockResolvedValue(viewer);
    await service.getVisibleDriverReport(viewer, 'me');
    expect(usersService.findById).toHaveBeenCalledWith('viewer-id');
    expect(build).toHaveBeenCalledWith(viewer);
  });

  it('loads the driver for a staff request', async () => {
    const driver = { id: 'driver-id' };
    tripsService.resolveDashboardDriver.mockResolvedValue('driver-id');
    usersService.findById.mockResolvedValue(driver);
    await service.getVisibleDriverReport(viewer, 'driver-id');
    expect(usersService.findById).toHaveBeenCalledWith('driver-id');
    expect(build).toHaveBeenCalledWith(driver);
  });

  it('passes on the 404 when the driver is not visible', async () => {
    tripsService.resolveDashboardDriver.mockRejectedValue(new NotFoundException());
    await expect(service.getVisibleDriverReport(viewer, 'x')).rejects.toThrow(NotFoundException);
    expect(build).not.toHaveBeenCalled();
  });
});

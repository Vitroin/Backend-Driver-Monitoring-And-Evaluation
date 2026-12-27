import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportsService } from '../reports.service';

describe('ReportsService.generateReportDataFor', () => {
  const tripsService = { resolveDashboardDriver: vi.fn() };
  const usersService = { findById: vi.fn() };
  const service = new ReportsService({} as never, tripsService as never, {} as never, usersService as never);
  const build = vi.spyOn(service, 'generateReportData').mockResolvedValue('report' as never);

  const viewer = { id: 'viewer-id' } as never;

  beforeEach(() => vi.clearAllMocks());

  it('uses the viewer document for "me" without another lookup', async () => {
    tripsService.resolveDashboardDriver.mockResolvedValue('viewer-id');
    await service.generateReportDataFor(viewer, 'me');
    expect(usersService.findById).not.toHaveBeenCalled();
    expect(build).toHaveBeenCalledWith(viewer);
  });

  it('loads the driver for a staff request', async () => {
    const driver = { id: 'driver-id' };
    tripsService.resolveDashboardDriver.mockResolvedValue('driver-id');
    usersService.findById.mockResolvedValue(driver);
    await service.generateReportDataFor(viewer, 'driver-id');
    expect(usersService.findById).toHaveBeenCalledWith('driver-id');
    expect(build).toHaveBeenCalledWith(driver);
  });

  it('passes on the 404 when the driver is not visible', async () => {
    tripsService.resolveDashboardDriver.mockRejectedValue(new NotFoundException());
    await expect(service.generateReportDataFor(viewer, 'x')).rejects.toThrow(NotFoundException);
    expect(build).not.toHaveBeenCalled();
  });
});

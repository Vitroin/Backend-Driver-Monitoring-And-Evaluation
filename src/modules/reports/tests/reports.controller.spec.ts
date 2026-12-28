import { AllowedRoles } from '@common/decorators';
import { UserRole } from '@common/enums';
import { TRIP_VIEWERS } from '@modules/access';
import { NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { buildUser } from '../../../../test/factories/user.factory';
import { reportLanguageQuerySchema } from '../dtos';
import { ReportsController } from '../reports.controller';

describe('ReportsController', () => {
  const viewer = buildUser();
  const service = { buildReportData: vi.fn(), getVisibleDriverReport: vi.fn(), renderPdf: vi.fn() };
  const controller = new ReportsController(service as never);
  const reflector = new Reflector();

  beforeEach(() => {
    vi.resetAllMocks();
    service.renderPdf.mockResolvedValue(Buffer.from('%PDF-'));
  });

  it('sends the driver their own report, shown in the browser', async () => {
    service.buildReportData.mockResolvedValue('my data');
    const file = await controller.myReport(viewer, { language: 'ar' });
    expect(service.buildReportData).toHaveBeenCalledWith(viewer);
    expect(service.renderPdf).toHaveBeenCalledWith('my data', 'ar');
    expect(file.getHeaders()).toMatchObject({
      type: 'application/pdf',
      disposition: 'inline; filename="driver-report-ar.pdf"',
    });
    expect(reflector.get(AllowedRoles, controller.myReport)).toEqual([UserRole.DRIVER]);
  });

  it('checks that the viewer may see the driver before rendering anything', async () => {
    service.getVisibleDriverReport.mockRejectedValue(new NotFoundException());
    await expect(controller.driverReport(viewer, { driverId: 'someone' }, { language: 'en' })).rejects.toThrow(
      NotFoundException,
    );
    expect(service.getVisibleDriverReport).toHaveBeenCalledWith(viewer, 'someone');
    expect(service.renderPdf).not.toHaveBeenCalled();
    expect(reflector.get(AllowedRoles, controller.driverReport)).toEqual(TRIP_VIEWERS);
  });

  it('is in English unless asked otherwise, and knows only two languages', () => {
    expect(reportLanguageQuerySchema.parse({})).toEqual({ language: 'en' });
    expect(reportLanguageQuerySchema.safeParse({ language: 'fr' }).success).toBe(false);
  });
});

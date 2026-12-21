import { Controller, Get, Header, Param, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiProduces, ApiResponse } from '@nestjs/swagger';
import { AllowedRoles, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { TRIP_VIEWERS } from '@modules/trips/helpers';
import { driverParamSchema, type DriverParam } from '@modules/trips/dtos/trips-query.dto';
import { ReportsService } from './reports.service';
import { reportLanguageQuerySchema, type ReportQueryDto } from './report-query.dto';

@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @AllowedRoles([UserRole.DRIVER])
  @ApiOperation({
    summary: "The logged in driver's performance report as a PDF",
    description: 'Totals over all their completed trips, with the 5 latest in the trip history. English or Arabic.',
  })
  @ApiProduces('application/pdf')
  @ApiResponse({ status: 200, description: 'The PDF, shown inline' })
  @ApiResponse({ status: 400, description: 'Language must be en or ar' })
  @ApiResponse({ status: 401, description: 'Not logged in' })
  @Header('Content-Description', 'File Transfer')
  @Get('/downloadReport')
  async myReport(
    @CurrentUser() driver: UserDocument,
    @Query({ schema: reportLanguageQuerySchema }) { language }: ReportQueryDto,
  ): Promise<StreamableFile> {
    const report = await this.reportsService.generateReportData(driver);
    const pdf = await this.reportsService.generate(report, language);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="driver-report-${language}.pdf"`,
    });
  }

  @AllowedRoles(TRIP_VIEWERS)
  @ApiOperation({
    summary: "A driver's performance report as a PDF",
    description: '"me" for the logged-in driver; staff need TRIPS_VIEW and the driver inside their scope.',
  })
  @ApiParam({ name: 'driverId', type: String, description: '"me" (drivers only) or a driver id', example: 'me' })
  @ApiProduces('application/pdf')
  @ApiResponse({ status: 200, description: 'The PDF, shown inline' })
  @ApiResponse({ status: 404, description: 'No such driver, or not visible to the logged-in user' })
  @Header('Content-Description', 'File Transfer')
  @Get('drivers/:driverId')
  async driverReport(
    @CurrentUser() viewer: UserDocument,
    @Param({ schema: driverParamSchema }) { driverId }: DriverParam,
    @Query({ schema: reportLanguageQuerySchema }) { language }: ReportQueryDto,
  ): Promise<StreamableFile> {
    const report = await this.reportsService.generateReportDataFor(viewer, driverId);
    const pdf = await this.reportsService.generate(report, language);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="driver-report-${language}.pdf"`,
    });
  }
}

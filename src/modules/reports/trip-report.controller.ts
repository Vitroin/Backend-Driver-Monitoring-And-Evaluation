import { AllowedRoles, CurrentUser } from '@common';
import { Language } from '@common/enums';
import { TRIP_VIEWERS } from '@modules/access';
import { TripDetailsService } from '@modules/trips/web/trip-details.service';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get, Param, Query, StreamableFile } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { type TripReportQueryDto, tripReportQuerySchema } from './dtos/report-query.dto';
import { ReportsService } from './reports.service';

@ApiBearerAuth()
@Controller('trips')
export class TripReportController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly tripDetailsService: TripDetailsService,
  ) {}

  @ApiOperation({ summary: "One trip's report as a PDF, in `language` (en or ar), or the language of your account" })
  @ApiProduces('application/pdf')
  @ApiResponse({ status: 409, description: 'The trip is not completed' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get(':tripId/report.pdf')
  async download(
    @CurrentUser() viewer: UserDocument,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
    @Query({ schema: tripReportQuerySchema }) query: TripReportQueryDto,
  ) {
    const language = query.language ?? (viewer.language === Language.ARABIC ? 'ar' : 'en');
    const report = await this.tripDetailsService.report(viewer, tripId);
    const pdf = await this.reportsService.renderTripPdf(report, language);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: 'inline; filename="trip-report.pdf"' });
  }
}

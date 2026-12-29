import { AllowedRoles, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import { disputeSchema, type DisputeDto } from '@modules/trips/web/trips-web.dto';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AnalyticsService } from './analytics/analytics.service';
import {
  closeExceptionSchema,
  exceptionsQuerySchema,
  reportDefectSchema,
  type CloseExceptionDto,
  type ExceptionsQueryDto,
  type ReportDefectDto,
} from './exceptions/exception.dto';
import { ExceptionsService } from './exceptions/exceptions.service';

const FLEET_STAFF = [UserRole.FLEET_MANAGER, UserRole.FLEET_ANALYST];
const managerQuerySchema = z.strictObject({
  managerId: objectIdSchema.optional().meta({ description: "Only this manager's or the owner's own drivers" }),
});
type ManagerQueryDto = z.infer<typeof managerQuerySchema>;

@ApiBearerAuth()
@ApiResponse({ status: 404, description: 'Not a fleet company' })
@UseGuards(PermissionsGuard)
@AllowedRoles(FLEET_STAFF)
@RequiredPermissions([Permission.TRIPS_VIEW])
@Controller('fleet')
export class FleetController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly exceptionsService: ExceptionsService,
  ) {}

  @ApiOperation({ summary: 'The fleet at a glance: score, trend, distance and the drivers most at risk' })
  @Get('overview')
  overview(@CurrentUser() viewer: UserDocument, @Query({ schema: managerQuerySchema }) { managerId }: ManagerQueryDto) {
    return this.analyticsService.overview(viewer, managerId);
  }

  @ApiOperation({ summary: 'Drivers compared by incidents per 100 km, safest first' })
  @Get('drivers')
  drivers(@CurrentUser() viewer: UserDocument, @Query({ schema: managerQuerySchema }) { managerId }: ManagerQueryDto) {
    return this.analyticsService.drivers(viewer, managerId);
  }

  @ApiOperation({ summary: 'Tiredness, vehicles with a pattern, loads, and how much each vehicle is used' })
  @Get('insights')
  insights(@CurrentUser() viewer: UserDocument, @Query({ schema: managerQuerySchema }) { managerId }: ManagerQueryDto) {
    return this.analyticsService.insights(viewer, managerId);
  }

  @ApiOperation({ summary: 'One vehicle with its figures, drivers and latest trips' })
  @Get('vehicles/:vehicleId')
  vehicle(@CurrentUser() viewer: UserDocument, @Param('vehicleId', ParseObjectIdPipe) vehicleId: Types.ObjectId) {
    return this.analyticsService.vehicle(viewer, vehicleId);
  }

  @ApiOperation({ summary: 'What needs a manager: open or closed, yours or everything you can see' })
  @Get('exceptions')
  exceptions(@CurrentUser() viewer: UserDocument, @Query({ schema: exceptionsQuerySchema }) query: ExceptionsQueryDto) {
    return this.exceptionsService.list(viewer, query);
  }

  @ApiOperation({ summary: 'Close an exception with an outcome' })
  @RequiredPermissions([Permission.INCIDENTS_MANAGE])
  @Patch('exceptions/:id')
  close(
    @CurrentUser() viewer: UserDocument,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body({ schema: closeExceptionSchema }) dto: CloseExceptionDto,
  ) {
    return this.exceptionsService.close(viewer, id, dto);
  }
}

/** What fleet drivers send to their managers. */
@ApiBearerAuth()
@Controller()
export class FleetReportsController {
  constructor(private readonly exceptionsService: ExceptionsService) {}

  @ApiOperation({ summary: 'Report a problem with a vehicle of your fleet' })
  @AllowedRoles([UserRole.DRIVER, ...FLEET_STAFF])
  @HttpCode(200)
  @Post('vehicles/:vehicleId/defects')
  reportDefect(
    @CurrentUser() reporter: UserDocument,
    @Param('vehicleId', ParseObjectIdPipe) vehicleId: Types.ObjectId,
    @Body({ schema: reportDefectSchema }) dto: ReportDefectDto,
  ) {
    return this.exceptionsService.reportDefect(reporter, vehicleId, dto);
  }

  @ApiOperation({ summary: 'Object to one of your own events, once; a manager answers' })
  @AllowedRoles([UserRole.DRIVER])
  @HttpCode(200)
  @Post('events/:id/dispute')
  dispute(
    @CurrentUser() driver: UserDocument,
    @Param('id', ParseObjectIdPipe) eventId: Types.ObjectId,
    @Body({ schema: disputeSchema }) { comment }: DisputeDto,
  ) {
    return this.exceptionsService.dispute(driver, eventId, comment);
  }
}

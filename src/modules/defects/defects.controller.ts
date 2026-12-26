import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { defectSchema, defectsPageSchema } from './defect.response';
import { DefectsService } from './defects.service';
import {
  closeDefectSchema,
  defectsQuerySchema,
  reportDefectSchema,
  type CloseDefectDto,
  type DefectsQueryDto,
  type ReportDefectDto,
} from './dtos';

// Problems with a fleet company's vehicles: drivers report them, vehicle managers close them.
// Trainees share the DRIVER role, so DefectsService also checks the organization type.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@UseGuards(PermissionsGuard)
@ApiResponse({ status: 403, description: 'Not a fleet company, or VEHICLES_MANAGE is missing when closing a report' })
@AllowedRoles([UserRole.DRIVER, UserRole.FLEET_ANALYST, UserRole.FLEET_MANAGER])
@Controller()
export class DefectsController {
  constructor(private readonly defectsService: DefectsService) {}

  @ApiOperation({ summary: "Report a problem with the trip's vehicle" })
  @ApiParam({ name: 'tripId', type: String, example: '9f3175354c863c635b87ad30' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(defectSchema) })
  @ApiResponse({ status: 404, description: 'Trip not found, or not visible to the logged-in user' })
  @ApiResponse({ status: 422, description: 'The trip has no registered vehicle' })
  @Post('trips/:tripId/defects')
  report(
    @CurrentUser() viewer: UserDocument,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
    @Body({ schema: reportDefectSchema }) dto: ReportDefectDto,
  ) {
    return this.defectsService.report(viewer, tripId, dto);
  }

  @ApiOperation({
    summary: 'Defect reports, newest first',
    description: 'Drivers get their own; staff with VEHICLES_MANAGE every one; other staff those of the drivers they can see.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(defectsPageSchema) })
  @Get('defects')
  list(@CurrentUser() viewer: UserDocument, @Query({ schema: defectsQuerySchema }) query: DefectsQueryDto) {
    return this.defectsService.list(viewer, query);
  }

  @ApiOperation({ summary: 'Close a defect report with an outcome and a reply to the driver' })
  @ApiParam({ name: 'defectId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(defectSchema) })
  @ApiResponse({ status: 404, description: 'No such defect in your organization' })
  @ApiResponse({ status: 409, description: 'Already closed' })
  @RequiredPermissions([Permission.VEHICLES_MANAGE])
  @Patch('defects/:defectId')
  close(
    @CurrentUser() viewer: UserDocument,
    @Param('defectId', ParseObjectIdPipe) defectId: Types.ObjectId,
    @Body({ schema: closeDefectSchema }) dto: CloseDefectDto,
  ) {
    return this.defectsService.close(viewer, defectId, dto);
  }
}

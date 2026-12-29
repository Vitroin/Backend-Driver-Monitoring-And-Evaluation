import { AllowedRoles, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { InsuranceOverviewService } from './overview.service';

@ApiBearerAuth()
@ApiResponse({ status: 404, description: "Not one of your company's records" })
@ApiResponse({ status: 409, description: 'Not possible in the current stage' })
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@Controller('insurance')
export class InsuranceOverviewController {
  constructor(private readonly overviewService: InsuranceOverviewService) {}

  @ApiOperation({ summary: "The insurer's figures; what you may not see is null" })
  @Get('overview')
  overview(@CurrentUser() employee: UserDocument) {
    return this.overviewService.overview(employee);
  }

  @ApiOperation({ summary: 'How a client drives and their claims, side by side' })
  @RequiredPermissions([Permission.DRIVERS_VIEW])
  @Get('drivers/:driverId')
  driver(@CurrentUser() employee: UserDocument, @Param('driverId', ParseObjectIdPipe) driverId: Types.ObjectId) {
    return this.overviewService.driver(employee, driverId);
  }

  @ApiOperation({ summary: 'Drivers of other companies who share their scores with you' })
  @RequiredPermissions([Permission.DRIVERS_VIEW])
  @Get('shared-profiles')
  sharedProfiles(@CurrentUser() employee: UserDocument) {
    return this.overviewService.sharedProfiles(employee);
  }

  @ApiOperation({ summary: 'One driver who shares their scores' })
  @RequiredPermissions([Permission.DRIVERS_VIEW])
  @Get('shared-profiles/:driverId')
  sharedProfile(@CurrentUser() employee: UserDocument, @Param('driverId', ParseObjectIdPipe) driverId: Types.ObjectId) {
    return this.overviewService.sharedProfile(employee, driverId);
  }
}

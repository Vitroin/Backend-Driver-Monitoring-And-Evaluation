import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SupervisionService } from './supervision.service';

// Staff of organizations with a driver registry. Insurance roles are left out: insurers have no registry
// and never see trips. Drivers are left out: they only have themselves ("me").
const DRIVER_LIST_VIEWERS = [
  UserRole.DRIVER_INSTRUCTOR,
  UserRole.SCHOOL_ADMINISTRATOR,
  UserRole.FLEET_ANALYST,
  UserRole.FLEET_MANAGER,
];

// The drivers whose dashboards (/drivers/:driverId/...) the logged-in staff member can open.
@ApiBearerAuth()
@AllowedRoles(DRIVER_LIST_VIEWERS)
@Controller('drivers')
export class DriversController {
  constructor(private readonly supervisionService: SupervisionService) {}

  @ApiOperation({
    summary: 'The drivers the logged-in staff member can see, by name',
    description: 'With DRIVERS_VIEW: every driver in the organization. Otherwise: only the drivers assigned to them.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @Get()
  list(@CurrentUser() viewer: UserDocument) {
    return this.supervisionService.listVisibleDrivers(viewer);
  }
}

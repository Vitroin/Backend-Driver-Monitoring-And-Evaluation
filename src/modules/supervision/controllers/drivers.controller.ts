import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { DRIVER_LIST_VIEWERS } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SupervisionService } from '../supervision.service';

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

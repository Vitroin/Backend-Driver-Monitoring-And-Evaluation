import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { overviewSchema } from './overview.response';
import { OverviewService } from './overview.service';

// No permission needed to open it: OverviewService leaves out what the employee may not see
@ApiBearerAuth()
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@Controller('insurance/overview')
export class OverviewController {
  constructor(private readonly overviewService: OverviewService) {}

  @ApiOperation({ summary: 'How many clients and claims we have, by status' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(overviewSchema) })
  @ApiResponse({ status: 401, description: 'Not logged in' })
  @Get()
  get(@CurrentUser() employee: UserDocument) {
    return this.overviewService.get(employee);
  }
}

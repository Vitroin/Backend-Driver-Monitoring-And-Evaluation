import { BaseResponseSchema, CurrentUser } from '@common';
import { RequiredPermissions } from '@common/decorators/require-permissions.decorator';
import { Permission } from '@common/enums';
import { PermissionsGuard } from '@modules/auth/guards/permissions.guard';
import { Controller, Get, NotFoundException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { SupervisionService } from './supervision.service';

// The instructor picker of the trainee registry. Same module and permission as OrganizationDriversController.
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@RequiredPermissions([Permission.DRIVERS_MANAGE])
@Controller('organizations/me/instructors')
export class OrganizationInstructorsController {
  constructor(private readonly supervisionService: SupervisionService) {}

  @ApiOperation({ summary: 'Instructors a trainee can be assigned to: the active instructors of the driving school, by name' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 403, description: 'Needs DRIVERS_MANAGE; only driving schools have instructors' })
  @Get()
  list(@CurrentUser('organization') organizationId: Types.ObjectId | undefined) {
    if (!organizationId) throw new NotFoundException('Organization not found');
    return this.supervisionService.listInstructors(organizationId);
  }
}

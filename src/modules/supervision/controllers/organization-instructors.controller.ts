import { BaseResponseSchema, CurrentUser } from '@common';
import { Permission } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import { requireOrganization } from '@modules/organizations/require-organization';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { SupervisionService } from '../supervision.service';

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
    return this.supervisionService.listInstructors(requireOrganization(organizationId));
  }
}

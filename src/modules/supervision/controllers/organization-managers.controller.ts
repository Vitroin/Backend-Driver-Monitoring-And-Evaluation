import { CurrentUser } from '@common';
import { Permission } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import { requireOrganization } from '@modules/organizations/require-organization';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { SupervisionService } from '../supervision.service';

// The manager picker of the driver registry. Same module and permission as OrganizationDriversController.
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@RequiredPermissions([Permission.DRIVERS_MANAGE])
@Controller('organizations/me/managers')
export class OrganizationManagersController {
  constructor(private readonly supervisionService: SupervisionService) {}

  @ApiOperation({ summary: 'Managers a driver can be assigned to: the active analysts of the fleet, by name' })
  @ApiResponse({ status: 403, description: 'Needs DRIVERS_MANAGE; only fleets have managers' })
  @Get()
  list(@CurrentUser('organization') organizationId: Types.ObjectId | undefined) {
    return this.supervisionService.listManagers(requireOrganization(organizationId));
  }
}

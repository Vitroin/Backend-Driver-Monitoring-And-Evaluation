import { Body, Controller, Delete, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import type { MessageResponseDto } from '@common';
import { OWNER_ROLES } from '@modules/organizations/organizations.enum';
import { SupervisionService } from '../supervision.service';
import {
  type AssignSupervisionDto,
  assignSupervisionSchema,
  type UnassignSupervisionParam,
  unassignSupervisionParamSchema,
  type UnassignSupervisionQuery,
  unassignSupervisionQuerySchema,
} from '../dtos';

// Every organization type's owner role (school administrator, fleet manager, insurance manager)
const OWNERS = Object.values(OWNER_ROLES);

/** The caller's organization. The super admin has none (RolesGuard still lets them through), so 404, not a crash. */
function requireOrganization(organizationId: Types.ObjectId | undefined | null): string {
  if (!organizationId) throw new NotFoundException('Organization not found');
  return organizationId.toString();
}

@Controller('supervisions')
export class SupervisionController {
  constructor(private readonly supervisionService: SupervisionService) {}

  @ApiBearerAuth()
  @ApiOperation({ summary: "Assign a driver to a supervisor in the logged in owner's organization" })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Driver or supervisor not found in this organization' })
  @ApiResponse({ status: 409, description: 'Driver is already assigned to this supervisor' })
  @ApiResponse({ status: 422, description: 'The supervisor is deactivated' })
  @AllowedRoles(OWNERS)
  @Post()
  assign(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Body({ schema: assignSupervisionSchema }) { supervisorId, driverId }: AssignSupervisionDto,
  ): Promise<MessageResponseDto> {
    return this.supervisionService.assign(requireOrganization(organizationId), supervisorId, driverId);
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: "Remove a driver's assignment in the logged in owner's organization",
    description:
      'With supervisorId, only that supervisor\'s assignment is removed; without it, all of the driver\'s assignments (a trainee\'s instructor).',
  })
  @ApiParam({ name: 'driverId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiQuery({ name: 'supervisorId', type: String, required: false })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Driver not found in this organization, or no matching assignment' })
  @AllowedRoles(OWNERS)
  @Delete(':driverId')
  unassign(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Param({ schema: unassignSupervisionParamSchema }) { driverId }: UnassignSupervisionParam,
    @Query({ schema: unassignSupervisionQuerySchema }) { supervisorId }: UnassignSupervisionQuery,
  ): Promise<MessageResponseDto> {
    return this.supervisionService.unassign(requireOrganization(organizationId), driverId, supervisorId);
  }
}

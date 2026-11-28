import { BaseResponseSchema, CurrentUser } from '@common';
import { RequiredPermissions } from '@common/decorators/require-permissions.decorator';
import { Permission } from '@common/enums';
import { PermissionsGuard } from '@modules/auth/guards/permissions.guard';
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { registerDriverSchema, type RegisterDriverDto } from './register-driver.dto';
import { SupervisionService } from './supervision.service';

// The organization's driver registry. It lives in SupervisionModule, not OrganizationsModule,
// because registering can assign an instructor, and SupervisionModule already imports OrganizationsModule
// (the other way round would make the two modules import each other).
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@RequiredPermissions([Permission.DRIVERS_MANAGE])
@Controller('organizations/me/drivers')
export class OrganizationDriversController {
  constructor(private readonly supervisionService: SupervisionService) {}

  @ApiOperation({ summary: 'Register a driver (trainee) in the logged-in user\'s organization and email a setup link' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 403, description: 'Needs DRIVERS_MANAGE; insurance companies have no driver registry' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  @ApiResponse({ status: 422, description: 'Instructor not found, or an instructor given outside a driving school' })
  @Post()
  register(
    @CurrentUser('organization') organizationId: Types.ObjectId,
    @Body({ schema: registerDriverSchema }) dto: RegisterDriverDto,
  ) {
    return this.supervisionService.registerDriver(organizationId, dto);
  }
}

import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { fleetQuerySchema, type FleetQueryDto } from './fleet-query.dto';
import { FleetService } from './fleet.service';
import { fleetDriverSchema, fleetOverviewSchema, fleetVehicleSchema } from './response';

// A fleet company's figures, read-only. Other organization types get a 404.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@ApiResponse({ status: 403, description: 'Needs TRIPS_VIEW' })
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.FLEET_MANAGER, UserRole.FLEET_ANALYST])
@RequiredPermissions([Permission.TRIPS_VIEW])
@Controller('fleet')
export class FleetController {
  constructor(private readonly fleetService: FleetService) {}

  @ApiOperation({ summary: 'Drivers, vehicles, driving totals, score trend and high-risk drivers' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(fleetOverviewSchema) })
  @Get('overview')
  overview(@CurrentUser() viewer: UserDocument, @Query({ schema: fleetQuerySchema }) query: FleetQueryDto) {
    return this.fleetService.overview(viewer, query);
  }

  @ApiOperation({ summary: 'Drivers ranked by incidents per 100 km, fewest first' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(fleetDriverSchema.array()) })
  @Get('drivers')
  drivers(@CurrentUser() viewer: UserDocument, @Query({ schema: fleetQuerySchema }) query: FleetQueryDto) {
    return this.fleetService.drivers(viewer, query);
  }

  @ApiOperation({ summary: 'How much each vehicle was used, its incidents and its last trip' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(fleetVehicleSchema.array()) })
  @Get('vehicles')
  vehicles(@CurrentUser() viewer: UserDocument, @Query({ schema: fleetQuerySchema }) query: FleetQueryDto) {
    return this.fleetService.vehicles(viewer, query);
  }
}

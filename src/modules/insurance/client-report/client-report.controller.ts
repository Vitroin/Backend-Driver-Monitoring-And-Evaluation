import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { clientReportSchema } from './client-report.response';
import { ClientReportService } from './client-report.service';

@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@RequiredPermissions([Permission.DRIVERS_VIEW])
@Controller('insurance/clients/:clientId/report')
export class ClientReportController {
  constructor(private readonly clientReportService: ClientReportService) {}

  @ApiOperation({ summary: "The client's driving over all their valid trips, for the insurer to decide on" })
  @ApiParam({ name: 'clientId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(clientReportSchema) })
  @ApiResponse({ status: 401, description: 'Not logged in' })
  @ApiResponse({ status: 403, description: 'Needs DRIVERS_VIEW, and a client who accepted and has not stopped' })
  @ApiResponse({ status: 404, description: 'Not one of our clients' })
  @ApiResponse({ status: 409, description: 'The client has not driven all the trips yet' })
  @Get()
  get(@CurrentUser() employee: UserDocument, @Param('clientId', ParseObjectIdPipe) clientId: Types.ObjectId) {
    return this.clientReportService.get(employee, clientId);
  }
}

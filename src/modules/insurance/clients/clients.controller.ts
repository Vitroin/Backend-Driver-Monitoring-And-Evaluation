import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { clientSchema, clientsPageSchema } from './client.response';
import { ClientsService } from './clients.service';
import {
  clientsQuerySchema,
  registerClientSchema,
  updateClientSchema,
  type ClientsQueryDto,
  type RegisterClientDto,
  type UpdateClientDto,
} from './dtos';

const CLIENT_ID = { name: 'clientId', type: String, example: '6ad24e609609bf3649c97cdf' };

// An insurance company's clients: DRIVERS_VIEW to read, DRIVERS_MANAGE to change.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@ApiResponse({ status: 403, description: 'Needs DRIVERS_VIEW to read, DRIVERS_MANAGE to change' })
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@RequiredPermissions([Permission.DRIVERS_VIEW])
@Controller('insurance/clients')
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  @ApiOperation({ summary: 'Register a client and email them a link to set up their account' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(clientSchema) })
  @ApiResponse({ status: 409, description: 'Someone in your company already has this email' })
  @RequiredPermissions([Permission.DRIVERS_MANAGE])
  @Post()
  register(@CurrentUser() employee: UserDocument, @Body({ schema: registerClientSchema }) dto: RegisterClientDto) {
    return this.clientsService.register(employee, dto);
  }

  @ApiOperation({ summary: 'Our clients, newest first' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(clientsPageSchema) })
  @Get()
  list(@CurrentUser() employee: UserDocument, @Query({ schema: clientsQuerySchema }) query: ClientsQueryDto) {
    return this.clientsService.list(employee, query);
  }

  @ApiOperation({ summary: 'One client' })
  @ApiParam(CLIENT_ID)
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(clientSchema) })
  @ApiResponse({ status: 404, description: 'Not one of our clients' })
  @Get(':clientId')
  get(@CurrentUser() employee: UserDocument, @Param('clientId', ParseObjectIdPipe) clientId: Types.ObjectId) {
    return this.clientsService.get(employee, clientId);
  }

  @ApiOperation({ summary: 'Correct the car, number of trips or minimum distance, before the client answers' })
  @ApiParam(CLIENT_ID)
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(clientSchema) })
  @ApiResponse({ status: 404, description: 'Not one of our clients' })
  @ApiResponse({ status: 409, description: 'The client already answered, or was withdrawn' })
  @RequiredPermissions([Permission.DRIVERS_MANAGE])
  @Patch(':clientId')
  update(
    @CurrentUser() employee: UserDocument,
    @Param('clientId', ParseObjectIdPipe) clientId: Types.ObjectId,
    @Body({ schema: updateClientSchema }) dto: UpdateClientDto,
  ) {
    return this.clientsService.update(employee, clientId, dto);
  }

  @ApiOperation({ summary: 'Email the setup link again' })
  @ApiParam(CLIENT_ID)
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Not one of our clients' })
  @ApiResponse({ status: 409, description: 'The client already set up their account, or was withdrawn' })
  @RequiredPermissions([Permission.DRIVERS_MANAGE])
  @HttpCode(HttpStatus.OK)
  @Post(':clientId/invitation')
  resendInvitation(@CurrentUser() employee: UserDocument, @Param('clientId', ParseObjectIdPipe) clientId: Types.ObjectId) {
    return this.clientsService.resendInvitation(employee, clientId);
  }

  @ApiOperation({ summary: "Stop an application. The account is closed if the client hadn't accepted yet" })
  @ApiParam(CLIENT_ID)
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Not one of our clients' })
  @ApiResponse({ status: 409, description: 'The application is already closed' })
  @RequiredPermissions([Permission.DRIVERS_MANAGE])
  @HttpCode(HttpStatus.OK)
  @Post(':clientId/withdraw')
  withdraw(@CurrentUser() employee: UserDocument, @Param('clientId', ParseObjectIdPipe) clientId: Types.ObjectId) {
    return this.clientsService.withdraw(employee, clientId);
  }
}

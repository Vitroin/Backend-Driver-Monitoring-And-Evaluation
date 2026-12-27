import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { consentSchema } from './consent.response';
import { ConsentsService } from './consents.service';
import { requestConsentSchema, type RequestConsentDto } from './request-consent.dto';

// An insurer asks to see a driver's scores. Every other route is for the driver, about their own consents.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@AllowedRoles([UserRole.DRIVER])
@Controller('consents')
export class ConsentsController {
  constructor(private readonly consentsService: ConsentsService) {}

  @ApiOperation({
    summary: 'Insurers: ask a driver to share their scores',
    description: 'The answer is the same whether or not the email belongs to a driver. After a refusal, new requests are ignored for 30 days.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 403, description: 'Needs DRIVERS_MANAGE' })
  @AllowedRoles([UserRole.INSURANCE_ANALYST, UserRole.INSURANCE_MANAGER])
  @UseGuards(PermissionsGuard)
  @RequiredPermissions([Permission.DRIVERS_MANAGE])
  @HttpCode(HttpStatus.OK)
  @Post('requests')
  request(@CurrentUser() employee: UserDocument, @Body({ schema: requestConsentSchema }) { email }: RequestConsentDto) {
    return this.consentsService.request(employee, email);
  }

  @ApiOperation({ summary: 'My requests and consents, newest first, including refused and cancelled ones' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(consentSchema.array()) })
  @Get()
  list(@CurrentUser() driver: UserDocument) {
    return this.consentsService.list(driver);
  }

  @ApiOperation({
    summary: 'Accept a request',
    description: 'The company sees scores, risk level and incident rates. Never trips, routes or videos.',
  })
  @ApiParam({ name: 'consentId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Not my request, or already answered' })
  @HttpCode(HttpStatus.OK)
  @Post(':consentId/accept')
  accept(@CurrentUser() driver: UserDocument, @Param('consentId', ParseObjectIdPipe) consentId: Types.ObjectId) {
    return this.consentsService.accept(driver, consentId);
  }

  @ApiOperation({ summary: 'Refuse a request' })
  @ApiParam({ name: 'consentId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Not my request, or already answered' })
  @HttpCode(HttpStatus.OK)
  @Post(':consentId/refuse')
  refuse(@CurrentUser() driver: UserDocument, @Param('consentId', ParseObjectIdPipe) consentId: Types.ObjectId) {
    return this.consentsService.refuse(driver, consentId);
  }

  @ApiOperation({ summary: 'Stop sharing; the company loses access at once' })
  @ApiParam({ name: 'consentId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Not my consent, or not active' })
  @Delete(':consentId')
  cancel(@CurrentUser() driver: UserDocument, @Param('consentId', ParseObjectIdPipe) consentId: Types.ObjectId) {
    return this.consentsService.cancel(driver, consentId);
  }
}

import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { claimSchema, claimsPageSchema } from './claim.response';
import { ClaimsService } from './claims.service';
import {
  claimNoteSchema,
  claimsQuerySchema,
  decideClaimSchema,
  type ClaimNoteDto,
  type ClaimsQueryDto,
  type DecideClaimDto,
} from './dtos';

const CLAIM_ID = { name: 'claimId', type: String, example: '6ad24e609609bf3649c97cdf' };

// Claims reported to an insurance company. The client's own side is MyClaimsController.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@ApiResponse({ status: 403, description: 'Needs CLAIMS_MANAGE' })
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@RequiredPermissions([Permission.CLAIMS_MANAGE])
@Controller('insurance/claims')
export class ClaimsController {
  constructor(private readonly claimsService: ClaimsService) {}

  @ApiOperation({ summary: 'Claims from our clients, newest first' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(claimsPageSchema) })
  @Get()
  list(@CurrentUser() employee: UserDocument, @Query({ schema: claimsQuerySchema }) query: ClaimsQueryDto) {
    return this.claimsService.list(employee, query);
  }

  @ApiOperation({ summary: 'One claim, with its evidence and notes' })
  @ApiParam(CLAIM_ID)
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(claimSchema) })
  @ApiResponse({ status: 404, description: 'Not one of our claims' })
  @Get(':claimId')
  get(@CurrentUser() employee: UserDocument, @Param('claimId', ParseObjectIdPipe) claimId: Types.ObjectId) {
    return this.claimsService.get(employee, claimId);
  }

  @ApiOperation({ summary: 'Add a note for the claims staff. The client never sees it' })
  @ApiParam(CLAIM_ID)
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(claimSchema) })
  @ApiResponse({ status: 404, description: 'Not one of our claims' })
  @Post(':claimId/notes')
  addNote(
    @CurrentUser() employee: UserDocument,
    @Param('claimId', ParseObjectIdPipe) claimId: Types.ObjectId,
    @Body({ schema: claimNoteSchema }) dto: ClaimNoteDto,
  ) {
    return this.claimsService.addNote(employee, claimId, dto);
  }

  @ApiOperation({ summary: 'Accept or reject the claim, with a reason the client can read' })
  @ApiParam(CLAIM_ID)
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(claimSchema) })
  @ApiResponse({ status: 404, description: 'Not one of our claims' })
  @ApiResponse({ status: 409, description: 'Already decided' })
  @HttpCode(HttpStatus.OK)
  @Post(':claimId/decision')
  decide(
    @CurrentUser() employee: UserDocument,
    @Param('claimId', ParseObjectIdPipe) claimId: Types.ObjectId,
    @Body({ schema: decideClaimSchema }) dto: DecideClaimDto,
  ) {
    return this.claimsService.decide(employee, claimId, dto);
  }

  @ApiOperation({ summary: 'Reopen a decided claim. The old decision and the reason are kept as a note' })
  @ApiParam(CLAIM_ID)
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(claimSchema) })
  @ApiResponse({ status: 404, description: 'Not one of our claims' })
  @ApiResponse({ status: 409, description: 'Already open' })
  @HttpCode(HttpStatus.OK)
  @Post(':claimId/reopen')
  reopen(
    @CurrentUser() employee: UserDocument,
    @Param('claimId', ParseObjectIdPipe) claimId: Types.ObjectId,
    @Body({ schema: claimNoteSchema }) dto: ClaimNoteDto,
  ) {
    return this.claimsService.reopen(employee, claimId, dto);
  }
}

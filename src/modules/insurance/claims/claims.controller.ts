import { AllowedRoles, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import {
  claimNoteSchema,
  claimsQuerySchema,
  outcomeSchema,
  registerClaimSchema,
  reopenSchema,
  type ClaimNoteDto,
  type ClaimsQueryDto,
  type OutcomeDto,
  type RegisterClaimDto,
  type ReopenDto,
} from '../insurance.dto';
import { ClaimsService } from './claims.service';

@ApiBearerAuth()
@ApiResponse({ status: 404, description: "Not one of your company's records" })
@ApiResponse({ status: 409, description: 'Not possible in the current stage' })
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@RequiredPermissions([Permission.CLAIMS_MANAGE])
@Controller('insurance/claims')
export class ClaimsController {
  constructor(private readonly claimsService: ClaimsService) {}

  @ApiOperation({ summary: 'Claims, newest first' })
  @Get()
  list(@CurrentUser() employee: UserDocument, @Query({ schema: claimsQuerySchema }) query: ClaimsQueryDto) {
    return this.claimsService.list(employee, query);
  }

  @ApiOperation({ summary: 'Register an accident a client reported by phone' })
  @Post()
  register(@CurrentUser() employee: UserDocument, @Body({ schema: registerClaimSchema }) dto: RegisterClaimDto) {
    return this.claimsService.register(employee, dto);
  }

  @ApiOperation({ summary: 'One claim with its notes and timeline' })
  @Get(':id')
  get(@CurrentUser() employee: UserDocument, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.claimsService.get(employee, id);
  }

  @ApiOperation({ summary: 'Add an internal note' })
  @HttpCode(200)
  @Post(':id/notes')
  addNote(
    @CurrentUser() employee: UserDocument,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body({ schema: claimNoteSchema }) dto: ClaimNoteDto,
  ) {
    return this.claimsService.addNote(employee, id, dto);
  }

  @ApiOperation({ summary: 'Close the claim with a finding' })
  @HttpCode(200)
  @Post(':id/outcome')
  close(
    @CurrentUser() employee: UserDocument,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body({ schema: outcomeSchema }) dto: OutcomeDto,
  ) {
    return this.claimsService.close(employee, id, dto);
  }

  @ApiOperation({ summary: 'Open a closed claim again' })
  @HttpCode(200)
  @Post(':id/reopen')
  reopen(
    @CurrentUser() employee: UserDocument,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body({ schema: reopenSchema }) dto: ReopenDto,
  ) {
    return this.claimsService.reopen(employee, id, dto);
  }

  @ApiOperation({ summary: 'The trip recorded at the time of the accident' })
  @Get(':id/evidence')
  evidence(@CurrentUser() employee: UserDocument, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.claimsService.evidence(employee, id);
  }

  @ApiOperation({ summary: 'Speed and acceleration of that trip' })
  @Get(':id/evidence/signals')
  signals(@CurrentUser() employee: UserDocument, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.claimsService.evidenceSignals(employee, id);
  }
}

import { AllowedRoles, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import {
  applicantsQuerySchema,
  decisionSchema,
  newApplicantSchema,
  policySchema,
  withdrawSchema,
  type ApplicantsQueryDto,
  type DecisionDto,
  type NewApplicantDto,
  type PolicyDto,
  type WithdrawDto,
} from '../insurance.dto';
import { ApplicantsService } from './applicants.service';

@ApiBearerAuth()
@ApiResponse({ status: 404, description: "Not one of your company's records" })
@ApiResponse({ status: 409, description: 'Not possible in the current stage' })
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@RequiredPermissions([Permission.DRIVERS_MANAGE])
@Controller('insurance/applicants')
export class ApplicantsController {
  constructor(private readonly applicantsService: ApplicantsService) {}

  @ApiOperation({ summary: 'Applications, newest first' })
  @RequiredPermissions([Permission.DRIVERS_VIEW])
  @Get()
  list(@CurrentUser() employee: UserDocument, @Query({ schema: applicantsQuerySchema }) query: ApplicantsQueryDto) {
    return this.applicantsService.list(employee, query);
  }

  @ApiOperation({ summary: 'Invite a client; they are emailed a setup link' })
  @Post()
  create(@CurrentUser() employee: UserDocument, @Body({ schema: newApplicantSchema }) dto: NewApplicantDto) {
    return this.applicantsService.create(employee, dto);
  }

  @ApiOperation({ summary: 'One application with its assessments, timeline and claims' })
  @RequiredPermissions([Permission.DRIVERS_VIEW])
  @Get(':id')
  get(@CurrentUser() employee: UserDocument, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.applicantsService.get(employee, id);
  }

  @ApiOperation({ summary: 'Email the setup link again' })
  @HttpCode(204)
  @Post(':id/invitation')
  resendInvitation(@CurrentUser() employee: UserDocument, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.applicantsService.resendInvitation(employee, id);
  }

  @ApiOperation({ summary: 'Stop an application' })
  @HttpCode(200)
  @Post(':id/withdraw')
  withdraw(
    @CurrentUser() employee: UserDocument,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body({ schema: withdrawSchema }) dto: WithdrawDto,
  ) {
    return this.applicantsService.withdraw(employee, id, dto);
  }

  @ApiOperation({ summary: "Record the insurer's own quote or refusal" })
  @HttpCode(200)
  @Post(':id/decision')
  decide(
    @CurrentUser() employee: UserDocument,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body({ schema: decisionSchema }) dto: DecisionDto,
  ) {
    return this.applicantsService.decide(employee, id, dto);
  }

  @ApiOperation({ summary: 'Issue the policy while the quote is valid' })
  @HttpCode(200)
  @Post(':id/policy')
  issuePolicy(
    @CurrentUser() employee: UserDocument,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body({ schema: policySchema }) dto: PolicyDto,
  ) {
    return this.applicantsService.issuePolicy(employee, id, dto);
  }

  @ApiOperation({ summary: 'Ask an insured client for new trips' })
  @HttpCode(200)
  @Post(':id/renewal')
  renew(@CurrentUser() employee: UserDocument, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.applicantsService.renew(employee, id);
  }
}

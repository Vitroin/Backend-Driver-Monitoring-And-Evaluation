import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { z } from 'zod';
import { myClaimSchema } from './claim.response';
import {
  addEvidenceSchema,
  evidencePermitSchema,
  reportClaimSchema,
  type AddEvidenceDto,
  type EvidencePermitDto,
  type ReportClaimDto,
} from './dtos';
import { MyClaimsService } from './my-claims.service';

const CLAIM_ID = { name: 'claimId', type: String, example: '6ad24e609609bf3649c97cdf' };
const permitSchema = z.object({ uploadUrl: z.url(), fields: z.record(z.string(), z.string()) });

// The logged-in client's own claims. The insurer's side is ClaimsController.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@AllowedRoles([UserRole.DRIVER])
@Controller('me/insurance/claims')
export class MyClaimsController {
  constructor(private readonly myClaimsService: MyClaimsService) {}

  @ApiOperation({ summary: 'Report an accident. Photos and videos are optional and are added afterwards' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(myClaimSchema) })
  @ApiResponse({ status: 404, description: 'I have no insurance application' })
  @ApiResponse({ status: 409, description: 'I am not insured, or I already reported this accident' })
  @ApiResponse({ status: 422, description: 'I was not insured on that day' })
  @Post()
  report(@CurrentUser() driver: UserDocument, @Body({ schema: reportClaimSchema }) dto: ReportClaimDto) {
    return this.myClaimsService.report(driver, dto);
  }

  @ApiOperation({ summary: 'My claims, newest accident first' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(myClaimSchema.array()) })
  @Get()
  list(@CurrentUser() driver: UserDocument) {
    return this.myClaimsService.list(driver);
  }

  @ApiOperation({
    summary: 'Add evidence, step 1: get permission to upload one photo or video',
    description:
      'Send every field, plus the file as "file", as form data to uploadUrl. The file goes straight to Cloudinary. Valid for one hour.',
  })
  @ApiParam(CLAIM_ID)
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(permitSchema) })
  @ApiResponse({ status: 404, description: 'Not one of my claims' })
  @ApiResponse({ status: 409, description: 'The claim is already decided, or has 10 files' })
  @Post(':claimId/evidence/permit')
  createEvidencePermit(
    @CurrentUser() driver: UserDocument,
    @Param('claimId', ParseObjectIdPipe) claimId: Types.ObjectId,
    @Body({ schema: evidencePermitSchema }) dto: EvidencePermitDto,
  ) {
    return this.myClaimsService.createEvidencePermit(driver, claimId, dto);
  }

  @ApiOperation({
    summary: 'Add evidence, step 2: attach the uploaded file to the claim',
    description: "Send public_id (as publicId), version, format and signature from Cloudinary's answer.",
  })
  @ApiParam(CLAIM_ID)
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(myClaimSchema) })
  @ApiResponse({ status: 404, description: 'Not one of my claims' })
  @ApiResponse({ status: 409, description: 'The claim is decided or full, or already has this file' })
  @ApiResponse({ status: 422, description: 'The file was not uploaded for this claim' })
  @Post(':claimId/evidence')
  addEvidence(
    @CurrentUser() driver: UserDocument,
    @Param('claimId', ParseObjectIdPipe) claimId: Types.ObjectId,
    @Body({ schema: addEvidenceSchema }) dto: AddEvidenceDto,
  ) {
    return this.myClaimsService.addEvidence(driver, claimId, dto);
  }
}

import { AllowedRoles, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { assessmentsQuerySchema, type AssessmentsQueryDto } from '../insurance.dto';
import { AssessmentsService } from './assessments.service';

@ApiBearerAuth()
@ApiResponse({ status: 404, description: "Not one of your company's records" })
@ApiResponse({ status: 409, description: 'Not possible in the current stage' })
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@RequiredPermissions([Permission.DRIVERS_VIEW])
@Controller('insurance/assessments')
export class AssessmentsController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @ApiOperation({ summary: 'Assessments, newest first' })
  @Get()
  list(@CurrentUser() employee: UserDocument, @Query({ schema: assessmentsQuerySchema }) query: AssessmentsQueryDto) {
    return this.assessmentsService.list(employee, query);
  }

  @ApiOperation({ summary: 'One assessment with its trips and report' })
  @Get(':id')
  get(@CurrentUser() employee: UserDocument, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.assessmentsService.get(employee, id);
  }

  @ApiOperation({ summary: 'One finished trip of an assessment' })
  @Get(':id/trips/:tripId')
  trip(
    @CurrentUser() employee: UserDocument,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
  ) {
    return this.assessmentsService.trip(employee, id, tripId);
  }
}

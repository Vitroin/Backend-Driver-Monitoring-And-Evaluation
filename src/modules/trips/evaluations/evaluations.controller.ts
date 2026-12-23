import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import type { DataResponseDto } from '@common';
import { TRIP_VIEWERS } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { driverParamSchema, type DriverParam } from '../dtos/trips-query.dto';
import { decideTripSchema, evaluationsQuerySchema, type DecideTripDto, type EvaluationsQueryDto } from './evaluation.dto';
import {
  driverEvaluationsSchema,
  tripEvaluationSchema,
  type DriverEvaluationsDto,
  type TripEvaluationDto,
} from './evaluation.response';
import { EvaluationsService } from './evaluations.service';

// Evaluator pass/fail decisions on trainees' trips. Visibility is the same as the trip page; deciding also
// needs EVALUATIONS_MANAGE, checked in EvaluationsService (so there's no role list on PATCH).
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@Controller()
export class EvaluationsController {
  constructor(private readonly evaluationsService: EvaluationsService) {}

  @ApiParam({ name: 'tripId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiOperation({ summary: "The trip's score against the pass threshold, and the evaluator's decision if there is one" })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(tripEvaluationSchema) })
  @ApiResponse({ status: 404, description: 'Trip not found, or not visible to the logged-in user' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('trips/:tripId/decision')
  getDecision(
    @CurrentUser() user: UserDocument,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
  ): Promise<DataResponseDto<TripEvaluationDto>> {
    return this.evaluationsService.getEvaluation(user, tripId);
  }

  @ApiParam({ name: 'tripId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiOperation({ summary: 'Pass or fail a completed trip, with notes. Replaces any earlier decision' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(tripEvaluationSchema) })
  @ApiResponse({ status: 400, description: 'Invalid trip id or body' })
  @ApiResponse({ status: 403, description: 'Needs EVALUATIONS_MANAGE (driving schools only)' })
  @ApiResponse({ status: 404, description: 'Trip not found, or not visible to the logged-in user' })
  @ApiResponse({ status: 409, description: 'The trip is not completed and scored yet' })
  @Patch('trips/:tripId/decision')
  decide(
    @CurrentUser() user: UserDocument,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
    @Body({ schema: decideTripSchema }) dto: DecideTripDto,
  ): Promise<DataResponseDto<TripEvaluationDto>> {
    return this.evaluationsService.decide(user, tripId, dto);
  }

  @ApiParam({ name: 'driverId', type: String, description: '"me" (drivers only) or a driver id', example: 'me' })
  @ApiOperation({ summary: "The driver's evaluated trips, newest decision first, with pass/fail totals" })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(driverEvaluationsSchema) })
  @ApiResponse({ status: 404, description: 'No such driver, or not visible to the logged-in user' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('drivers/:driverId/evaluations')
  listForDriver(
    @CurrentUser() user: UserDocument,
    @Param({ schema: driverParamSchema }) { driverId }: DriverParam,
    @Query({ schema: evaluationsQuerySchema }) query: EvaluationsQueryDto,
  ): Promise<DataResponseDto<DriverEvaluationsDto>> {
    return this.evaluationsService.listForDriver(user, driverId, query);
  }
}

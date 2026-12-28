import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { recordedTripSchema } from './recorded-trip.response';
import { TripRecordingService } from './trip-recording.service';

// The driver starts and stops their own trips. The car's data arrives through TelemetryGateway.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@ApiParam({ name: 'tripId', type: String, example: '9f3175354c863c635b87ad30' })
@ApiResponse({ status: 200, standardSchema: BaseResponseSchema(recordedTripSchema) })
@ApiResponse({ status: 404, description: 'Not one of your trips' })
@AllowedRoles([UserRole.DRIVER])
@Controller('trips')
export class TripRecordingController {
  constructor(private readonly tripRecordingService: TripRecordingService) {}

  @ApiOperation({ summary: 'Start one of your planned trips' })
  @ApiResponse({ status: 409, description: 'Not planned any more, or another trip of yours is still recording' })
  @ApiResponse({ status: 422, description: 'The trip breaks a safety rule today (the message lists each one)' })
  @HttpCode(200)
  @Post(':tripId/start')
  start(@CurrentUser() driver: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    return this.tripRecordingService.startPlanned(driver, tripId);
  }

  @ApiOperation({
    summary: 'Stop recording',
    description: 'The trip then waits for the rest of its data (telemetry:complete).',
  })
  @ApiResponse({ status: 409, description: 'The trip is not recording' })
  @HttpCode(200)
  @Post(':tripId/stop')
  stop(@CurrentUser() driver: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    return this.tripRecordingService.stop(driver, tripId);
  }
}

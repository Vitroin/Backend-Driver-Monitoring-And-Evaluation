import { BaseResponseSchema, CurrentUser } from '@common';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Param, Patch } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { reviewEventSchema, type ReviewEventDto } from './dtos/review-event.dto';
import { TripsService } from './trips.service';

// Staff routes for detected events. Not in TripsController, which is driver-only.
// The permission check (EVALUATIONS_MANAGE or INCIDENTS_MANAGE) is in TripsService.reviewEvent:
// @RequiredPermissions needs ALL the listed permissions, and here either one is enough.
@ApiBearerAuth()
@Controller('events')
export class EventReviewController {
  constructor(private readonly tripsService: TripsService) {}

  @ApiParam({ name: 'id', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiOperation({ summary: 'Confirm an event or dismiss it as a false detection; the trip is re-scored' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 403, description: 'Needs EVALUATIONS_MANAGE (driving school) or INCIDENTS_MANAGE (fleet)' })
  @ApiResponse({ status: 404, description: 'Event not found, or not visible to the logged-in user' })
  @Patch(':id/review')
  review(
    @CurrentUser() user: UserDocument,
    @Param('id', ParseObjectIdPipe) incidentId: Types.ObjectId,
    @Body({ schema: reviewEventSchema }) dto: ReviewEventDto,
  ) {
    return this.tripsService.reviewEvent(user, incidentId, dto);
  }
}

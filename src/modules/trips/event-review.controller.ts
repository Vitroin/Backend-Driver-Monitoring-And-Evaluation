import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import { IncidentsService } from '@modules/incidents/incidents.service';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { disputeEventSchema, type DisputeEventDto } from './dtos/dispute-event.dto';
import { reviewEventSchema, type ReviewEventDto } from './dtos/review-event.dto';
import { TripsService } from './trips.service';

// Staff routes for detected events. Not in TripsController, which is driver-only.
// The permission check (EVALUATIONS_MANAGE or INCIDENTS_MANAGE) is in TripsService.reviewEvent:
// @RequiredPermissions needs ALL the listed permissions, and here either one is enough.
@ApiBearerAuth()
@Controller('events')
export class EventReviewController {
  constructor(
    private readonly tripsService: TripsService,
    private readonly incidentsService: IncidentsService,
  ) {}

  @ApiParam({ name: 'id', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiOperation({ 
    summary: 'Confirm an event or dismiss it as a false detection; the trip is re-scored',
    description: "Also settles the driver's open dispute: dismissing the event accepts it, confirming rejects it.",
  })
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

  @ApiParam({ name: 'id', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiOperation({ summary: 'Object to one of your own events, once; staff answer by reviewing it' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Not one of your events, or not a driver' })
  @ApiResponse({ status: 409, description: 'Already disputed, or already dismissed as a false detection' })
  @AllowedRoles([UserRole.DRIVER])
  @Post(':id/dispute')
  dispute(
    @CurrentUser('_id') driverId: Types.ObjectId,
    @Param('id', ParseObjectIdPipe) incidentId: Types.ObjectId,
    @Body({ schema: disputeEventSchema }) dto: DisputeEventDto,
  ) {
    return this.incidentsService.dispute(driverId, incidentId, dto.comment);
  }
}

import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { ridesQuerySchema, startRideSchema, type RidesQueryDto, type StartRideDto } from './dtos';
import { rideDetailSchema, rideSchema, ridesPageSchema } from './ride.response';
import { RidesService } from './rides.service';

// Independent drivers record rides with their own phone. The readings arrive through TelemetryGateway.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@AllowedRoles([UserRole.INDEPENDENT_DRIVER])
@Controller('rides')
export class RidesController {
  constructor(private readonly ridesService: RidesService) {}

  @ApiOperation({ summary: 'Start a ride' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(rideSchema) })
  @ApiResponse({ status: 409, description: 'Another ride is still recording' })
  @Post()
  start(@CurrentUser() driver: UserDocument, @Body({ schema: startRideSchema }) dto: StartRideDto) {
    return this.ridesService.start(driver, dto);
  }

  @ApiOperation({ summary: 'Stop the ride', description: 'It is scored once all its readings have arrived.' })
  @ApiParam({ name: 'rideId', type: String, example: '9f3175354c863c635b87ad30' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(rideSchema) })
  @ApiResponse({ status: 404, description: 'Not one of your rides' })
  @ApiResponse({ status: 409, description: 'The ride is not recording' })
  @HttpCode(200)
  @Post(':rideId/stop')
  stop(@CurrentUser() driver: UserDocument, @Param('rideId', ParseObjectIdPipe) rideId: Types.ObjectId) {
    return this.ridesService.stop(driver, rideId);
  }

  @ApiOperation({ summary: 'My rides, newest first' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(ridesPageSchema) })
  @Get()
  list(@CurrentUser() driver: UserDocument, @Query({ schema: ridesQuerySchema }) query: RidesQueryDto) {
    return this.ridesService.list(driver, query);
  }

  @ApiOperation({ summary: 'One ride with its score, incidents and route' })
  @ApiParam({ name: 'rideId', type: String, example: '9f3175354c863c635b87ad30' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(rideDetailSchema) })
  @ApiResponse({ status: 404, description: 'Not one of your rides' })
  @Get(':rideId')
  get(@CurrentUser() driver: UserDocument, @Param('rideId', ParseObjectIdPipe) rideId: Types.ObjectId) {
    return this.ridesService.get(driver, rideId);
  }
}

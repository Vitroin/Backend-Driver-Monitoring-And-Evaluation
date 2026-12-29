import { CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import { ConsentsService } from '@modules/consents/consents.service';
import { RidesService } from '@modules/rides/rides.service';
import { TripDetailsService } from '@modules/trips/web/trip-details.service';
import { TripsWebService } from '@modules/trips/web/trips-web.service';
import type { UserDocument } from '@modules/users/user.model';
import { UsersService } from '@modules/users/users.service';
import { Controller, Get, Header } from '@nestjs/common';
import { minutes, Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';

const MAX_TRIPS = 1000;
const MAX_RIDES = 100;

@ApiBearerAuth()
@Controller('users/me/export')
export class PrivacyController {
  constructor(
    private readonly usersService: UsersService,
    private readonly tripsWebService: TripsWebService,
    private readonly tripDetailsService: TripDetailsService,
    private readonly ridesService: RidesService,
    private readonly consentsService: ConsentsService,
  ) {}

  /** Staff only have an account; drivers also have trips, incidents and consents. */
  @ApiOperation({ summary: 'Everything Sahi stores about me, as a JSON file' })
  @Throttle({ default: { limit: 5, ttl: minutes(1) } })
  @Header('Content-Disposition', 'attachment; filename="sahi-data.json"')
  @Get()
  async export(@CurrentUser() user: UserDocument) {
    const account = await this.usersService.updateProfile(user.id as string, {});
    const isDriver = user.role === UserRole.DRIVER;
    const isIndependent = user.role === UserRole.INDEPENDENT_DRIVER;
    return {
      exportedAt: new Date().toISOString(),
      account,
      trips: isDriver ? await this.tripsWebService.findTrips(user, { driver: user._id }, MAX_TRIPS) : [],
      events: isDriver ? await this.tripDetailsService.eventsOfDriver(user) : [],
      rides: isIndependent ? (await this.ridesService.list(user, { page: 1, limit: MAX_RIDES })).data.rides : [],
      consents: isDriver ? await this.consentsService.list(user) : [],
    };
  }
}

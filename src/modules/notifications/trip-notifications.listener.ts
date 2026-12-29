import { IncidentSeverity, NotificationType, Permission, UserStatus } from '@common/enums';
import { AccessService, effectivePermissions } from '@modules/access';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { TRIP_COMPLETED_EVENT } from '@modules/trips/helpers';
import { Trip } from '@modules/trips/trips.model';
import { WEB_EVENT_TYPE } from '@modules/trips/web/trip-report';
import { UsersService } from '@modules/users/users.service';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { NotificationsService } from './notifications.service';

/** Tells the driver that their report is ready, and the staff who look after them also about severe events. */
@Injectable()
export class TripNotificationsListener {
  private readonly logger = new Logger(TripNotificationsListener.name);

  constructor(
    @InjectModel(Trip.name) private readonly tripModel: Model<Trip>,
    private readonly notificationsService: NotificationsService,
    private readonly incidentsService: IncidentsService,
    private readonly accessService: AccessService,
    private readonly usersService: UsersService,
  ) {}

  @OnEvent(TRIP_COMPLETED_EVENT)
  async notify(tripId: Types.ObjectId): Promise<void> {
    try {
      const trip = await this.tripModel
        .findById(tripId, 'driver organization score', { autopopulate: false })
        .lean()
        .exec();
      const driver = trip && (await this.usersService.findById(trip.driver.toString()));
      if (!driver || trip.score === null) return; // without a score there is no report to read

      const staff = trip.organization ? await this.staffOf(trip.organization, trip.driver) : [];
      const report = {
        type: NotificationType.TRIP_REPORT_READY,
        trip: tripId.toString(),
        incident: null,
        params: { driver: driver.fullName, score: Math.round(trip.score) },
      };
      for (const id of [trip.driver, ...staff]) {
        await this.notificationsService.create({ ...report, recipient: id.toString() });
      }
      const severe = (await this.incidentsService.findByTrip(tripId)).find(
        ({ severity, pointsDeducted }) => severity === IncidentSeverity.HIGH && pointsDeducted > 0,
      );
      if (!severe) return;
      for (const id of staff) {
        await this.notificationsService.create({
          type: NotificationType.HIGH_RISK_EVENT,
          recipient: id.toString(),
          trip: tripId.toString(),
          incident: severe._id.toString(),
          params: { driver: driver.fullName, event: `@eventType.${WEB_EVENT_TYPE[severe.type]}` },
        });
      }
    } catch (error) {
      this.logger.error(`Nobody was told about trip ${tripId.toString()}`, error);
    }
  }

  /** The people the driver is assigned to; for a driver without anyone, the staff who see every driver. */
  private async staffOf(organization: Types.ObjectId, driver: Types.ObjectId): Promise<Types.ObjectId[]> {
    const [staff, assignments] = await Promise.all([
      this.usersService.findStaff(organization),
      this.accessService.findAssignments(organization),
    ]);
    const readers = staff.filter(
      (user) => user.status === UserStatus.ACTIVE && effectivePermissions(user).includes(Permission.TRIPS_VIEW),
    );
    const own = assignments
      .filter((assignment) => assignment.driver.equals(driver))
      .map(({ supervisor }) => supervisor);
    const assigned = readers.filter(({ _id }) => own.some((id) => id.equals(_id)));
    const all = readers.filter((user) => effectivePermissions(user).includes(Permission.DRIVERS_VIEW));
    return (assigned.length ? assigned : all).map(({ _id }) => _id);
  }
}

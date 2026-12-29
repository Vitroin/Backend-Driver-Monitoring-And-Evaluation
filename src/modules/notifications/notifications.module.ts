import { AccessModule } from '@modules/access';
import { IncidentsModule } from '@modules/incidents/incidents.module';
import { Trip, TripSchema } from '@modules/trips/trips.model';
import { UsersModule } from '@modules/users/users.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { NotificationsController } from './notifications.controller';
import { NotificationsFactory } from './notifications.factory';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationSchema } from './notifications.model';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';
import { TripNotificationsListener } from './trip-notifications.listener';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'Notification', schema: NotificationSchema },
      { name: Trip.name, schema: TripSchema }, // read only
    ]),
    AccessModule,
    IncidentsModule,
    UsersModule,
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsGateway,
    NotificationsService,
    NotificationsRepository,
    NotificationsFactory,
    TripNotificationsListener,
  ],
})
export class NotificationsModule {}

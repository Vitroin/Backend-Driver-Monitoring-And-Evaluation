import { ArgumentsHost, Catch, HttpException, UseFilters } from '@nestjs/common';
import {
  BaseWsExceptionFilter,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WsException,
} from '@nestjs/websockets';
import type { Server } from 'socket.io';
import { CurrentUser } from '@common';
import { useHandshakeToken } from '@common/helpers/handshake-token.helper';
import { objectIdSchema } from '@common/types';
import { NotificationsService } from './notifications.service';
import { CreateNotificationSchema, type CreateNotificationDto } from './create-notification.dto';

/** Sends guard and validation errors (401, 403, 400) to the client as they are, instead of "Internal server error". */
@Catch(HttpException)
class HttpToWsExceptionFilter extends BaseWsExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    super.catch(new WsException(exception.getResponse()), host);
  }
}

@UseFilters(new HttpToWsExceptionFilter())
@WebSocketGateway()
export class NotificationsGateway implements OnGatewayInit {
  constructor(private readonly notificationsService: NotificationsService) {}

  afterInit(server: Server) {
    useHandshakeToken(server);
  }

  @SubscribeMessage('createNotification')
  create(@MessageBody({ schema: CreateNotificationSchema }) createNotificationDto: CreateNotificationDto) {
    return this.notificationsService.create(createNotificationDto);
  }

  @SubscribeMessage('findAllUserNotifications')
  findAll(@CurrentUser('id') userId: string) {
    return this.notificationsService.findAllUserNotifications(userId);
  }

  @SubscribeMessage('findAllUnreadUserNotifications')
  findAllUnread(@CurrentUser('id') userId: string) {
    return this.notificationsService.findAllUnreadUserNotifications(userId);
  }

  @SubscribeMessage('markNotificationAsRead')
  markAsRead(@MessageBody({ schema: objectIdSchema }) notificationId: string, @CurrentUser('id') userId: string) {
    return this.notificationsService.markNotificationAsRead(notificationId, userId);
  }

  @SubscribeMessage('markAllNotificationsAsReadForUser')
  markAllAsRead(@CurrentUser('id') userId: string) {
    return this.notificationsService.markAllNotificationsAsReadForUser(userId);
  }
}

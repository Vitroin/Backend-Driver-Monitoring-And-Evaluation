import { CurrentUser } from '@common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam } from '@nestjs/swagger';
import type { UserDocument } from '@modules/users/user.model';
import { Types } from 'mongoose';
import { toNotificationResponse, type NotificationResponseDto } from './notification.response';
import { NotificationsService } from './notifications.service';

/** The logged-in user's own notifications. The gateway offers the same over a socket. */
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @ApiOperation({ summary: 'My notifications, newest first' })
  @Get()
  async list(@CurrentUser() user: UserDocument): Promise<NotificationResponseDto[]> {
    const { data } = await this.notificationsService.findAllUserNotifications(user.id);
    return data.map((notification) => toNotificationResponse(notification, user.role));
  }

  @ApiOperation({ summary: 'Mark one of my notifications as read. Does nothing if it already is.' })
  @ApiParam({ name: 'id', type: String, example: '9f3175354c863c635b87ad30' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Patch(':id/read')
  async markRead(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser('id') userId: string): Promise<void> {
    await this.notificationsService.markNotificationAsRead(id.toString(), userId);
  }

  @ApiOperation({ summary: 'Mark all my notifications as read' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('read-all')
  async markAllRead(@CurrentUser('id') userId: string): Promise<void> {
    await this.notificationsService.markAllNotificationsAsReadForUser(userId);
  }
}

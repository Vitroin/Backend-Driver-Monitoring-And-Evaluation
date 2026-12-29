import { NotificationType, UserRole } from '@common/enums';
import type { NotificationDocument } from './notifications.model';

/** The web app's NotificationDto: it translates the keys and fills in the params. */
export interface NotificationResponseDto {
  _id: string;
  kind: NotificationType;
  titleKey: string;
  bodyKey: string;
  params: Record<string, string | number>;
  link: string | null;
  createdAt: string;
  readAt: string | null;
}

const TEXT: Record<NotificationType, string> = {
  [NotificationType.TRIP_REPORT_READY]: 'notifications.reportReady',
  [NotificationType.HIGH_RISK_EVENT]: 'notifications.highRisk',
  [NotificationType.SYSTEM_UPDATE]: 'notifications.system',
};

export function toNotificationResponse(notification: NotificationDocument, role: UserRole): NotificationResponseDto {
  const { type, trip, params, createdAt, readAt } = notification;
  return {
    _id: notification.id as string,
    kind: type,
    titleKey: `${TEXT[type]}.title`,
    bodyKey: `${TEXT[type]}.body`,
    params,
    link: trip && linkTo(notification, role),
    createdAt: createdAt.toISOString(),
    readAt: readAt?.toISOString() ?? null,
  };
}

function linkTo({ type, trip, incident }: NotificationDocument, role: UserRole): string {
  const id = trip!.toString();
  if (role === UserRole.INDEPENDENT_DRIVER) return `/ride/${id}`;
  return type === NotificationType.HIGH_RISK_EVENT
    ? `/trips/${id}?event=${incident?.toString()}`
    : `/trips/${id}/report`;
}

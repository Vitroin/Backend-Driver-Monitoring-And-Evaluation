import { NotificationType } from '@common/enums';
import { Types } from 'mongoose';
import { CreateNotificationSchema } from './create-notification.dto';
import { NotificationsFactory } from './notifications.factory';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  const recipient = new Types.ObjectId().toString();
  const trip = new Types.ObjectId().toString();
  const repository = {
    create: vi.fn(async (notification) => notification),
    findNotificationsByUserId: vi.fn(),
    findUnreadNotificationsByUserId: vi.fn(),
    markNotificationAsRead: vi.fn(),
    markAllNotificationsAsReadForUser: vi.fn(),
  };
  const service = new NotificationsService(repository as never, new NotificationsFactory());

  it('stores ids as ObjectIds, and null where there is no incident', async () => {
    await service.create(
      CreateNotificationSchema.parse({
        recipient,
        type: NotificationType.TRIP_REPORT_READY,
        trip,
        params: { score: 90 },
      }),
    );
    expect(repository.create.mock.calls[0][0]).toMatchObject({
      recipient: new Types.ObjectId(recipient),
      trip: new Types.ObjectId(trip),
      incident: null,
      params: { score: 90 },
    });
  });

  it('returns what the repository finds for the user', async () => {
    repository.findNotificationsByUserId.mockResolvedValue(['all']);
    repository.findUnreadNotificationsByUserId.mockResolvedValue(['unread']);
    await expect(service.findAllUserNotifications('user')).resolves.toMatchObject({ data: ['all'] });
    await expect(service.findAllUnreadUserNotifications('user')).resolves.toMatchObject({ data: ['unread'] });
  });

  it("answers null for a notification that is already read or not the user's", async () => {
    repository.markNotificationAsRead.mockResolvedValue(null);
    await expect(service.markNotificationAsRead('id', 'user')).resolves.toMatchObject({ data: null });
    expect(repository.markNotificationAsRead).toHaveBeenCalledWith('id', 'user');
  });

  it('answers null when there was nothing to mark', async () => {
    repository.markAllNotificationsAsReadForUser.mockResolvedValueOnce({ modifiedCount: 0 });
    await expect(service.markAllNotificationsAsReadForUser('user')).resolves.toMatchObject({ data: null });
    repository.markAllNotificationsAsReadForUser.mockResolvedValueOnce({ modifiedCount: 2 });
    await expect(service.markAllNotificationsAsReadForUser('user')).resolves.toMatchObject({
      data: { modifiedCount: 2 },
    });
  });

  describe('CreateNotificationSchema', () => {
    const valid = (fields: object) => CreateNotificationSchema.safeParse({ recipient, ...fields }).success;

    it('needs a trip for a report, and an incident too for a high-risk event', () => {
      expect(valid({ type: NotificationType.TRIP_REPORT_READY })).toBe(false);
      expect(valid({ type: NotificationType.HIGH_RISK_EVENT, trip })).toBe(false);
      expect(valid({ type: NotificationType.HIGH_RISK_EVENT, trip, incident: trip })).toBe(true);
      expect(valid({ type: NotificationType.SYSTEM_UPDATE })).toBe(true);
    });
  });
});

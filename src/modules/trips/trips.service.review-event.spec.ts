import { IncidentAction, ReviewStatus, UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { reviewEventSchema } from './dtos/review-event.dto';
import { TripsService } from './trips.service';

describe('TripsService.reviewEvent', () => {
  const [organization, trip, incidentId] = Array.from({ length: 3 }, () => new Types.ObjectId());
  const manager = { _id: new Types.ObjectId(), role: UserRole.FLEET_MANAGER, organization };
  const trips = { findMapTrip: vi.fn(), updateById: vi.fn() };
  const incidents = { findById: vi.fn(), setReview: vi.fn(), countedSummary: vi.fn() };
  const access = { resolveScope: vi.fn() };
  const transactions = { run: (work: () => Promise<unknown>) => work() };
  const service = new TripsService(trips as never, incidents as never, access as never, transactions as never);
  const review = (body: object) => service.reviewEvent(manager, incidentId, reviewEventSchema.parse(body));

  beforeEach(() => {
    vi.resetAllMocks();
    incidents.findById.mockResolvedValue({ trip, dispute: null });
    incidents.countedSummary.mockResolvedValue({ points: 12.5, count: 2 });
    trips.findMapTrip.mockResolvedValue({ _id: trip, organization });
    access.resolveScope.mockResolvedValue({ kind: 'organization', organization });
  });

  it('records what was done, re-scores the trip, and leaves an undisputed event without a dispute', async () => {
    await review({ status: ReviewStatus.CONFIRMED, action: IncidentAction.COACHED });
    expect(incidents.setReview).toHaveBeenCalledWith(
      incidentId,
      expect.objectContaining({ status: ReviewStatus.CONFIRMED, action: IncidentAction.COACHED, reviewer: manager._id }),
      undefined,
    );
    expect(trips.updateById).toHaveBeenCalledWith(trip.toString(), { score: 87.5, eventsCount: 2 });
  });

  it('settles an open dispute, with or without a reply', async () => {
    incidents.findById.mockResolvedValue({ trip, dispute: { open: true } });
    await review({ status: ReviewStatus.FALSE_POSITIVE, reply: 'You are right' });
    expect(incidents.setReview).toHaveBeenLastCalledWith(incidentId, expect.anything(), 'You are right');
    await review({ status: ReviewStatus.CONFIRMED });
    expect(incidents.setReview).toHaveBeenLastCalledWith(incidentId, expect.anything(), null);
  });

  it('refuses a reply without an open dispute, and an action on a false detection', async () => {
    await expect(review({ status: ReviewStatus.CONFIRMED, reply: 'Hello' })).rejects.toMatchObject({ status: 422 });
    expect(incidents.setReview).not.toHaveBeenCalled();
    const body = { status: ReviewStatus.FALSE_POSITIVE, action: IncidentAction.WARNED };
    expect(reviewEventSchema.safeParse(body).success).toBe(false);
  });
});

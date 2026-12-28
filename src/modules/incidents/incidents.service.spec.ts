import { IncidentSeverity, IncidentType, ReviewStatus } from '@common/enums';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { IncidentsService } from './incidents.service';

describe('IncidentsService', () => {
  const driverId = new Types.ObjectId();
  const repository = { findOverview: vi.fn(), findOne: vi.fn(), addDispute: vi.fn() };
  const service = new IncidentsService(repository as never);
  const row = {
    _id: new Types.ObjectId(),
    trip: new Types.ObjectId(),
    driver: driverId,
    driverName: 'Youssef Nabil',
    type: IncidentType.SPEEDING,
    severity: IncidentSeverity.HIGH,
    occurredAt: new Date('2026-10-16T03:43:58.342Z'),
    location: null,
    speedKmh: 101,
    clipUrl: null,
    pointsDeducted: 13.9,
    review: { status: ReviewStatus.CONFIRMED, comment: 'For staff only', action: null },
    dispute: null,
  };

  beforeEach(() => {
    vi.resetAllMocks();
    repository.findOverview.mockResolvedValue({ incidents: [row], total: 1, byType: [] });
  });

  describe('getMyIncidents', () => {
    it("asks only for this driver's incidents, with the filters of the query", async () => {
      vi.useFakeTimers({ now: Date.UTC(2027, 0, 31) });
      await service.getMyIncidents(driverId.toString(), { sinceDays: 30, limit: 5 });
      vi.useRealTimers();

      const [filter, limit, options] = repository.findOverview.mock.calls[0];
      expect(filter).toMatchObject({
        match: { driver: driverId },
        since: new Date(Date.UTC(2027, 0, 1)),
        disputed: false,
      });
      expect(limit).toBe(5);
      expect(options).toEqual({ withDriverName: false, skip: 0 });
    });

    it('never sends the comment staff wrote for each other', async () => {
      const answer = await service.getMyIncidents(driverId.toString(), { limit: 5 });
      expect(answer.data.incidents[0]).toMatchObject({ id: row._id.toString(), reviewStatus: ReviewStatus.CONFIRMED });
      expect(JSON.stringify(answer)).not.toContain('For staff only');
    });

    it('treats an incident without a review as pending', async () => {
      repository.findOverview.mockResolvedValue({ incidents: [{ ...row, review: undefined }], total: 1, byType: [] });
      const { data } = await service.getMyIncidents(driverId.toString(), { limit: 5 });
      expect(data.incidents[0].reviewStatus).toBe(ReviewStatus.PENDING);
    });
  });

  it('gives staff the driver names and the page they asked for', async () => {
    const scope = { organization: new Types.ObjectId() };
    const { data } = await service.getScopedIncidents(scope, { limit: 10, page: 3, disputed: 'true' });
    const [filter, , options] = repository.findOverview.mock.calls[0];
    expect(filter).toMatchObject({ match: scope, disputed: true });
    expect(options).toEqual({ withDriverName: true, skip: 20 });
    expect(data.incidents[0]).toMatchObject({ driverId: driverId.toString(), driverName: 'Youssef Nabil' });
  });

  describe('dispute', () => {
    it("is a 404 for another driver's event", async () => {
      repository.findOne.mockResolvedValue(null);
      await expect(service.dispute(driverId, row._id, 'Wrong')).rejects.toThrow(NotFoundException);
      expect(repository.findOne).toHaveBeenCalledWith({ _id: row._id, driver: driverId });
      expect(repository.addDispute).not.toHaveBeenCalled();
    });

    it('works once', async () => {
      repository.findOne.mockResolvedValue(row);
      repository.addDispute.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
      await expect(service.dispute(driverId, row._id, 'Wrong')).resolves.toEqual({ message: 'Dispute sent' });
      await expect(service.dispute(driverId, row._id, 'Wrong')).rejects.toThrow(ConflictException);
    });
  });
});

import { EvaluationResult, Permission, TripStatus, UserRole } from '@common/enums';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EvaluationsService, toEvaluation } from './evaluations.service';

// A chainable stand-in for a mongoose query: every builder call returns itself, exec() resolves the value
const query = <T>(value: T) => {
  const q: Record<string, unknown> = {};
  for (const m of ['sort', 'skip', 'limit', 'populate', 'lean']) q[m] = vi.fn(() => q);
  q.exec = vi.fn(async () => value);
  return q;
};

describe('EvaluationsService', () => {
  const org = new Types.ObjectId();
  const tripId = new Types.ObjectId();
  const driverId = new Types.ObjectId();
  const evaluatorId = new Types.ObjectId();
  const decidedAt = new Date('2026-12-20T10:00:00.000Z');

  const row = (overrides: Record<string, unknown> = {}) => ({
    _id: tripId,
    code: 'T-1',
    status: TripStatus.COMPLETED,
    startedAt: new Date('2026-12-19T08:00:00.000Z'),
    score: 80,
    organization: org,
    decision: null,
    ...overrides,
  });

  const tripModel = { findById: vi.fn(), find: vi.fn(), updateOne: vi.fn(), countDocuments: vi.fn(), aggregate: vi.fn() };
  const organizationModel = { find: vi.fn() };
  const tripsService = { findViewableTrip: vi.fn(), resolveDashboardDriver: vi.fn() };
  const service = new EvaluationsService(tripModel as never, organizationModel as never, tripsService as never);

  const owner = { _id: evaluatorId, role: UserRole.SCHOOL_ADMINISTRATOR, organization: org };
  const instructor = (permissions: Permission[]) => ({ _id: evaluatorId, role: UserRole.DRIVER_INSTRUCTOR, organization: org, permissions });
  const fleetAnalyst = { _id: evaluatorId, role: UserRole.FLEET_ANALYST, organization: org, permissions: [Permission.TRIPS_VIEW, Permission.INCIDENTS_MANAGE] };
  const driver = { _id: driverId, role: UserRole.DRIVER, organization: org };
  const dto = { result: EvaluationResult.PASS, notes: 'Good' };

  beforeEach(() => {
    vi.clearAllMocks();
    tripsService.findViewableTrip.mockResolvedValue({});
    tripModel.findById.mockReturnValue(query({ status: TripStatus.COMPLETED, score: 80 }));
    tripModel.updateOne.mockReturnValue(query({ acknowledged: true }));
    tripModel.find.mockReturnValue(query([row()]));
    organizationModel.find.mockReturnValue(query([{ _id: org, settings: { passThreshold: 75 } }]));
  });

  describe('decide', () => {
    it('saves the decision with the evaluator and returns the evaluation', async () => {
      const res = await service.decide(instructor([Permission.EVALUATIONS_MANAGE, Permission.TRIPS_VIEW]), tripId, dto);
      expect(tripsService.findViewableTrip).toHaveBeenCalled();
      const [filter, update] = tripModel.updateOne.mock.calls[0];
      expect(filter).toEqual({ _id: tripId });
      expect(update.$set.decision).toMatchObject({ result: EvaluationResult.PASS, notes: 'Good', evaluator: evaluatorId });
      expect(update.$set.decision.decidedAt).toBeInstanceOf(Date);
      expect(res.data).toMatchObject({ tripId: tripId.toString(), score: 80, passThreshold: 75, meetsStandard: true });
    });

    it('lets the school owner decide (owners hold every permission their type offers)', async () => {
      await service.decide(owner, tripId, dto);
      expect(tripModel.updateOne).toHaveBeenCalled();
    });

    it('is a 403 without EVALUATIONS_MANAGE, before the trip is looked up', async () => {
      await expect(service.decide(instructor([Permission.TRIPS_VIEW]), tripId, dto)).rejects.toThrow(ForbiddenException);
      expect(tripsService.findViewableTrip).not.toHaveBeenCalled();
      expect(tripModel.updateOne).not.toHaveBeenCalled();
    });

    it('is a 403 for drivers and for fleet staff (fleets are never offered EVALUATIONS_MANAGE)', async () => {
      await expect(service.decide(driver, tripId, dto)).rejects.toThrow(ForbiddenException);
      await expect(service.decide(fleetAnalyst, tripId, dto)).rejects.toThrow(ForbiddenException);
    });

    it('passes on the 404 for a trip outside the scope', async () => {
      tripsService.findViewableTrip.mockRejectedValue(new NotFoundException('Trip not found'));
      await expect(service.decide(owner, tripId, dto)).rejects.toThrow(NotFoundException);
      expect(tripModel.updateOne).not.toHaveBeenCalled();
    });

    it('is a 409 for a trip that is not completed', async () => {
      tripModel.findById.mockReturnValue(query({ status: TripStatus.PLANNED, score: null }));
      await expect(service.decide(owner, tripId, dto)).rejects.toThrow(ConflictException);
      expect(tripModel.updateOne).not.toHaveBeenCalled();
    });

    it('is a 409 for a completed trip without a score', async () => {
      tripModel.findById.mockReturnValue(query({ status: TripStatus.COMPLETED, score: null }));
      await expect(service.decide(owner, tripId, dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('getEvaluation', () => {
    it('uses the trip visibility rule, so a driver can read their own', async () => {
      const res = await service.getEvaluation(driver, tripId);
      expect(tripsService.findViewableTrip).toHaveBeenCalledWith(driver, tripId);
      expect(res.data.decision).toBeNull();
    });

    it('reads the threshold live from the organization', async () => {
      organizationModel.find.mockReturnValue(query([{ _id: org, settings: { passThreshold: 90 } }]));
      const res = await service.getEvaluation(owner, tripId);
      expect(res.data).toMatchObject({ passThreshold: 90, meetsStandard: false });
    });
  });

  describe('listForDriver', () => {
    beforeEach(() => {
      tripsService.resolveDashboardDriver.mockResolvedValue(driverId.toString());
      tripModel.countDocuments.mockReturnValue(query(3));
      tripModel.aggregate.mockReturnValue(
        query([
          { _id: EvaluationResult.PASS, count: 2 },
          { _id: EvaluationResult.FAIL, count: 1 },
        ]),
      );
    });

    it('resolves the driver through the dashboard rule and returns totals', async () => {
      const res = await service.listForDriver(owner, driverId.toString(), { page: 1, limit: 20 });
      expect(tripsService.resolveDashboardDriver).toHaveBeenCalledWith(owner, driverId.toString());
      expect(tripModel.find.mock.calls[0][0]).toEqual({ driver: driverId, decision: { $ne: null } });
      expect(res.data.summary).toEqual({ evaluated: 3, passed: 2, failed: 1, passRate: 66.7 });
      expect(res.data.pagination).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });
    });

    it('has a null pass rate when nothing is evaluated', async () => {
      tripModel.find.mockReturnValue(query([]));
      tripModel.countDocuments.mockReturnValue(query(0));
      tripModel.aggregate.mockReturnValue(query([]));
      const res = await service.listForDriver(owner, driverId.toString(), { page: 1, limit: 20 });
      expect(res.data.summary).toEqual({ evaluated: 0, passed: 0, failed: 0, passRate: null });
      expect(organizationModel.find).not.toHaveBeenCalled();
    });

    it('passes on the 404 for a driver outside the scope', async () => {
      tripsService.resolveDashboardDriver.mockRejectedValue(new NotFoundException('Driver not found'));
      await expect(service.listForDriver(owner, driverId.toString(), { page: 1, limit: 20 })).rejects.toThrow(NotFoundException);
    });
  });

  describe('toEvaluation', () => {
    it('meets the standard exactly at the threshold', () => {
      expect(toEvaluation(row({ score: 75 }) as never, 75).meetsStandard).toBe(true);
      expect(toEvaluation(row({ score: 74.9 }) as never, 75).meetsStandard).toBe(false);
    });

    it('is null while the trip has no score', () => {
      expect(toEvaluation(row({ score: null, status: TripStatus.PLANNED }) as never, 75).meetsStandard).toBeNull();
    });

    it('shapes the decision with the evaluator name, or null if the account is gone', () => {
      const withEvaluator = toEvaluation(
        row({ decision: { result: EvaluationResult.FAIL, notes: 'x', evaluator: { _id: evaluatorId, fullName: 'Mona' }, decidedAt } }) as never,
      );
      expect(withEvaluator.decision).toEqual({
        result: EvaluationResult.FAIL,
        notes: 'x',
        evaluator: { _id: evaluatorId.toString(), name: 'Mona' },
        decidedAt: decidedAt.toISOString(),
      });
      const orphan = toEvaluation(row({ decision: { result: EvaluationResult.PASS, notes: '', evaluator: null, decidedAt } }) as never);
      expect(orphan.decision?.evaluator).toBeNull();
    });

    it('falls back to the default threshold of 75', () => {
      expect(toEvaluation(row() as never).passThreshold).toBe(75);
    });
  });
});

import type { Viewer } from '@modules/access';
import { mongo, Types } from 'mongoose';
import { ClaimActivityKind, ClaimStatus } from '../models/claim.model';
import { ClaimsService } from './claims.service';

const query = <T>(value: T) => ({ exec: vi.fn().mockResolvedValue(value), sort: vi.fn().mockReturnThis() });

describe('ClaimsService', () => {
  const employee = { _id: new Types.ObjectId(), organization: new Types.ObjectId() } as unknown as Viewer;
  const policy = { number: 'P-1', startsOn: '2026-01-01', renewsOn: '2026-12-31' };
  const applicant = {
    _id: new Types.ObjectId(),
    organization: employee.organization,
    driver: new Types.ObjectId(),
    policy,
  };
  const accident = { occurredAt: new Date('2026-06-15T10:00:00Z'), severity: 'MINOR', location: 'Ring Road' };
  const save = vi.fn();
  /** Stands in for the Mongoose model: `new` keeps the fields, `save` answers what the test says. */
  const claims = Object.assign(
    vi.fn(function (this: object, fields: object) {
      Object.assign(this, fields, { save: () => save(fields) });
    }),
    { countDocuments: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
  );
  const records = {
    claims,
    applicants: { updateOne: vi.fn() },
    applicant: vi.fn(),
    claim: vi.fn(),
    describeClaims: vi.fn(async (found: unknown[]) => found),
    describeClaimDetail: vi.fn(async (found: unknown) => found),
  };
  const trips = { findAt: vi.fn() };
  const details = { eventsOf: vi.fn(), routeOf: vi.fn(), signalsOf: vi.fn() };
  const web = { describeOne: vi.fn() };
  const service = new ClaimsService(records as never, trips as never, details as never, web as never);
  const open = (fields: object = {}, policyOf: object | null = policy) =>
    service.open({ ...applicant, policy: policyOf } as never, { ...accident, ...fields } as never, employee);
  const duplicate = (keyPattern: object) =>
    Object.assign(new mongo.MongoServerError({ message: 'E11000' }), { code: 11000, keyPattern });

  beforeEach(() => {
    vi.clearAllMocks();
    claims.countDocuments.mockReturnValue(query(0));
    claims.updateOne.mockReturnValue(query(null));
    records.applicants.updateOne.mockReturnValue(query(null));
    trips.findAt.mockResolvedValue(null);
    save.mockImplementation(async (fields: object) => fields);
  });

  it.each([
    ['without a policy', {}, null],
    ['before the policy starts', { occurredAt: new Date('2025-12-31T10:00:00Z') }, policy],
    ['after it renews', { occurredAt: new Date('2027-01-01T10:00:00Z') }, policy],
  ])('refuses an accident %s', async (_, fields, policyOf) => {
    await expect(open(fields, policyOf)).rejects.toMatchObject({
      response: { messageKey: 'insurance.errors.notCovered' },
    });
    expect(save).not.toHaveBeenCalled();
  });

  // 22:30 UTC on 31 December 2025 is already 1 January in Egypt
  it('uses the day in Egypt for the first insured day', async () => {
    await expect(open({ occurredAt: new Date('2025-12-31T22:30:00Z') })).resolves.toBeDefined();
  });

  it('attaches the trip recorded at that moment as evidence', async () => {
    const trip = new Types.ObjectId();
    trips.findAt.mockResolvedValue(trip);
    await expect(open()).resolves.toMatchObject({ trip, policyNumber: 'P-1' });
    expect(trips.findAt).toHaveBeenCalledWith(applicant.driver, accident.occurredAt);
  });

  it('takes the next number when another claim took this one', async () => {
    save.mockRejectedValueOnce(duplicate({ organization: 1, reference: 1 }));
    await expect(open()).resolves.toMatchObject({ reference: expect.stringMatching(/^CL-\d{4}-0002$/) });
  });

  it('refuses the same accident twice', async () => {
    save.mockRejectedValueOnce(duplicate({ driver: 1, occurredAt: 1 }));
    await expect(open()).rejects.toMatchObject({ response: { messageKey: 'insurance.errors.alreadyReported' } });
  });

  it('closes only an open claim, and clears the finding when it is reopened', async () => {
    const id = new Types.ObjectId();
    claims.findOneAndUpdate.mockReturnValueOnce(query(null));
    await expect(service.close(employee, id, { finding: 'AT_FAULT', note: 'Seen' } as never)).rejects.toMatchObject({
      response: { messageKey: 'insurance.errors.claimClosed' },
    });
    claims.findOneAndUpdate.mockReturnValueOnce(query({ _id: id }));
    await service.reopen(employee, id, { note: 'New photos' } as never);
    expect(claims.findOneAndUpdate).toHaveBeenLastCalledWith(
      { _id: id, status: ClaimStatus.CLOSED },
      expect.objectContaining({ $set: { status: ClaimStatus.OPEN, finding: null, closedAt: null, closedBy: null } }),
      expect.anything(),
    );
  });

  describe('evidence', () => {
    const trip = new Types.ObjectId();
    const viewed = (by: Types.ObjectId, at: Date) => ({ kind: ClaimActivityKind.EVIDENCE_VIEWED, by, at });

    it('answers 404 when nothing was recorded', async () => {
      records.claim.mockResolvedValue({ trip: null, activity: [] });
      await expect(service.evidence(employee, new Types.ObjectId())).rejects.toMatchObject({ status: 404 });
    });

    it('writes down who looked, once per person and day', async () => {
      records.claim.mockResolvedValue({ trip, activity: [viewed(new Types.ObjectId(), new Date())] });
      await service.evidence(employee, new Types.ObjectId());
      expect(claims.updateOne).toHaveBeenCalledTimes(1);

      records.claim.mockResolvedValue({ trip, activity: [viewed(employee._id, new Date())] });
      await service.evidence(employee, new Types.ObjectId());
      expect(claims.updateOne).toHaveBeenCalledTimes(1);
    });
  });
});

import { UserStatus } from '@common/enums';
import { egyptDay } from '@common/types';
import type { Viewer } from '@modules/access';
import { mongo, Types } from 'mongoose';
import { ApplicantStage } from '../models/applicant.model';
import { AssessmentKind, AssessmentStatus } from '../models/assessment.model';
import { ApplicantsService } from './applicants.service';

const query = <T>(value: T) => ({ exec: vi.fn().mockResolvedValue(value) });
const day = (offset: number) => egyptDay(new Date(Date.now() + offset * 24 * 60 * 60 * 1000));
const key = (messageKey: string) => ({ response: { messageKey } });

describe('ApplicantsService', () => {
  const id = new Types.ObjectId();
  const employee = { _id: new Types.ObjectId(), organization: new Types.ObjectId() } as unknown as Viewer;
  const driver = new Types.ObjectId();
  const quote = { reference: 'Q-1', premium: 8500, currency: 'EGP', validUntil: day(30) };
  const records = {
    applicants: { findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
    assessments: { find: vi.fn(), updateMany: vi.fn(), exists: vi.fn() },
    applicant: vi.fn(),
    assessmentsOf: vi.fn(),
    describeApplicant: vi.fn(async (found: unknown) => found),
  };
  const trips = { detachUnfinished: vi.fn() };
  const auth = { deactivateUser: vi.fn(), resendInvitation: vi.fn() };
  const users = { findById: vi.fn() };
  const transactions = { run: (action: () => Promise<unknown>) => action() };
  const service = new ApplicantsService(
    records as never,
    trips as never,
    auth as never,
    users as never,
    {} as never,
    transactions as never,
  );
  const at = (stage: ApplicantStage, fields: object = {}) =>
    records.applicant.mockResolvedValue({ _id: id, stage, driver, ...fields });
  const decide = (fields: object) =>
    service.decide(employee, id, { outcome: 'QUOTE', note: '', quote, ...fields } as never);
  const policy = (fields: object = {}) =>
    service.issuePolicy(employee, id, { number: 'P-1', startsOn: day(0), renewsOn: day(365), ...fields } as never);

  beforeEach(() => {
    vi.clearAllMocks();
    records.applicants.findOneAndUpdate.mockReturnValue(query({ _id: id }));
    records.applicants.updateOne.mockReturnValue(query(null));
    records.assessments.find.mockReturnValue(query([]));
    records.assessments.updateMany.mockReturnValue(query(null));
    records.assessmentsOf.mockResolvedValue([]);
  });

  describe('decide', () => {
    it.each([
      ['a refusal without a reason', { outcome: 'DECLINE', note: 'no', quote: null }, 'insurance.errors.reason'],
      ['a quote without a price', { quote: null }, 'insurance.errors.premium'],
      ['a quote that has already lapsed', { quote: { ...quote, validUntil: day(-1) } }, 'insurance.errors.validUntil'],
    ])('refuses %s', async (_, fields, messageKey) => {
      at(ApplicantStage.UNDER_REVIEW);
      await expect(decide(fields)).rejects.toMatchObject(key(messageKey));
      expect(records.applicants.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('accepts a quote that is valid until today', async () => {
      at(ApplicantStage.UNDER_REVIEW);
      await expect(decide({ quote: { ...quote, validUntil: day(0) } })).resolves.toBeDefined();
    });

    it('removes the old quote when the insurer declines after all', async () => {
      at(ApplicantStage.QUOTED);
      await decide({ outcome: 'DECLINE', note: 'Too many speeding events', quote: null });
      expect(records.applicants.findOneAndUpdate.mock.calls[0][1].$set).toMatchObject({
        stage: ApplicantStage.DECLINED,
        quote: null,
      });
    });

    it('prices an insured client again only after a finished renewal', async () => {
      at(ApplicantStage.INSURED);
      await expect(decide({})).rejects.toMatchObject(key('insurance.errors.stage'));
      records.assessmentsOf.mockResolvedValue([
        { _id: id, kind: AssessmentKind.RENEWAL, status: AssessmentStatus.COMPLETED },
      ]);
      await expect(decide({})).resolves.toBeDefined();
    });

    it('loses to a colleague who decided a moment earlier', async () => {
      at(ApplicantStage.UNDER_REVIEW);
      records.applicants.findOneAndUpdate.mockReturnValue(query(null));
      await expect(decide({})).rejects.toMatchObject(key('insurance.errors.stage'));
    });
  });

  describe('issuePolicy', () => {
    it.each([
      ['without a quote', ApplicantStage.UNDER_REVIEW, {}, {}, 'insurance.errors.stage'],
      [
        'on a lapsed quote',
        ApplicantStage.QUOTED,
        { quote: { ...quote, validUntil: day(-1) } },
        {},
        'insurance.errors.quoteExpired',
      ],
      [
        'that ends the day it starts',
        ApplicantStage.QUOTED,
        { quote },
        { renewsOn: day(0) },
        'insurance.errors.policyDates',
      ],
      [
        'for more than two years',
        ApplicantStage.QUOTED,
        { quote },
        { renewsOn: day(740) },
        'insurance.errors.policyDates',
      ],
    ])('refuses one %s', async (_, stage, fields, dates, messageKey) => {
      at(stage, fields);
      await expect(policy(dates)).rejects.toMatchObject(key(messageKey));
    });

    it('explains that the policy number is taken', async () => {
      at(ApplicantStage.QUOTED, { quote });
      const taken = Object.assign(new mongo.MongoServerError({ message: 'E11000' }), { code: 11000 });
      records.applicants.findOneAndUpdate.mockReturnValue({ exec: vi.fn().mockRejectedValue(taken) });
      await expect(policy()).rejects.toMatchObject(key('insurance.errors.policyTaken'));
    });
  });

  it('renews only when the client is not already driving', async () => {
    at(ApplicantStage.INSURED);
    records.assessments.exists.mockResolvedValue({ _id: id });
    await expect(service.renew(employee, id)).rejects.toMatchObject(key('insurance.errors.assessmentRunning'));
  });

  it.each([
    [UserStatus.WAITING_FOR_ACTIVATION, 1],
    [UserStatus.ACTIVE, 0],
  ])('withdrawing cuts off a running trip; a client who is %s is deactivated %i times', async (status, times) => {
    at(ApplicantStage.RECORDING);
    const running = new Types.ObjectId();
    records.assessments.find.mockReturnValue(query([{ _id: running }]));
    users.findById.mockResolvedValue({ status });
    await service.withdraw(employee, id, { note: '' } as never);
    expect(trips.detachUnfinished).toHaveBeenCalledWith([running]);
    expect(auth.deactivateUser).toHaveBeenCalledTimes(times);
  });
});

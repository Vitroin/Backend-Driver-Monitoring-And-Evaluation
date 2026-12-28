import { UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { ClaimStatus } from '../claims/claim.model';
import { ClaimsService } from '../claims/claims.service';

describe('ClaimsService', () => {
  const [organization, claimId] = Array.from({ length: 2 }, () => new Types.ObjectId());
  const employee = { _id: new Types.ObjectId(), role: UserRole.INSURANCE_ANALYST, organization };
  const claim = {
    _id: claimId,
    driver: null,
    client: null,
    occurredAt: new Date(),
    evidence: [],
    notes: [],
    status: ClaimStatus.OPEN,
    decisionReason: null as string | null,
    decidedAt: null,
    createdAt: new Date(),
  };

  const claims = { findOneWithNames: vi.fn(), updateOne: vi.fn(), countByStatus: vi.fn() };
  const service = new ClaimsService(claims as never, { createLink: () => 'https://link' } as never);

  beforeEach(() => {
    vi.resetAllMocks();
    claims.findOneWithNames.mockResolvedValue(claim);
    claims.updateOne.mockResolvedValue(claim);
  });

  it('counts the claims of every status, with zeros', async () => {
    claims.countByStatus.mockResolvedValue(new Map([[ClaimStatus.OPEN, 4]]));
    expect(await service.count(employee)).toEqual({ total: 4, byStatus: { open: 4, accepted: 0, rejected: 0 } });
    expect(claims.countByStatus).toHaveBeenCalledWith(organization);
  });

  it('decides an open claim once', async () => {
    const dto = { status: ClaimStatus.ACCEPTED as const, reason: 'The video is clear' };
    await service.decide(employee, claimId, dto);
    expect(claims.updateOne).toHaveBeenCalledWith(
      { _id: claimId, status: ClaimStatus.OPEN },
      { $set: expect.objectContaining({ status: ClaimStatus.ACCEPTED, decisionReason: dto.reason, decidedBy: employee._id }) },
    );

    claims.updateOne.mockResolvedValue(null); // another employee was faster
    await expect(service.decide(employee, claimId, dto)).rejects.toMatchObject({ status: 409 });
  });

  it('keeps the old decision as a note when reopening', async () => {
    await expect(service.reopen(employee, claimId, { text: 'New video' })).rejects.toMatchObject({ status: 409 });

    claims.findOneWithNames.mockResolvedValue({ ...claim, status: ClaimStatus.REJECTED, decisionReason: 'No proof' });
    await service.reopen(employee, claimId, { text: 'New video' });
    expect(claims.updateOne).toHaveBeenCalledWith(
      { _id: claimId, status: ClaimStatus.REJECTED },
      expect.objectContaining({
        $push: { notes: expect.objectContaining({ text: 'Reopened: New video (it was rejected: No proof)' }) },
      }),
    );
  });

  it("is a 404 for another company's claim", async () => {
    claims.findOneWithNames.mockResolvedValue(null);
    await expect(service.get(employee, claimId)).rejects.toMatchObject({ status: 404 });
    expect(claims.findOneWithNames).toHaveBeenCalledWith({ _id: claimId, organization });
  });
});

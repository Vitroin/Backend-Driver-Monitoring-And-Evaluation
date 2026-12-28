import { UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { ClaimStatus } from '../claims/claim.model';
import { reportClaimSchema } from '../claims/dtos';
import { MyClaimsService } from '../claims/my-claims.service';
import { ClientStatus } from '../clients/client.model';

describe('MyClaimsService', () => {
  const [organization, driverId, clientId, claimId] = Array.from({ length: 4 }, () => new Types.ObjectId());
  const driver = { _id: driverId, role: UserRole.DRIVER, organization };
  const insured = {
    _id: clientId,
    organization,
    status: ClientStatus.INSURED,
    insuredFrom: '2026-12-01',
    insuredUntil: '2027-11-30',
  };
  const accident = { occurredAt: new Date('2026-12-10T12:00:00Z'), place: 'Ring Road', description: 'Hit from behind' };
  const claim = { _id: claimId, ...accident, evidence: [], status: ClaimStatus.OPEN, decidedAt: null, createdAt: new Date() };
  const file = { publicId: `claim-${claimId}-video-1`, version: 1, format: 'mp4' as const, signature: 'ok', note: null };

  const claims = { create: vi.fn(), findOne: vi.fn(), updateOne: vi.fn() };
  const clients = { findOne: vi.fn() };
  const uploads = { createPermit: vi.fn(), isUploaded: vi.fn(), createLink: () => 'https://link' };
  const service = new MyClaimsService(claims as never, clients as never, uploads as never);

  beforeEach(() => {
    vi.resetAllMocks();
    clients.findOne.mockResolvedValue(insured);
    claims.create.mockResolvedValue(claim);
    claims.findOne.mockResolvedValue(claim);
    claims.updateOne.mockResolvedValue(claim);
    uploads.isUploaded.mockReturnValue(true);
  });

  it('reports an accident without any evidence', async () => {
    const { data } = await service.report(driver, accident);
    expect(claims.create).toHaveBeenCalledWith({ organization, client: clientId, driver: driverId, ...accident });
    expect(data).toMatchObject({ evidence: [], status: ClaimStatus.OPEN });
  });

  it('accepts only accidents on an insured day, in Egypt time', async () => {
    const at = (occurredAt: string) => service.report(driver, { ...accident, occurredAt: new Date(occurredAt) });
    await expect(at('2026-11-30T21:30:00Z')).rejects.toMatchObject({ status: 422 }); // still 30 November in Egypt
    await expect(at('2026-11-30T22:30:00Z')).resolves.toBeDefined(); // already 1 December
    await expect(at('2027-11-30T22:30:00Z')).rejects.toMatchObject({ status: 422 });
    expect(reportClaimSchema.safeParse({ ...accident, occurredAt: '2999-01-01T00:00:00Z' }).success).toBe(false);
  });

  it('is only for insured clients', async () => {
    clients.findOne.mockResolvedValue({ ...insured, status: ClientStatus.OFFERED });
    await expect(service.report(driver, accident)).rejects.toMatchObject({ status: 409 });
    clients.findOne.mockResolvedValue(null);
    await expect(service.report(driver, accident)).rejects.toMatchObject({ status: 404 });
  });

  it('attaches an uploaded file', async () => {
    await service.addEvidence(driver, claimId, file);
    expect(claims.findOne).toHaveBeenCalledWith({ _id: claimId, driver: driverId });
    expect(claims.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: claimId, status: ClaimStatus.OPEN }),
      { $push: { evidence: expect.objectContaining({ publicId: file.publicId, kind: 'video' }) } },
    );
  });

  it("refuses a file made up by the client, or uploaded for another claim", async () => {
    await expect(
      service.addEvidence(driver, claimId, { ...file, publicId: `claim-${clientId}-video-1` }),
    ).rejects.toMatchObject({ status: 422 });
    uploads.isUploaded.mockReturnValue(false);
    await expect(service.addEvidence(driver, claimId, file)).rejects.toMatchObject({ status: 422 });
    expect(claims.updateOne).not.toHaveBeenCalled();
  });

  it('gives no upload permit once the claim is decided', async () => {
    claims.findOne.mockResolvedValue({ ...claim, status: ClaimStatus.REJECTED });
    await expect(service.createEvidencePermit(driver, claimId, { kind: 'image' })).rejects.toMatchObject({ status: 409 });
    expect(uploads.createPermit).not.toHaveBeenCalled();
  });
});

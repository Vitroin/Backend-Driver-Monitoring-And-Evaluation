import type { DataResponseDto } from '@common';
import { UploadsService } from '@Core/uploads/uploads.service';
import type { Viewer } from '@modules/access';
import { requireOrganization } from '@modules/organizations/require-organization';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types, type UpdateQuery } from 'mongoose';
import { toStatusCounts } from '../status-counts';
import { ClaimStatus, type Claim } from './claim.model';
import { type ClaimCountsDto, type ClaimDto, type ClaimsPageDto, toClaimForStaff } from './claim.response';
import { ClaimsRepository, type ClaimRow } from './claims.repository';
import type { ClaimNoteDto, ClaimsQueryDto, DecideClaimDto } from './dtos';

/** The insurer's side of claims. Limited to the employee's own company: other claims are a 404. */
@Injectable()
export class ClaimsService {
  constructor(
    private readonly claimsRepository: ClaimsRepository,
    private readonly uploads: UploadsService,
  ) {}

  /** One page, newest first. */
  async list(employee: Viewer, { status, page, limit }: ClaimsQueryDto): Promise<DataResponseDto<ClaimsPageDto>> {
    const filter = { organization: requireOrganization(employee.organization), ...(status && { status }) }; // Conditional Object Property Spreading
    
    const [rows, total] = await Promise.all([
      this.claimsRepository.findWithNames(filter, page, limit),
      this.claimsRepository.count(filter),
    ]);
    return {
      message: 'Claims',
      data: {
        claims: rows.map((claim) => toClaimForStaff(claim, this.uploads)),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }

  async get(employee: Viewer, claimId: Types.ObjectId): Promise<DataResponseDto<ClaimDto>> {
    return { message: 'Claim', data: toClaimForStaff(await this.findOwn(employee, claimId), this.uploads) };
  }

  /** For the overview: how many claims the company has, by status. */
  async count(employee: Viewer): Promise<ClaimCountsDto> {
    const organization = requireOrganization(employee.organization);
    return toStatusCounts(ClaimStatus, await this.claimsRepository.countByStatus(organization));
  }

  /** Allowed at any time, also after the decision. */
  async addNote(employee: Viewer, claimId: Types.ObjectId, { text }: ClaimNoteDto): Promise<DataResponseDto<ClaimDto>> {
    const claim = await this.findOwn(employee, claimId);
    await this.change(claim, { $push: { notes: noteBy(employee, text) } });
    return { ...(await this.get(employee, claimId)), message: 'Note added' };
  }

  async decide(employee: Viewer, claimId: Types.ObjectId, dto: DecideClaimDto): Promise<DataResponseDto<ClaimDto>> {
    const claim = await this.findOwn(employee, claimId);
    if (claim.status !== ClaimStatus.OPEN) throw new ConflictException(`This claim is already ${claim.status}`);
    await this.change(claim, {
      $set: { status: dto.status, decisionReason: dto.reason, decidedBy: employee._id, decidedAt: new Date() },
    });
    return { ...(await this.get(employee, claimId)), message: `Claim ${dto.status}` };
  }

  /** Back to open, so the client can add evidence again. The old decision is kept as a note. */
  async reopen(employee: Viewer, claimId: Types.ObjectId, { text }: ClaimNoteDto): Promise<DataResponseDto<ClaimDto>> {
    const claim = await this.findOwn(employee, claimId);
    if (claim.status === ClaimStatus.OPEN) throw new ConflictException('This claim is already open');
    await this.change(claim, {
      $set: { status: ClaimStatus.OPEN, decisionReason: null, decidedBy: null, decidedAt: null },
      $push: { notes: noteBy(employee, `Reopened: ${text} (it was ${claim.status}: ${claim.decisionReason})`) },
    });
    return { ...(await this.get(employee, claimId)), message: 'Claim reopened' };
  }

  private async change({ _id, status }: ClaimRow, update: UpdateQuery<Claim>) {
    // The status is part of the filter, so two employees can't decide the same claim at the same moment
    const changed = await this.claimsRepository.updateOne({ _id, status }, update);
    if (!changed) throw new ConflictException('Someone else just changed this claim. Please read it again');
  }

  private async findOwn(employee: Viewer, _id: Types.ObjectId): Promise<ClaimRow> {
    const organization = requireOrganization(employee.organization);
    const claim = await this.claimsRepository.findOneWithNames({ _id, organization });
    if (!claim) throw new NotFoundException('Claim not found');
    return claim;
  }
}

const noteBy = (employee: Viewer, text: string) => ({ author: employee._id, text, writtenAt: new Date() });

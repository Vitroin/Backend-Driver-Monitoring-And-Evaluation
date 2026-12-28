import type { DataResponseDto } from '@common';
import { egyptDay } from '@common/types';
import { type FileKind, UploadsService } from '@Core/uploads/uploads.service';
import type { Viewer } from '@modules/access';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ClientStatus } from '../clients/client.model';
import { ClientsRepository } from '../clients/clients.repository';
import { ClaimStatus, MAX_EVIDENCE } from './claim.model';
import { type MyClaimDto, toClaimForClient } from './claim.response';
import { ClaimsRepository } from './claims.repository';
import type { AddEvidenceDto, EvidencePermitDto, ReportClaimDto } from './dtos';

/** An insured client's own claims. */
@Injectable()
export class MyClaimsService {
  constructor(
    private readonly claimsRepository: ClaimsRepository,
    private readonly clientsRepository: ClientsRepository,
    private readonly uploads: UploadsService,
  ) {}

  /** The accident must be on a day the client was insured. */
  async report(driver: Viewer, dto: ReportClaimDto): Promise<DataResponseDto<MyClaimDto>> {
    const client = await this.clientsRepository.findOne({ driver: driver._id });
    if (!client) throw new NotFoundException('You have no insurance application');
    if (client.status !== ClientStatus.INSURED) throw new ConflictException('You are not insured');

    const { insuredFrom, insuredUntil, organization } = client;
    const day = egyptDay(dto.occurredAt);
    if (day < insuredFrom! || day > insuredUntil!) {
      throw new UnprocessableEntityException(`You are insured from ${insuredFrom} to ${insuredUntil}`);
    }

    try {
      const claim = await this.claimsRepository.create({
        organization,
        client: client._id,
        driver: driver._id,
        ...dto,
      });
      return {
        message: 'Claim sent. You can add photos or videos to support it',
        data: toClaimForClient(claim, this.uploads),
      };
    } catch (error) {
      // The unique index refused a second claim for the same moment
      if (!(error instanceof mongo.MongoServerError) || !error.keyPattern?.occurredAt) throw error;
      throw new ConflictException('You already reported this accident');
    }
  }

  /** Newest accident first. */
  async list(driver: Viewer): Promise<DataResponseDto<MyClaimDto[]>> {
    const claims = await this.claimsRepository.find({ driver: driver._id }, undefined, { sort: { occurredAt: -1 } });
    return { message: 'My claims', data: claims.map((claim) => toClaimForClient(claim, this.uploads)) };
  }

  /** Step 1 of adding evidence: permission to upload one photo or video. Step 2 is addEvidence. */
  async createEvidencePermit(driver: Viewer, claimId: Types.ObjectId, { kind }: EvidencePermitDto) {
    const { status, evidence } = await this.findMine(driver, claimId);
    if (status !== ClaimStatus.OPEN) throw new ConflictException('This claim is already decided');
    if (evidence.length >= MAX_EVIDENCE) throw new ConflictException(`A claim has at most ${MAX_EVIDENCE} files`);
    return {
      message: 'Upload the file, then send the answer you get',
      data: this.uploads.createPermit(`${evidenceName(claimId, kind)}${randomUUID()}`, kind),
    };
  }

  /** Step 2: the file is on Cloudinary, so attach it to the claim. */
  async addEvidence(
    driver: Viewer,
    claimId: Types.ObjectId,
    { publicId, version, signature, format, note }: AddEvidenceDto,
  ): Promise<DataResponseDto<MyClaimDto>> {
    await this.findMine(driver, claimId);
    const kind = (['image', 'video'] as const).find((k) => publicId.startsWith(evidenceName(claimId, k)));
    if (!kind || !this.uploads.isUploaded({ publicId, version, signature })) {
      throw new UnprocessableEntityException('This file was not uploaded for this claim');
    }

    // All in the filter, so a decision or another upload at the same moment can't slip in between
    const claim = await this.claimsRepository.updateOne(
      {
        _id: claimId,
        status: ClaimStatus.OPEN,
        'evidence.publicId': { $ne: publicId },
        [`evidence.${MAX_EVIDENCE - 1}`]: { $exists: false },
      },
      { $push: { evidence: { publicId, kind, format, note, addedAt: new Date() } } },
    );
    if (!claim) throw new ConflictException('The claim is decided or full, or it already has this file');
    return { message: 'Evidence added', data: toClaimForClient(claim, this.uploads) };
  }

  private async findMine(driver: Viewer, _id: Types.ObjectId) {
    const claim = await this.claimsRepository.findOne({ _id, driver: driver._id });
    if (!claim) throw new NotFoundException('Claim not found');
    return claim;
  }
}

/** How a claim's files are named, so a file uploaded for one claim can't be added to another. */
const evidenceName = (claimId: Types.ObjectId, kind: FileKind) => `claim-${claimId.toString()}-${kind}-`;

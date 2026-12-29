import type { DataResponseDto, MessageResponseDto } from '@common';
import type { Viewer } from '@modules/access';
import { requireOrganization } from '@modules/organizations/require-organization';
import { UsersService } from '@modules/users/users.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { ConsentStatus } from './consent.model';
import { ConsentsRepository } from './consents.repository';

// After a refusal, the insurer's requests are ignored for this long
const DAYS_BEFORE_ASKING_AGAIN = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** An insurance company asks to see a driver's scores; the driver accepts, refuses, or cancels later. */
@Injectable()
export class ConsentsService {
  constructor(
    private readonly consentsRepository: ConsentsRepository,
    private readonly usersService: UsersService,
  ) {}

  /**
   * An insurer asks the driver with this email. The answer is always the same, so the insurer can't find out who
   * has a Sahi account. One person can drive for several organizations: each of their accounts gets the request.
   */
  async request(employee: Viewer, email: string): Promise<MessageResponseDto> {
    const insurer = requireOrganization(employee.organization);
    const accounts = await this.usersService.findDriversByEmail(email);
    for (const { _id, organization } of accounts) {
      // The insurer's own drivers give their consent when they apply, not here
      if (!organization.equals(insurer)) await this.askDriver(_id, insurer, employee._id);
    }
    return { message: "If this driver exists, they'll see your request" };
  }

  /** Whom the driver shares their scores with, and with whom they stopped. Newest first. */
  async list(driver: Viewer) {
    return (await this.consentsRepository.findOfDriver(driver._id)).filter(({ acceptedAt }) => acceptedAt).map(toDto);
  }

  /** The drivers who share their scores with this insurer now. */
  findActive(insurer: Types.ObjectId) {
    return this.consentsRepository.find({ organization: insurer, status: ConsentStatus.ACTIVE });
  }

  async accept(driver: Viewer, id: Types.ObjectId): Promise<MessageResponseDto> {
    await this.change(driver, id, ConsentStatus.PENDING, { status: ConsentStatus.ACTIVE, acceptedAt: new Date() });
    return { message: 'This company can now see your scores' };
  }

  async refuse(driver: Viewer, id: Types.ObjectId): Promise<MessageResponseDto> {
    await this.change(driver, id, ConsentStatus.PENDING, { status: ConsentStatus.REFUSED, endedAt: new Date() });
    return { message: 'Request refused' };
  }

  async cancel(driver: Viewer, id: Types.ObjectId) {
    await this.change(driver, id, ConsentStatus.ACTIVE, { status: ConsentStatus.CANCELLED, endedAt: new Date() });
    return (await this.list(driver)).find(({ _id }) => _id === id.toString());
  }

  /** Creates the request, unless one is already open or the driver refused this insurer recently. */
  private async askDriver(driver: Types.ObjectId, insurer: Types.ObjectId, requestedBy: Types.ObjectId) {
    const refusedRecently = await this.consentsRepository.exists({
      driver,
      organization: insurer,
      status: ConsentStatus.REFUSED,
      endedAt: { $gt: new Date(Date.now() - DAYS_BEFORE_ASKING_AGAIN * DAY_MS) },
    });
    if (refusedRecently) return;

    try {
      await this.consentsRepository.create({ driver, organization: insurer, requestedBy });
    } catch (error) {
      // 11000: this insurer already has a pending or active consent with this driver, so there is nothing to do
      if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
    }
  }

  /** Changes one of the driver's own consents, only if it still has the expected status. */
  private async change(
    driver: Viewer,
    _id: Types.ObjectId,
    from: ConsentStatus,
    fields: { status: ConsentStatus; acceptedAt?: Date; endedAt?: Date },
  ) {
    const consent = await this.consentsRepository.updateOne(
      { _id, driver: driver._id, status: from },
      { $set: fields },
    );
    if (!consent) throw new NotFoundException(`No ${from} consent with this id`);
  }
}

type ConsentRow = Awaited<ReturnType<ConsentsRepository['findOfDriver']>>[number];

/** The web app's ConsentDto. */
const toDto = ({ _id, driver, organization, acceptedAt, endedAt }: ConsentRow) => ({
  _id: _id.toString(),
  driverId: driver.toString(),
  organization: { _id: organization?._id.toString() ?? '', name: organization?.name ?? '—' },
  scopes: ['scores'],
  grantedAt: acceptedAt!.toISOString(),
  revokedAt: endedAt?.toISOString() ?? null,
});

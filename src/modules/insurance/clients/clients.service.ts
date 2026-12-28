import type { DataResponseDto, MessageResponseDto } from '@common';
import { UserRole } from '@common/enums';
import { egyptDay } from '@common/types';
import type { Viewer } from '@modules/access';
import { AuthService } from '@modules/auth/auth.service';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '@shared/modules/transactions/transactions.service';
import { Types } from 'mongoose';
import { ProgressService } from '../progress/progress.service';
import type { TripCountsDto } from '../progress/trip-state';
import { toStatusCounts } from '../status-counts';
import { ClientStatus, type InsuranceClient } from './client.model';
import type { ClientCountsDto, ClientDto, ClientsPageDto } from './client.response';
import { ClientsRepository, type ClientRow } from './clients.repository';
import type { ClientsQueryDto, DeclineDto, OfferDto, RegisterClientDto, UpdateClientDto } from './dtos';

/** An insurance company's clients. Everything is limited to the employee's own company: other clients are a 404. */
@Injectable()
export class ClientsService {
  constructor(
    private readonly clientsRepository: ClientsRepository,
    private readonly authService: AuthService,
    private readonly organizationsService: OrganizationsService,
    private readonly transactions: TransactionService,
    private readonly progressService: ProgressService,
  ) {}

  /** Creates the client's account, emails them the setup link and saves what the insurer asks for. All or nothing. */
  async register(employee: Viewer, { name, email, ...terms }: RegisterClientDto): Promise<DataResponseDto<ClientDto>> {
    const organization = requireOrganization(employee.organization);
    const client = await this.transactions.run(async () => {
      const driver = await this.authService.inviteUser({
        fullName: name,
        email,
        role: UserRole.DRIVER,
        organization: organization.toString(),
      });
      return this.clientsRepository.create({ organization, driver: driver._id, ...terms });
    });
    return { message: 'Client registered', data: await this.findOwn(employee, client._id) };
  }

  /** One page of the company's clients, newest first. */
  async list(employee: Viewer, { status, page, limit }: ClientsQueryDto): Promise<DataResponseDto<ClientsPageDto>> {
    const organization = requireOrganization(employee.organization);
    await this.progressService.moveFinishedToReview({ organization });

    const filter = { organization, ...(status && { status }) };
    const [rows, total] = await Promise.all([
      this.clientsRepository.findWithAccount(filter, page, limit),
      this.clientsRepository.count(filter),
    ]);
    const tripCounts = await this.progressService.countTrips(rows);
    return {
      message: 'Clients',
      data: {
        clients: rows.map((client) => toResponse(client, tripCounts.get(client._id.toString())!)),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }

  async get(employee: Viewer, clientId: Types.ObjectId): Promise<DataResponseDto<ClientDto>> {
    return { message: 'Client', data: await this.findOwn(employee, clientId) };
  }

  /** For the overview: how many clients the company has, by status. */
  async count(employee: Viewer): Promise<ClientCountsDto> {
    const organization = requireOrganization(employee.organization);
    await this.progressService.moveFinishedToReview({ organization });
    const today = egyptDay(new Date());
    const [counts, activePolicies] = await Promise.all([
      this.clientsRepository.countByStatus(organization),
      this.clientsRepository.count({ organization, status: ClientStatus.INSURED, insuredUntil: { $gte: today } }),
    ]);
    return { ...toStatusCounts(ClientStatus, counts), activePolicies };
  }

  /** Corrects the car or the trips asked for. Only before the client answers: they accept exactly these terms. */
  async update(employee: Viewer, clientId: Types.ObjectId, dto: UpdateClientDto): Promise<DataResponseDto<ClientDto>> {
    await this.change(employee, clientId, [ClientStatus.INVITED], dto);
    return { message: 'Client updated', data: await this.findOwn(employee, clientId) };
  }

  /** Emails a new setup link to a client who hasn't set their password yet. */
  async resendInvitation(employee: Viewer, clientId: Types.ObjectId): Promise<MessageResponseDto> {
    const { driver, status } = await this.findOwn(employee, clientId);
    if (!driver || status !== ClientStatus.INVITED) throw new ConflictException('This client is no longer invited');
    return this.organizationsService.resendDriverInvitation(employee.organization!, new Types.ObjectId(driver._id));
  }

  /** Offers the insurer's own price, or corrects it before the client answers: they accept exactly this price. */
  async offer(employee: Viewer, clientId: Types.ObjectId, dto: OfferDto): Promise<DataResponseDto<ClientDto>> {
    await this.change(employee, clientId, [ClientStatus.UNDER_REVIEW, ClientStatus.OFFERED], {
      status: ClientStatus.OFFERED,
      yearlyPriceEgp: dto.yearlyPriceEgp,
      decidedBy: employee._id,
    });
    return { message: 'Price offered to the client', data: await this.findOwn(employee, clientId) };
  }

  /** Decides not to insure the client. This is final. */
  async decline(employee: Viewer, clientId: Types.ObjectId, { reason }: DeclineDto): Promise<DataResponseDto<ClientDto>> {
    await this.change(employee, clientId, [ClientStatus.UNDER_REVIEW], {
      status: ClientStatus.DECLINED,
      declineReason: reason,
      decidedBy: employee._id,
    });
    return { message: 'Client declined', data: await this.findOwn(employee, clientId) };
  }

  /**
   * Stops the application, until the client is insured or declined. A client who never accepted also loses the
   * account, so the emailed link stops working; one who accepted keeps it, to see their own trips.
   */
  async withdraw(employee: Viewer, clientId: Types.ObjectId): Promise<MessageResponseDto> {
    await this.transactions.run(async () => {
      const open = [ClientStatus.INVITED, ClientStatus.IN_PROGRESS, ClientStatus.UNDER_REVIEW, ClientStatus.OFFERED];
      const { driver, acceptedAt } = await this.change(employee, clientId, open, { status: ClientStatus.WITHDRAWN });
      if (!acceptedAt) await this.authService.deactivateUser(driver.toString(), employee._id.toString());
    });
    return { message: 'Application withdrawn' };
  }

  /** Changes one of the company's clients, only while they have one of these statuses; otherwise a 404 or a 409. */
  private async change(
    employee: Viewer,
    clientId: Types.ObjectId,
    from: ClientStatus[],
    fields: Partial<InsuranceClient>,
  ) {
    const { status } = await this.findOwn(employee, clientId);
    // The status is part of the filter, so the client can't accept or stop while this changes
    const client = await this.clientsRepository.updateOne({ _id: clientId, status: { $in: from } }, { $set: fields });
    if (!client) throw new ConflictException(`Not possible: this application is ${status}`);
    return client;
  }

  /**  Finds a client of the employee's company, moving them to under review if they finished their trips. A 404 if not found.*/
  private async findOwn(employee: Viewer, _id: Types.ObjectId): Promise<ClientDto> {
    const organization = requireOrganization(employee.organization);
    await this.progressService.moveFinishedToReview({ _id, organization });
    const client = await this.clientsRepository.findOneWithAccount({ _id, organization });
    if (!client) throw new NotFoundException('Client not found');
    const tripCounts = await this.progressService.countTrips([client]);
    return toResponse(client, tripCounts.get(client._id.toString())!);
  }
}

function toResponse(client: ClientRow, tripCounts: TripCountsDto): ClientDto {
  const { _id, driver, car, requiredTrips, minTripKm, status, acceptedAt, createdAt } = client;
  const { yearlyPriceEgp, declineReason, insuredFrom, insuredUntil } = client;
  return {
    _id: _id.toString(),
    driver: driver && { _id: driver._id.toString(), name: driver.fullName, email: driver.email, status: driver.status },
    car,
    requiredTrips,
    minTripKm,
    tripCounts,
    status,
    acceptedAt: acceptedAt?.toISOString() ?? null,
    yearlyPriceEgp,
    declineReason,
    insuredFrom,
    insuredUntil,
    createdAt: createdAt.toISOString(),
  };
}

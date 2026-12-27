import type { DataResponseDto, MessageResponseDto } from '@common';
import type { Viewer } from '@modules/access';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ClientStatus } from '../clients/client.model';
import { ClientsRepository } from '../clients/clients.repository';
import type { AcceptTermsDto } from './accept-terms.dto';
import type { MyInsuranceDto } from './my-insurance.response';

/** The client's side of an insurance application: read the terms, accept or refuse, or stop later. */
@Injectable()
export class MyInsuranceService {
  constructor(
    private readonly clientsRepository: ClientsRepository,
    private readonly organizationsService: OrganizationsService,
  ) {}

  async get(driver: Viewer): Promise<DataResponseDto<MyInsuranceDto>> {
    const { organization, car, requiredTrips, minTripKm, status, acceptedAt } = await this.findMine(driver);
    const insurer = await this.organizationsService.getById(organization.toString());
    return {
      message: 'My insurance application',
      data: {
        insurer: insurer.name,
        car,
        requiredTrips,
        minTripKm,
        status,
        acceptedAt: acceptedAt?.toISOString() ?? null,
      },
    };
  }

  /** From now on the insurer can see the trips the client starts for it. */
  async accept(driver: Viewer, terms: AcceptTermsDto): Promise<MessageResponseDto> {
    const accepted = await this.clientsRepository.updateOne(
      { driver: driver._id, status: ClientStatus.INVITED, ...terms },
      { $set: { status: ClientStatus.DRIVING, acceptedAt: new Date() } },
    );
    if (!accepted) {
      const { status } = await this.findMine(driver);
      throw new ConflictException(
        status === ClientStatus.INVITED ? 'The terms have changed. Please read them again' : alreadyMessage(status),
      );
    }
    return { message: 'You accepted. You can now start your insurance trips' };
  }

  async refuse(driver: Viewer): Promise<MessageResponseDto> {
    await this.end(driver, ClientStatus.INVITED, ClientStatus.REFUSED);
    return { message: 'You refused. The insurance company will not see any trips' };
  }

  /** For a client who accepted and changed their mind. The insurer loses access to their trips. */
  async stop(driver: Viewer): Promise<MessageResponseDto> {
    await this.end(driver, ClientStatus.DRIVING, ClientStatus.STOPPED);
    return { message: 'You stopped. The insurance company can no longer see your trips' };
  }

  private async end(driver: Viewer, from: ClientStatus, to: ClientStatus) {
    const { status } = await this.findMine(driver);
    const ended = await this.clientsRepository.updateOne({ driver: driver._id, status: from }, { $set: { status: to } });
    if (!ended) throw new ConflictException(alreadyMessage(status));
  }

  private async findMine(driver: Viewer) {
    const client = await this.clientsRepository.findOne({ driver: driver._id });
    if (!client) throw new NotFoundException('You have no insurance application');
    return client;
  }
}

const alreadyMessage = (status: ClientStatus) => `Not possible: your application is ${status}`;

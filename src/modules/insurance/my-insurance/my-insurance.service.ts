import type { DataResponseDto, MessageResponseDto } from '@common';
import { egyptDay } from '@common/types';
import type { Viewer } from '@modules/access';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { TripRecordingService } from '@modules/trips/recording/trip-recording.service';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ClientStatus } from '../clients/client.model';
import { ClientsRepository } from '../clients/clients.repository';
import type { OfferDto } from '../clients/dtos';
import { type InsuranceTripDto, toInsuranceTrip } from '../progress/insurance-trip.response';
import { ProgressService } from '../progress/progress.service';
import type { AcceptTermsDto } from './accept-terms.dto';
import type { MyInsuranceDto } from './my-insurance.response';

/** The client's side of an insurance application: read the terms, accept or refuse, drive the trips, or stop. */
@Injectable()
export class MyInsuranceService {
  constructor(
    private readonly clientsRepository: ClientsRepository,
    private readonly organizationsService: OrganizationsService,
    private readonly tripRecordingService: TripRecordingService,
    private readonly progressService: ProgressService,
  ) {}

  async get(driver: Viewer): Promise<DataResponseDto<MyInsuranceDto>> {
    const client = await this.findMine(driver);
    const { organization, car, requiredTrips, minTripKm, status, acceptedAt } = client;
    const { yearlyPriceEgp, declineReason, insuredFrom, insuredUntil } = client;
    const [insurer, tripCounts] = await Promise.all([
      this.organizationsService.getById(organization.toString()),
      this.progressService.countTrips([client]),
    ]);
    return {
      message: 'My insurance application',
      data: {
        insurer: insurer.name,
        car,
        requiredTrips,
        minTripKm,
        tripCounts: tripCounts.get(client._id.toString())!,
        status,
        acceptedAt: acceptedAt?.toISOString() ?? null,
        yearlyPriceEgp,
        declineReason,
        insuredFrom,
        insuredUntil,
      },
    };
  }

  /** From now on the insurer can see the trips the client starts for it. */
  async accept(driver: Viewer, terms: AcceptTermsDto): Promise<MessageResponseDto> {
    const accepted = await this.clientsRepository.updateOne(
      { driver: driver._id, status: ClientStatus.INVITED, ...terms },
      { $set: { status: ClientStatus.IN_PROGRESS, acceptedAt: new Date() } },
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
    await this.end(driver, [ClientStatus.INVITED], ClientStatus.REFUSED);
    return { message: 'You refused. The insurance company will not see any trips' };
  }

  /** Insured for one year, starting today. */
  async acceptOffer(driver: Viewer, { yearlyPriceEgp }: OfferDto): Promise<MessageResponseDto> {
    const insuredFrom = egyptDay(new Date());
    const insuredUntil = lastDayOfYear(insuredFrom);
    const accepted = await this.clientsRepository.updateOne(
      { driver: driver._id, status: ClientStatus.OFFERED, yearlyPriceEgp },
      { $set: { status: ClientStatus.INSURED, insuredFrom, insuredUntil } },
    );
    if (!accepted) {
      const { status } = await this.findMine(driver);
      throw new ConflictException(
        status === ClientStatus.OFFERED ? 'The price has changed. Please read it again' : alreadyMessage(status),
      );
    }
    return { message: `You are insured until ${insuredUntil}` };
  }

  async refuseOffer(driver: Viewer): Promise<MessageResponseDto> {
    await this.end(driver, [ClientStatus.OFFERED], ClientStatus.REFUSED);
    return { message: 'You refused the price. The insurance company can no longer see your trips' };
  }

  /** For a client who accepted and changed their mind, until the insurer decides. The insurer loses access to their trips. */
  async stop(driver: Viewer): Promise<MessageResponseDto> {
    await this.end(driver, [ClientStatus.IN_PROGRESS, ClientStatus.UNDER_REVIEW], ClientStatus.STOPPED);
    return { message: 'You stopped. The insurance company can no longer see your trips' };
  }

  /** Starts recording a trip for the insurer. */
  async startTrip(driver: Viewer): Promise<DataResponseDto<InsuranceTripDto>> {
    const client = await this.findMine(driver);
    if (client.status !== ClientStatus.IN_PROGRESS) throw new ConflictException(alreadyMessage(client.status));

    // Unfinished trips may still count, so the client never drives more trips than asked
    const { valid, unfinished } = (await this.progressService.countTrips([client])).get(client._id.toString())!;
    if (valid + unfinished >= client.requiredTrips) {
      throw new ConflictException('Your last trip is not finished yet. You may not need another one');
    }

    const { settings } = await this.organizationsService.getById(client.organization.toString());
    const trip = await this.tripRecordingService.start({
      driver: driver._id,
      organization: client.organization,
      vehicle: client.car,
      speedLimitKmh: settings.speedLimitKmh,
    });
    return { message: 'Recording started. This trip is for your insurance company', data: toInsuranceTrip(trip, client.minTripKm) };
  }

  /** The trips the client started for the insurer, newest first. */
  async listTrips(driver: Viewer): Promise<DataResponseDto<InsuranceTripDto[]>> {
    const { minTripKm } = await this.findMine(driver);
    const trips = await this.tripRecordingService.findOfDrivers([driver._id]);
    return { message: 'My insurance trips', data: trips.map((trip) => toInsuranceTrip(trip, minTripKm)) };
  }

  private async end(driver: Viewer, from: ClientStatus[], to: ClientStatus) {
    const { status } = await this.findMine(driver);
    const ended = await this.clientsRepository.updateOne({ driver: driver._id, status: { $in: from } }, { $set: { status: to } });
    if (!ended) throw new ConflictException(alreadyMessage(status));
  }

  private async findMine(driver: Viewer) {
    await this.progressService.moveFinishedToReview({ driver: driver._id });
    const client = await this.clientsRepository.findOne({ driver: driver._id });
    if (!client) throw new NotFoundException('You have no insurance application');
    return client;
  }
}

const alreadyMessage = (status: ClientStatus) => `Not possible: your application is ${status}`;

/** The last day of the year that starts on this day: "2026-12-28" → "2027-12-27". */
export function lastDayOfYear(firstDay: string): string {
  const day = new Date(firstDay);
  day.setUTCFullYear(day.getUTCFullYear() + 1);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

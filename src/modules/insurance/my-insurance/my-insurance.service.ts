import type { DataResponseDto, MessageResponseDto } from '@common';
import type { Viewer } from '@modules/access';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import type { TripSummary } from '@modules/trips/recording/trip-recording.repository';
import { TripRecordingService } from '@modules/trips/recording/trip-recording.service';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ClientStatus } from '../clients/client.model';
import { ClientsRepository } from '../clients/clients.repository';
import { ProgressService } from '../progress/progress.service';
import { getTripState } from '../progress/trip-state';
import type { AcceptTermsDto } from './accept-terms.dto';
import type { MyInsuranceDto } from './my-insurance.response';
import type { MyInsuranceTripDto } from './my-trip.response';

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

  /** For a client who accepted and changed their mind, until the insurer decides. The insurer loses access to their trips. */
  async stop(driver: Viewer): Promise<MessageResponseDto> {
    await this.end(driver, [ClientStatus.IN_PROGRESS, ClientStatus.UNDER_REVIEW], ClientStatus.STOPPED);
    return { message: 'You stopped. The insurance company can no longer see your trips' };
  }

  /** Starts recording a trip for the insurer. */
  async startTrip(driver: Viewer): Promise<DataResponseDto<MyInsuranceTripDto>> {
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
    return { message: 'Recording started. This trip is for your insurance company', data: toTrip(trip, client.minTripKm) };
  }

  /** The trips the client started for the insurer, newest first. */
  async listTrips(driver: Viewer): Promise<DataResponseDto<MyInsuranceTripDto[]>> {
    const { minTripKm } = await this.findMine(driver);
    const trips = await this.tripRecordingService.findOfDrivers([driver._id]);
    return { message: 'My insurance trips', data: trips.map((trip) => toTrip(trip, minTripKm)) };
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

function toTrip(trip: TripSummary, minTripKm: number): MyInsuranceTripDto {
  const { _id, code, startedAt, distanceKm, durationSeconds, score } = trip;
  return {
    _id: _id.toString(),
    code,
    state: getTripState(trip, minTripKm),
    startedAt: startedAt.toISOString(),
    distanceKm,
    durationSeconds,
    score,
  };
}

const alreadyMessage = (status: ClientStatus) => `Not possible: your application is ${status}`;

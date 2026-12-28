import type { DataResponseDto } from '@common';
import type { Viewer } from '@modules/access';
import { requireOrganization } from '@modules/organizations/require-organization';
import { TripRecordingService } from '@modules/trips/recording/trip-recording.service';
import { TripMapService } from '@modules/trips/trip-map/trip-map.service';
import type { TripMapQueryDto } from '@modules/trips/trip-map/trip_map.dto';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ClientStatus } from '../clients/client.model';
import { ClientsRepository } from '../clients/clients.repository';
import { type InsuranceTripDto, toInsuranceTrip } from '../progress/insurance-trip.response';
import { ProgressService } from '../progress/progress.service';
import { getTripState, TripState } from '../progress/trip-state';
import type { ClientTripMapDto } from './client-trip-map.response';

// Before accepting, and after refusing, stopping or being withdrawn, the insurer sees no trips
const SHARING_STATUSES = [
  ClientStatus.IN_PROGRESS,
  ClientStatus.UNDER_REVIEW,
  ClientStatus.DECLINED,
  ClientStatus.OFFERED,
  ClientStatus.INSURED,
];

/** The trips an insurer's clients drove for it. */
@Injectable()
export class ClientTripsService {
  constructor(
    private readonly clientsRepository: ClientsRepository,
    private readonly tripRecordingService: TripRecordingService,
    private readonly tripMapService: TripMapService,
    private readonly progressService: ProgressService,
  ) {}

  /** Newest first, including trips that failed or were too short to count. */
  async list(employee: Viewer, clientId: Types.ObjectId): Promise<DataResponseDto<InsuranceTripDto[]>> {
    const { driver, minTripKm } = await this.findClientSharingTrips(employee, clientId);
    const trips = await this.tripRecordingService.findOfDrivers([driver]);
    return { message: "Client's trips", data: trips.map((trip) => toInsuranceTrip(trip, minTripKm)) };
  }

  /** One finished trip: its route, incidents and timeline. */
  async getMap(
    employee: Viewer,
    clientId: Types.ObjectId,
    tripId: Types.ObjectId,
    query: TripMapQueryDto,
  ): Promise<DataResponseDto<ClientTripMapDto>> {
    const { driver, minTripKm } = await this.findClientSharingTrips(employee, clientId);
    const { incidents, ...map } = await this.tripMapService.getDriverTripMap(driver, tripId, query);
    // Nobody can follow a client live
    if (getTripState(map.trip, minTripKm) === TripState.UNFINISHED) {
      throw new ConflictException('This trip is not finished yet');
    }
    return {
      message: "Client's trip",
      data: { ...map, incidents: incidents.map(({ clipUrl: _, ...incident }) => incident) },
    };
  }

  /** The company's client, with the status up to date. Only while they share their trips with it. */
  async findClientSharingTrips(employee: Viewer, _id: Types.ObjectId) {
    const organization = requireOrganization(employee.organization);
    await this.progressService.moveFinishedToReview({ _id, organization });
    const client = await this.clientsRepository.findOne({ _id, organization });
    if (!client) throw new NotFoundException('Client not found');
    if (!SHARING_STATUSES.includes(client.status)) {
      throw new ForbiddenException(`This client does not share trips with you: the application is ${client.status}`);
    }
    return client;
  }
}

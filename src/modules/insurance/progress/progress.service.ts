import { TripRecordingService } from '@modules/trips/recording/trip-recording.service';
import { Injectable } from '@nestjs/common';
import { QueryFilter, Types } from 'mongoose';
import { ClientStatus, InsuranceClient } from '../clients/client.model';
import { ClientsRepository } from '../clients/clients.repository';
import { type TripCountsDto, TripState, getTripState } from './trip-state';

// `driver` is an id, or the account when it was looked up (null if the account no longer exists)
type ClientTrips = { _id: Types.ObjectId; driver: { _id: Types.ObjectId } | null; minTripKm: number };

/** How far clients are with the trips their insurer asked for. */
@Injectable()
export class ProgressService {
  constructor(
    private readonly clientsRepository: ClientsRepository,
    private readonly tripRecordingService: TripRecordingService,
  ) {}

  /** Each client's trip counts, by client id. The insurer created the account, so all its trips are for the insurer. */
  async countTrips(clients: ClientTrips[]): Promise<Map<string, TripCountsDto>> {
    const drivers = clients.flatMap(({ driver }) => (driver ? [driver._id] : [])); //result example: [ObjectId("64f8c3e2f1a2b3c4d5e6f7g8"), ObjectId("64f8c3e2f1a2b3c4d5e6f7g9")]
    const trips = await this.tripRecordingService.findOfDrivers(drivers);
    return new Map(
      clients.map(({ _id, driver, minTripKm }) => {
        const clientTrips = trips.filter((trip) => driver?._id.equals(trip.driver));
        const states = clientTrips.map((trip) => getTripState(trip, minTripKm));
        const count = (state: TripState) => states.filter((tripState) => tripState === state).length;
        return [
          _id.toString(),
          {
            valid: count(TripState.VALID),
            unfinished: count(TripState.UNFINISHED),
            tooShort: count(TripState.TOO_SHORT),
            failed: count(TripState.FAILED),
          },
        ];
      }),
    );
  }

  /**
   * Moves the matching clients who drove all their trips to "under review". Called before clients are read, so the
   * status is right however a trip was finished.
   */
  async moveFinishedToReview(filter: QueryFilter<InsuranceClient>): Promise<void> {
    const inProgress = await this.clientsRepository.find({ ...filter, status: ClientStatus.IN_PROGRESS });
    if (!inProgress.length) return;

    const tripCounts = await this.countTrips(inProgress);
    const finished = inProgress.filter(
      ({ _id, requiredTrips }) => tripCounts.get(_id.toString())!.valid >= requiredTrips,
    );
    if (finished.length) await this.clientsRepository.markUnderReview(finished.map((client) => client._id));
  }
}

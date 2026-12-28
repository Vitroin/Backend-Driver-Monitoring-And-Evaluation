import type { DataResponseDto } from '@common';
import type { Viewer } from '@modules/access';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { average, roundToOneDecimal } from '@modules/trips/helpers/trip-scoring';
import { TripRecordingService } from '@modules/trips/recording/trip-recording.service';
import { ConflictException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { ClientTripsService } from '../client-trips/client-trips.service';
import { ClientStatus } from '../clients/client.model';
import { getTripState, TripState } from '../progress/trip-state';
import type { ClientReportDto } from './client-report.response';

const NIGHT_STARTS_AT = 22;
const NIGHT_ENDS_AT = 6;

/** What the insurer reads before deciding: all the client's valid trips together. */
@Injectable()
export class ClientReportService {
  constructor(
    private readonly clientTripsService: ClientTripsService,
    private readonly tripRecordingService: TripRecordingService,
    private readonly incidentsService: IncidentsService,
  ) {}

  /** Ready once the client drove all the trips asked for; before that a 409. */
  async get(employee: Viewer, clientId: Types.ObjectId): Promise<DataResponseDto<ClientReportDto>> {
    const { driver, minTripKm, status } = await this.clientTripsService.findClientSharingTrips(employee, clientId);
    if (status === ClientStatus.IN_PROGRESS) {
      throw new ConflictException('The report is ready after the client drives all the trips');
    }

    const allTrips = await this.tripRecordingService.findOfDrivers([driver]);
    const trips = allTrips.filter((trip) => getTripState(trip, minTripKm) === TripState.VALID); // newest first

    // limit 1 because only the counts are used, not the incidents themselves
    const { data: incidents } = await this.incidentsService.getScopedIncidents(
      { driver, trip: { $in: trips.map((trip) => trip._id) } },
      { limit: 1 },
    );

    const distanceKm = sum(trips.map((trip) => trip.distanceKm ?? 0));
    const durationSeconds = sum(trips.map((trip) => trip.durationSeconds ?? 0));
    const topSpeeds = trips.flatMap((trip) => trip.topSpeedKmh ?? []);
    const scores = trips.flatMap((trip) => trip.score ?? []);
    return {
      message: "Client's report",
      data: {
        trips: trips.length,
        nightTrips: trips.filter((trip) => isNight(trip.startedAt)).length,
        firstTripAt: trips.at(-1)!.startedAt.toISOString(),
        lastTripAt: trips[0].startedAt.toISOString(),
        distanceKm: roundToOneDecimal(distanceKm),
        durationSeconds,
        averageSpeedKmh: durationSeconds ? roundToOneDecimal(distanceKm / (durationSeconds / 3600)) : null,
        topSpeedKmh: topSpeeds.length ? Math.max(...topSpeeds) : null,
        averageScore: scores.length ? roundToOneDecimal(average(scores)) : null,
        incidents: incidents.total,
        incidentsPer100Km: distanceKm ? roundToOneDecimal((incidents.total / distanceKm) * 100) : null,
        incidentsByType: incidents.byType.map(({ type, count, pointsLost }) => ({
          type,
          count,
          pointsLost: roundToOneDecimal(pointsLost),
        })),
      },
    };
  }
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

function isNight(startedAt: Date): boolean {
  const hour = Number(startedAt.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit' }));
  return hour >= NIGHT_STARTS_AT || hour < NIGHT_ENDS_AT;
}

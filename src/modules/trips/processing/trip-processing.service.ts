import { IncidentType, TripSource, TripStatus } from '@common/enums';
import { FastApiService } from '@modules/fast-api/fast-api.service';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TransactionService } from '@shared/modules/transactions/transactions.service';
import { Types } from 'mongoose';
import { TelemetryBatchRepository } from '../ingestion/telemetry-batch.repository';
import { TripRecordingRepository } from '../recording/trip-recording.repository';
import { penalties, scoreAfter } from '../scoring/penalties';
import { TRIP_COMPLETED_EVENT } from '../helpers';
import type { TripDocument } from '../trips.model';
import { isCarReading } from '../web/trip-signals';
import { type RideAnalysis, rideAnalysisSchema, type RideSample, toRideSample } from './ride-analysis.schema';
import { TripMeasurer, type TripMeasurements } from './trip-measurements';

/** Without these a score of 100 would only mean that nothing was looked at. */
const NEEDED_FOR_A_SCORE = [IncidentType.HARSH_BRAKING, IncidentType.HARSH_ACCELERATION];

/**
 * What happens to a trip once all its readings arrived. Rides recorded with a phone get their incidents and score and
 * are completed. Trips recorded by the car's unit only get their measurements and stay PROCESSING: the thresholds for
 * them are not decided yet.
 */
@Injectable()
export class TripProcessingService {
  constructor(
    private readonly batchRepository: TelemetryBatchRepository,
    private readonly tripRecordingRepository: TripRecordingRepository,
    private readonly fastApiService: FastApiService,
    private readonly incidentsService: IncidentsService,
    private readonly transactions: TransactionService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /** Gives the same result when it runs again, which happens after a crash or a failed try. */
  async process(tripId: string): Promise<void> {
    const trip = await this.tripRecordingRepository.findOne({
      _id: new Types.ObjectId(tripId),
      status: TripStatus.PROCESSING,
    });
    if (!trip) return;

    // Only the unit in the car measures some things. Without any of them, the driver recorded with their phone
    let isPhone = true;
    const measurer = new TripMeasurer();
    const rideSamples: RideSample[] = [];
    for await (const { samples } of this.batchRepository.streamBatches(trip._id)) {
      for (const sample of samples) {
        measurer.add(sample);
        if (isCarReading(sample)) isPhone = false;
        rideSamples.push(toRideSample(sample));
      }
    }

    if (isPhone || trip.source === TripSource.PHONE) return this.completeRide(trip, measurer.result(), rideSamples);
    await this.tripRecordingRepository.updateOne(
      { _id: trip._id, status: TripStatus.PROCESSING },
      { $set: measurer.result() },
    );
  }

  private async completeRide(trip: TripDocument, measurements: TripMeasurements, samples: RideSample[]) {
    const analysis = rideAnalysisSchema.parse(
      await this.fastApiService.analyzeTrip({
        trip_id: trip.id,
        speed_limit_kmh: trip.speedLimitKmh,
        samples,
      }),
    );
    const incidents = scored(analysis.incidents);
    const canScore = NEEDED_FOR_A_SCORE.every((type) => analysis.evaluated.includes(type));

    const isDone = await this.transactions.run(async () => {
      const completed = await this.tripRecordingRepository.updateOne(
        { _id: trip._id, status: TripStatus.PROCESSING },
        {
          $set: {
            ...measurements,
            status: TripStatus.COMPLETED,
            source: TripSource.PHONE,
            eventsCount: incidents.filter(({ verified }) => verified).length,
            score: canScore ? scoreAfter(incidents.map(({ pointsDeducted }) => pointsDeducted)) : null,
            detection: {
              parametersVersion: analysis.parameters_version,
              evaluated: analysis.evaluated,
              notEvaluated: analysis.not_evaluated,
            },
          },
        },
      );
      if (!completed) return false; // another worker was faster
      const { driver, organization } = trip;
      await this.incidentsService.createMany(
        incidents.map((incident) => ({ ...incident, trip: trip._id, driver, organization })),
      );
      return true;
    });
    if (isDone) await this.eventEmitter.emitAsync(TRIP_COMPLETED_EVENT, trip._id);
  }
}

/** The detected incidents as we store them, each with the points it costs. */
function scored(detected: RideAnalysis['incidents']) {
  const costs = penalties(
    detected.map(({ type, started_at, duration_ms, severity, verified }) => ({
      type,
      startedAt: started_at,
      durationMs: duration_ms,
      severity,
      verified,
    })),
  );
  return detected.map((found, i) => ({
    type: found.type,
    severity: found.severity,
    occurredAt: new Date(found.started_at),
    durationMs: found.duration_ms,
    location:
      found.latitude === null || found.longitude === null
        ? null
        : { latitude: found.latitude, longitude: found.longitude },
    speedKmh: found.speed_kmh,
    verified: found.verified,
    peak: found.peak,
    threshold: found.threshold,
    penalty: costs[i].factors,
    pointsDeducted: costs[i].points,
  }));
}

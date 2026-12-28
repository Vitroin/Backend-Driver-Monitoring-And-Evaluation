import { TripStatus } from '@common/enums';
import type { Viewer } from '@modules/access';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { TripProcessingQueue } from '../processing/trip-processing.queue';
import { TripRecordingRepository } from '../recording/trip-recording.repository';
import type { TripRoutePoint } from '../trip-map/trip-route-point.model';
import { TripRouteRepository } from '../trip-map/trip-route.repository';
import type { CompleteTelemetryDto, TelemetryBatchDto, TelemetrySampleDto } from './dtos';
import { TelemetryBatchRepository } from './telemetry-batch.repository';

/** How many missing sequences one answer lists; the app sends those and asks again. */
const MAX_MISSING_LISTED = 500;

/** Stores what the car recorded, sent by the driver's phone. Drivers can only send their own trips' data. */
@Injectable()
export class TelemetryService {
  constructor(
    private readonly batchRepository: TelemetryBatchRepository,
    private readonly tripRecordingRepository: TripRecordingRepository,
    private readonly tripRouteRepository: TripRouteRepository,
    private readonly tripProcessingQueue: TripProcessingQueue,
  ) {}

  /** Safe to call again with the same batch, which the phone does when it didn't get the answer. */
  async saveBatch(driver: Viewer, { tripId, sequence, samples, detections }: TelemetryBatchDto) {
    const trip = new Types.ObjectId(tripId);
    const status = await this.requireMyTrip(driver, trip);
    if (status !== TripStatus.RECORDING && status !== TripStatus.UPLOADING) {
      // Already complete: a late copy of a stored batch is fine, new data is not
      if (await this.batchRepository.exists({ trip, sequence })) return { sequence };
      throw new ConflictException('This trip is not being recorded');
    }

    // The batch goes last because it is the receipt: if this stops halfway, the phone sends the batch again
    await this.tripRouteRepository.addPoints(routePoints(trip, samples));
    await this.batchRepository.saveOnce({ trip, sequence, samples, detections });
    return { sequence };
  }

  /**
   * After the trip was stopped: moves it on to processing once every batch arrived.
   * Otherwise answers which ones are missing, and the trip keeps waiting for them.
   */
  async complete(driver: Viewer, { tripId, batchCount }: CompleteTelemetryDto) {
    const trip = new Types.ObjectId(tripId);
    const status = await this.requireMyTrip(driver, trip);
    if (status === TripStatus.PLANNED || status === TripStatus.RECORDING) {
      throw new ConflictException('Stop the trip first');
    }
    if (status !== TripStatus.UPLOADING) {
      // The phone asks again when it got no answer, maybe because the trip was saved but not queued
      if (status === TripStatus.PROCESSING) await this.tripProcessingQueue.add(tripId);
      return { complete: true, missing: [] };
    }

    const stored = new Set(await this.batchRepository.findSequences(trip));
    const missing: number[] = [];
    for (let sequence = 0; sequence < batchCount && missing.length < MAX_MISSING_LISTED; sequence++) {
      if (!stored.has(sequence)) missing.push(sequence);
    }
    if (missing.length) return { complete: false, missing };

    await this.tripRecordingRepository.updateOne(
      { _id: trip, status: TripStatus.UPLOADING },
      { $set: { status: TripStatus.PROCESSING } },
    );
    await this.tripProcessingQueue.add(tripId);
    return { complete: true, missing: [] };
  }

  /** 404 for another driver's trip, the same as for one that doesn't exist. */
  private async requireMyTrip(driver: Viewer, _id: Types.ObjectId): Promise<TripStatus> {
    const trip = await this.tripRecordingRepository.findOne({ _id, driver: driver._id }, 'status');
    if (!trip) throw new NotFoundException('Trip not found');
    return trip.status;
  }
}

/** One point per second is enough for the map; the full rate stays in the batch. */
export function routePoints(trip: Types.ObjectId, samples: TelemetrySampleDto[]): TripRoutePoint[] {
  const bySecond = new Map<number, TripRoutePoint>();
  for (const { recordedAt, latitude, longitude, speedKmh, headingDeg } of samples) {
    const second = Math.floor(recordedAt / 1000);
    if (latitude === null || longitude === null || bySecond.has(second)) continue;
    bySecond.set(second, {
      trip,
      recordedAt: new Date(recordedAt),
      latitude,
      longitude,
      speedKmh,
      speedLimitKmh: null,
      headingDeg,
    });
  }
  return [...bySecond.values()];
}

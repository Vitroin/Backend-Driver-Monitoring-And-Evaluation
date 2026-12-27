import { TripStatus } from '@common/enums';
import { ConflictException, Injectable } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { TripCounterRepository } from '../planning/trip-counter.repository';
import type { Trip } from '../trips.model';
import { TripRecordingRepository } from './trip-recording.repository';

/** Trips a driver starts without planning. Used by other modules, which decide who may start one. */
@Injectable()
export class TripRecordingService {
  constructor(
    private readonly tripRecordingRepository: TripRecordingRepository,
    private readonly tripCounterRepository: TripCounterRepository,
  ) {}

  /** Starts recording now. 409 while the driver's previous trip is still recording. */
  async start(trip: Pick<Trip, 'driver' | 'organization' | 'vehicle' | 'speedLimitKmh'>) {
    const code = await this.tripCounterRepository.nextCode();
    try {
      return await this.tripRecordingRepository.create({
        ...trip,
        code,
        status: TripStatus.RECORDING,
        startedAt: new Date(),
      });
    } catch (error) {
      // The unique index refused a second recording trip
      if (!(error instanceof mongo.MongoServerError) || !error.keyPattern?.driver) throw error;
      throw new ConflictException('Your previous trip is still recording');
    }
  }

  /// Finds all trips that are still recording for the given drivers. Used by other modules to prevent starting a new trip.
  findOfDrivers(driverIds: Types.ObjectId[]) {
    return this.tripRecordingRepository.findOfDrivers(driverIds);
  }
}

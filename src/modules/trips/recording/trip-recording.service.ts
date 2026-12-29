import type { DataResponseDto } from '@common';
import { TripStatus } from '@common/enums';
import { conflict } from '@common/errors';
import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { TripCounterRepository } from '../planning/trip-counter.repository';
import type { Trip, TripDocument } from '../trips.model';
import type { RecordedTripDto } from './recorded-trip.response';
import { TripRecordingRepository } from './trip-recording.repository';

type NewRecording = Pick<Trip, 'driver' | 'organization' | 'vehicle' | 'speedLimitKmh'> &
  Partial<Pick<Trip, 'source' | 'assessment'>>;

/** Starts and stops recording. Who may do it is decided by the callers. */
@Injectable()
export class TripRecordingService {
  constructor(
    private readonly tripRecordingRepository: TripRecordingRepository,
    private readonly tripCounterRepository: TripCounterRepository,
  ) {}

  async startPlanned(tripId: Types.ObjectId): Promise<void> {
    const trip = await this.tripRecordingRepository.findOne({ _id: tripId });
    if (trip?.status !== TripStatus.PLANNED) throw notPlanned();
    if (!trip.declarationConfirmed) {
      throw conflict('trips.errors.confirmFirst', 'The driver has to confirm the job first');
    }
    const { vehicleId } = trip;
    if (vehicleId && (await this.tripRecordingRepository.exists({ vehicleId, status: TripStatus.RECORDING }))) {
      throw conflict('trips.errors.vehicleBusy', 'Another trip is being recorded with this vehicle');
    }
    const started = await this.oneAtATime(() =>
      this.tripRecordingRepository.updateOne(
        { _id: tripId, status: TripStatus.PLANNED },
        { $set: { status: TripStatus.RECORDING, startedAt: new Date() } },
      ),
    );
    if (!started) throw notPlanned();
  }

  /** The trip is over. Its status is UPLOADING until TelemetryService has all of its data. */
  async stop(driver: { _id: Types.ObjectId }, tripId: Types.ObjectId): Promise<DataResponseDto<RecordedTripDto>> {
    const trip = await this.tripRecordingRepository.findOne({ _id: tripId, driver: driver._id });
    if (!trip) throw new NotFoundException('Trip not found');
    const stopped = await this.tripRecordingRepository.updateOne(
      { _id: tripId, driver: driver._id, status: TripStatus.RECORDING },
      { $set: { status: TripStatus.UPLOADING, stoppedAt: new Date() } },
    );
    if (!stopped) throw conflict('errors.invalidState', 'This trip is not recording');
    return { message: 'Recording stopped', data: toRecordedTrip(stopped) };
  }

  /** Starts recording now. 409 while the driver's previous trip is still recording. */
  async start(trip: NewRecording) {
    const code = await this.tripCounterRepository.nextCode();
    return this.oneAtATime(() =>
      this.tripRecordingRepository.create({
        ...trip,
        code,
        status: TripStatus.RECORDING,
        startedAt: new Date(),
      }),
    );
  }

  private async oneAtATime<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      // The unique index refused a second recording trip
      if (!(error instanceof mongo.MongoServerError) || !error.keyPattern?.driver) throw error;
      throw conflict('trips.errors.driverBusy', 'Your previous trip is still recording');
    }
  }
}

const notPlanned = () => conflict('errors.invalidState', 'Only a planned trip can be started');

const toRecordedTrip = ({ _id, code, status, startedAt, vehicle, speedLimitKmh }: TripDocument): RecordedTripDto => ({
  _id: _id.toString(),
  code,
  status,
  startedAt: startedAt.toISOString(),
  vehicle,
  speedLimitKmh,
});

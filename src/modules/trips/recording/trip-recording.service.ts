import type { DataResponseDto } from '@common';
import { TripStatus } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { TripCounterRepository } from '../planning/trip-counter.repository';
import { safetyProblems } from '../planning/trip-safety';
import type { Trip, TripDocument } from '../trips.model';
import type { RecordedTripDto } from './recorded-trip.response';
import { TripRecordingRepository } from './trip-recording.repository';

/** Starts and stops recording: planned trips, and trips without a plan for other modules, which decide who may start one. */
@Injectable()
export class TripRecordingService {
  constructor(
    private readonly tripRecordingRepository: TripRecordingRepository,
    private readonly tripCounterRepository: TripCounterRepository,
    private readonly vehiclesService: VehiclesService,
  ) {}

  /** The driver starts a trip planned for them. Checked again now: papers may have expired since it was planned. */
  async startPlanned(driver: UserDocument, tripId: Types.ObjectId): Promise<DataResponseDto<RecordedTripDto>> {
    const trip = await this.requireMine(driver, tripId);
    if (trip.status !== TripStatus.PLANNED) this.throwNotPlanned();

    const startedAt = new Date();
    if (trip.vehicleId && trip.organization) {
      const vehicle = await this.vehiclesService.requireActive(trip.organization, trip.vehicleId.toString());
      const problems = safetyProblems({ driver, vehicle, cargo: trip.cargo, startedAt });
      if (problems.length) throw new UnprocessableEntityException(problems.join('. '));
    }

    const started = await this.oneAtATime(() =>
      this.tripRecordingRepository.updateOne(
        { _id: tripId, driver: driver._id, status: TripStatus.PLANNED },
        { $set: { status: TripStatus.RECORDING, startedAt } },
      ),
    );
    if (!started) this.throwNotPlanned();
    return { message: 'Recording started', data: toRecordedTrip(started) };
  }

  /** The trip is over. Its status is UPLOADING until TelemetryService has all of its data. */
  async stop(driver: UserDocument, tripId: Types.ObjectId): Promise<DataResponseDto<RecordedTripDto>> {
    await this.requireMine(driver, tripId);
    const stopped = await this.tripRecordingRepository.updateOne(
      { _id: tripId, driver: driver._id, status: TripStatus.RECORDING },
      { $set: { status: TripStatus.UPLOADING } },
    );
    if (!stopped) throw new ConflictException('This trip is not recording');
    return { message: 'Recording stopped', data: toRecordedTrip(stopped) };
  }

  /** Starts recording now. 409 while the driver's previous trip is still recording. */
  async start(trip: Pick<Trip, 'driver' | 'organization' | 'vehicle' | 'speedLimitKmh'> & Partial<Pick<Trip, 'source'>>) {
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

  private async requireMine(driver: UserDocument, _id: Types.ObjectId) {
    const trip = await this.tripRecordingRepository.findOne({ _id, driver: driver._id });
    if (!trip) throw new NotFoundException('Trip not found');
    return trip;
  }

  private throwNotPlanned(): never {
    throw new ConflictException('Only a planned trip can be started');
  }

  private async oneAtATime<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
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

const toRecordedTrip = ({ _id, code, status, startedAt, vehicle, speedLimitKmh }: TripDocument): RecordedTripDto => ({
  _id: _id.toString(),
  code,
  status,
  startedAt: startedAt.toISOString(),
  vehicle,
  speedLimitKmh,
});

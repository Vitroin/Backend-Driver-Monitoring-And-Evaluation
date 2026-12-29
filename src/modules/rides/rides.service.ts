import type { DataResponseDto } from '@common';
import { TripSource } from '@common/enums';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { riskForScore } from '@modules/trips/helpers/trip-scoring';
import { TripRecordingService } from '@modules/trips/recording/trip-recording.service';
import { TripMapService } from '@modules/trips/trip-map/trip-map.service';
import type { UserDocument } from '@modules/users/user.model';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { RidesQueryDto, StartRideDto } from './dtos';
import type { RideDetailDto, RideDto, RidesPageDto } from './ride.response';
import { type RideRow, RidesRepository } from './rides.repository';

const MAX_ROUTE_POINTS = 1000;

/** The rides of an independent driver, recorded with their own phone. Nobody else can see them. */
@Injectable()
export class RidesService {
  constructor(
    private readonly ridesRepository: RidesRepository,
    private readonly tripRecordingService: TripRecordingService,
    private readonly tripMapService: TripMapService,
    private readonly incidentsService: IncidentsService,
  ) {}

  async start(driver: UserDocument, { speedLimitKmh }: StartRideDto): Promise<DataResponseDto<RideDto>> {
    const ride = await this.tripRecordingService.start({
      driver: driver._id,
      organization: null,
      vehicle: 'Own vehicle',
      speedLimitKmh,
      source: TripSource.PHONE,
    });
    return { message: 'Recording started', data: toRide(ride) };
  }

  /** The score follows once the phone has sent everything (TripProcessingService). */
  async stop(driver: UserDocument, rideId: Types.ObjectId): Promise<DataResponseDto<RideDto>> {
    await this.requireRide(driver, rideId);
    await this.tripRecordingService.stop(driver, rideId);
    return { message: 'Recording stopped', data: toRide(await this.requireRide(driver, rideId)) };
  }

  async list(driver: UserDocument, { page, limit }: RidesQueryDto): Promise<DataResponseDto<RidesPageDto>> {
    const [rides, total] = await Promise.all([
      this.ridesRepository.findPage(driver._id, page, limit),
      this.ridesRepository.countRides(driver._id),
    ]);
    return {
      message: 'My rides',
      data: { rides: rides.map(toRide), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    };
  }

  async get(driver: UserDocument, rideId: Types.ObjectId): Promise<DataResponseDto<RideDetailDto>> {
    const ride = await this.requireRide(driver, rideId);
    const [incidents, map] = await Promise.all([
      this.incidentsService.findByTrip(rideId),
      this.tripMapService.getDriverTripMap(driver._id, rideId, { maxPoints: MAX_ROUTE_POINTS }),
    ]);
    return {
      message: 'Ride',
      data: {
        ...toRide(ride),
        incidents: incidents.map((incident) => ({
          _id: incident._id.toString(),
          type: incident.type,
          severity: incident.severity,
          occurredAt: incident.occurredAt.toISOString(),
          durationMs: incident.durationMs ?? 0,
          location: incident.location,
          speedKmh: incident.speedKmh,
          verified: incident.verified ?? true,
          peak: incident.peak ?? null,
          threshold: incident.threshold ?? null,
          penalty: incident.penalty ?? null,
          pointsDeducted: incident.pointsDeducted,
        })),
        route: map.route.points.map(({ latitude, longitude, offsetSeconds, speedKmh }) => ({
          latitude,
          longitude,
          offsetSeconds,
          speedKmh,
        })),
        notEvaluated: ride.detection?.notEvaluated ?? [],
      },
    };
  }

  /** 404 for another driver's ride, the same as for one that doesn't exist. */
  private async requireRide(driver: UserDocument, rideId: Types.ObjectId): Promise<RideRow> {
    const ride = await this.ridesRepository.findRide(driver._id, rideId);
    if (!ride) throw new NotFoundException('Ride not found');
    return ride;
  }
}

const toRide = (ride: RideRow): RideDto => ({
  _id: ride._id.toString(),
  code: ride.code,
  status: ride.status,
  startedAt: ride.startedAt.toISOString(),
  speedLimitKmh: ride.speedLimitKmh!, // always set by start()
  durationSeconds: ride.durationSeconds,
  distanceKm: ride.distanceKm,
  averageSpeedKmh: ride.averageSpeedKmh,
  topSpeedKmh: ride.topSpeedKmh,
  incidentsCount: ride.eventsCount,
  score: ride.score,
  risk: ride.score === null ? null : riskForScore(ride.score),
});

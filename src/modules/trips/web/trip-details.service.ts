import { EvaluationResult, ReviewStatus, TripStatus } from '@common/enums';
import { conflict, notFound } from '@common/errors';
import type { Viewer } from '@modules/access';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { EvaluationsService } from '../evaluations/evaluations.service';
import { TelemetryBatchRepository } from '../ingestion/telemetry-batch.repository';
import { TripRouteRepository } from '../trip-map/trip-route.repository';
import { TripsRepository } from '../trips.repository';
import { TripsService } from '../trips.service';
import { buildReport } from './trip-report';
import { chartSignals } from './trip-signals';
import type { DecisionDto, ReviewDto } from './trips-web.dto';
import { TripsWebRepository } from './trips-web.repository';
import { toEventsFor, TripsWebService } from './trips-web.service';

const MAX_ROUTE_POINTS = 1500;
const EARLIER_TRIPS = 5;

/** One trip's page: its incidents, route, charts, report and verdict. */
@Injectable()
export class TripDetailsService {
  constructor(
    private readonly repository: TripsWebRepository,
    private readonly tripsRepository: TripsRepository,
    private readonly tripRouteRepository: TripRouteRepository,
    private readonly batchRepository: TelemetryBatchRepository,
    private readonly tripsService: TripsService,
    private readonly tripsWebService: TripsWebService,
    private readonly evaluationsService: EvaluationsService,
    private readonly incidentsService: IncidentsService,
  ) {}

  /** All of them in the order they happened, also the ones that don't count. */
  async events(viewer: Viewer, tripId: Types.ObjectId) {
    await this.tripsService.findViewableTrip(viewer, tripId);
    return this.eventsOf(viewer, tripId);
  }

  async route(viewer: Viewer, tripId: Types.ObjectId) {
    await this.tripsService.findViewableTrip(viewer, tripId);
    return this.routeOf(tripId);
  }

  async signals(viewer: Viewer, tripId: Types.ObjectId) {
    await this.tripsService.findViewableTrip(viewer, tripId);
    return this.signalsOf(tripId);
  }

  // ---------- the same, for callers that already decided who may see the trip ----------

  async eventsOf(viewer: Viewer, tripId: Types.ObjectId) {
    return toEventsFor(viewer, await this.repository.findAllEvents({ trip: tripId }, { occurredAt: 1 }));
  }

  async eventsOfDriver(driver: Viewer) {
    return toEventsFor(driver, await this.repository.findAllEvents({ driver: driver._id }, { occurredAt: 1 }));
  }

  async routeOf(tripId: Types.ObjectId) {
    const { startedAt } = await this.requireTrip(tripId);
    const count = await this.tripRouteRepository.countPoints(tripId, {});
    const step = Math.max(1, Math.ceil(count / MAX_ROUTE_POINTS));
    const route = {
      tripId: tripId.toString(),
      geometry: { type: 'LineString', coordinates: [] as [number, number][] },
      timestampsMs: [] as number[],
      speedsKmh: [] as number[],
    };
    let index = 0;
    let speed = 0; // the last known one, where a reading has none
    for await (const point of this.tripRouteRepository.streamPoints(tripId, {})) {
      speed = point.speedKmh ?? speed;
      if (index++ % step && index !== count) continue; // the last point is always kept
      route.geometry.coordinates.push([point.longitude, point.latitude]);
      route.timestampsMs.push(Math.max(0, point.recordedAt.getTime() - startedAt.getTime()));
      route.speedsKmh.push(speed);
    }
    return route;
  }

  async signalsOf(tripId: Types.ObjectId) {
    const { startedAt } = await this.requireTrip(tripId);
    return chartSignals(tripId.toString(), startedAt, this.batchRepository.streamBatches(tripId));
  }

  async report(viewer: Viewer, tripId: Types.ObjectId) {
    const trip = await this.tripsWebService.getTrip(viewer, tripId);
    if (trip.status !== TripStatus.COMPLETED) {
      throw conflict('errors.reportNotReady', 'The report is ready once the trip is completed');
    }
    const row = await this.requireTrip(tripId);
    const [events, earlier] = await Promise.all([
      this.eventsOf(viewer, tripId),
      this.repository.findEarlierTrips(row.organization!, row.driver, row.startedAt, EARLIER_TRIPS),
    ]);
    return {
      trip,
      ...buildReport(trip.score?.value ?? 0, events, earlier, row.detection?.evaluated),
      generatedAt: new Date().toISOString(),
    };
  }

  /** A driving school's verdict on a trainee's trip; replaces an earlier one. */
  async decide(viewer: Viewer, tripId: Types.ObjectId, { result, notes }: DecisionDto) {
    await this.evaluationsService.decide(viewer, tripId, {
      result: result === 'PASS' ? EvaluationResult.PASS : EvaluationResult.FAIL,
      notes,
    });
    return this.tripsWebService.getTrip(viewer, tripId);
  }

  /** The trip is scored again without the false detections. */
  async review(viewer: Viewer, eventId: Types.ObjectId, { status, comment }: ReviewDto) {
    await this.tripsService.reviewEvent(viewer, eventId, { status, comment, action: null, reply: null });
    return this.event(viewer, eventId);
  }

  async event(viewer: Viewer, eventId: Types.ObjectId) {
    const [event] = toEventsFor(viewer, await this.repository.findAllEvents({ _id: eventId }, { occurredAt: 1 }));
    if (!event) throw notFound('Event not found');
    return event;
  }

  /** The driver's own incident that costs points, once. */
  async dispute(driver: Viewer, eventId: Types.ObjectId, comment: string) {
    const incident = await this.incidentsService.findById(eventId);
    if (!incident?.driver.equals(driver._id)) throw notFound('Event not found');
    if (incident.dispute) throw conflict('events.errors.alreadyDisputed', 'You already disputed this event');
    if (incident.pointsDeducted <= 0 || incident.review.status === ReviewStatus.FALSE_POSITIVE) {
      throw conflict('events.errors.notCounted', 'This event costs no points');
    }
    await this.incidentsService.dispute(driver._id, eventId, comment);
    return incident;
  }

  private async requireTrip(tripId: Types.ObjectId) {
    const trip = await this.tripsRepository.findOne({ _id: tripId }, 'startedAt organization driver detection');
    if (!trip) throw notFound('Trip not found');
    return trip;
  }
}

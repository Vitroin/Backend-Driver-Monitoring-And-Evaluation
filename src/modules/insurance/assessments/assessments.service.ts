import { notFound } from '@common/errors';
import type { Viewer } from '@modules/access';
import { requireOrganization } from '@modules/organizations/require-organization';
import { TripDetailsService } from '@modules/trips/web/trip-details.service';
import { TripsWebService } from '@modules/trips/web/trips-web.service';
import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import type { AssessmentsQueryDto } from '../insurance.dto';
import { InsuranceRecordsService } from '../insurance-records.service';

@Injectable()
export class AssessmentsService {
  constructor(
    private readonly records: InsuranceRecordsService,
    private readonly tripDetailsService: TripDetailsService,
    private readonly tripsWebService: TripsWebService,
  ) {}

  async list(employee: Viewer, { status }: AssessmentsQueryDto) {
    const organization = requireOrganization(employee.organization);
    await this.records.refresh({ organization });
    const filter = { organization, ...(status && { status }) };
    return this.records.describeAssessments(await this.records.assessments.find(filter).sort({ createdAt: -1 }).exec());
  }

  async get(employee: Viewer, id: Types.ObjectId) {
    return this.records.describeDetail(await this.records.assessment(employee, id));
  }

  /** One trip the client started for this assessment, once it is processed. Any other trip is a 404. */
  async trip(employee: Viewer, id: Types.ObjectId, tripId: Types.ObjectId) {
    const assessment = await this.records.assessment(employee, id);
    const { assessment: described, trips } = await this.records.describeDetail(assessment);
    const trip = trips.find(({ _id }) => _id === tripId.toString());
    if (!trip || trip.state === 'RECORDING') throw notFound('Trip not found');
    const [{ settings }, events, route] = await Promise.all([
      this.tripsWebService.describeOne(assessment.organization, tripId),
      this.tripDetailsService.eventsOf(employee, tripId),
      this.tripDetailsService.routeOf(tripId),
    ]);
    return {
      driver: described.driver,
      trip,
      speedLimitKmh: settings.speedLimitKmh,
      events: events.map((event) => ({ ...event, clipUrl: null })), // insurers get no video
      route,
    };
  }
}

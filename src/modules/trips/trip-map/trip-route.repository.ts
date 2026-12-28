import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { TripRoutePoint } from './trip-route-point.model';

export type RoutePointRow = Pick<
  TripRoutePoint,
  'recordedAt' | 'latitude' | 'longitude' | 'speedKmh' | 'speedLimitKmh' | 'headingDeg'
>;
export type RouteTimeRange = { from?: Date; to?: Date };

@Injectable()
export class TripRouteRepository extends BaseRepository<TripRoutePoint> {
  constructor(@InjectModel(TripRoutePoint.name) private readonly routePointModel: Model<TripRoutePoint>) {
    super(routePointModel);
  }

  countPoints(tripId: Types.ObjectId, range: RouteTimeRange): Promise<number> {
    return this.routePointModel.countDocuments(this.rangeFilter(tripId, range)).exec();
  }

  // The trip's GPS fixes in chronological order, streamed in batches so a long trip is never all in memory at once
  streamPoints(tripId: Types.ObjectId, range: RouteTimeRange): AsyncIterable<RoutePointRow> {
    return this.routePointModel
      .find(this.rangeFilter(tripId, range))
      .select('recordedAt latitude longitude speedKmh speedLimitKmh headingDeg -_id')
      .sort({ recordedAt: 1 })
      .lean<RoutePointRow>()
      .cursor();
  }

  /** Adds GPS fixes; one the trip already has at the same moment is left as it is. */
  async addPoints(points: TripRoutePoint[]): Promise<void> {
    if (!points.length) return;
    await this.routePointModel.bulkWrite(
      points.map(({ trip, recordedAt, ...point }) => ({
        updateOne: { filter: { trip, recordedAt }, update: { $setOnInsert: point }, upsert: true },
      })),
      { ordered: false },
    );
  }

  private rangeFilter(tripId: Types.ObjectId, { from, to }: RouteTimeRange): QueryFilter<TripRoutePoint> {
    const filter: QueryFilter<TripRoutePoint> = { trip: tripId };
    if (from || to) filter.recordedAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
    return filter;
  }
}

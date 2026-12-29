import type { DataResponseDto } from '@common';
import { EvaluationResult, Permission, TripStatus } from '@common/enums';
import { effectivePermissions, type Viewer } from '@modules/access';
import { Organization } from '@modules/organizations/organization.model';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { roundToOneDecimal } from '../helpers/trip-scoring';
import { Trip } from '../trips.model';
import { TripsService } from '../trips.service';
import type { DecideTripDto, EvaluationsQueryDto } from './evaluation.dto';
import type { DriverEvaluationsDto, TripEvaluationDto } from './evaluation.response';

// Same default as OrganizationSettings.passThreshold, for organizations saved before settings existed
const DEFAULT_PASS_THRESHOLD = 75;

const EVALUATION_FIELDS = 'code status startedAt score organization decision';

type EvaluationRow = Pick<Trip, 'code' | 'status' | 'startedAt' | 'score'> & {
  organization: Types.ObjectId; // evaluations are for organizations' trips only
  _id: Types.ObjectId;
  decision: {
    result: EvaluationResult;
    notes: string;
    evaluator: { _id: Types.ObjectId; fullName?: string } | null;
    decidedAt: Date;
  } | null;
};

/**
 * Evaluator decisions (driving schools): a pass/fail verdict with notes on one completed trip, judged against
 * the school's passThreshold. Who may see a trip is TripsService's rule; deciding also needs EVALUATIONS_MANAGE,
 * which only driving schools offer, so fleets and insurers get a 403.
 */
@Injectable()
export class EvaluationsService {
  constructor(
    @InjectModel(Trip.name) private readonly tripModel: Model<Trip>,
    @InjectModel(Organization.name) private readonly organizationModel: Model<Organization>,
    private readonly tripsService: TripsService,
  ) {}

  async decide(viewer: Viewer, tripId: Types.ObjectId, dto: DecideTripDto): Promise<DataResponseDto<TripEvaluationDto>> {
    if (!effectivePermissions(viewer).includes(Permission.EVALUATIONS_MANAGE)) {
      throw new ForbiddenException('Needs evaluations_manage');
    }
    await this.tripsService.findViewableTrip(viewer, tripId); // 404 outside the viewer's scope

    const trip = await this.tripModel.findById(tripId, 'status score', { autopopulate: false }).lean().exec();
    if (!trip) throw new NotFoundException('Trip not found');
    if (trip.status !== TripStatus.COMPLETED || trip.score === null) {
      throw new ConflictException('Only completed, scored trips can be evaluated');
    }

    await this.tripModel
      .updateOne(
        { _id: tripId },
        { $set: { decision: { result: dto.result, notes: dto.notes, evaluator: viewer._id, decidedAt: new Date() } } },
      )
      .exec();

    return { message: 'Decision saved', data: await this.evaluationOf(tripId) };
  }

  /** The trip's score against the pass threshold and its decision. Anyone who can see the trip, the driver included. */
  async getEvaluation(viewer: Viewer, tripId: Types.ObjectId): Promise<DataResponseDto<TripEvaluationDto>> {
    await this.tripsService.findViewableTrip(viewer, tripId);
    return { message: 'Trip evaluation', data: await this.evaluationOf(tripId) };
  }

  /** One driver's evaluated trips (newest decision first) and their pass/fail totals. */
  async listForDriver(
    viewer: Viewer,
    driverId: string,
    { page, limit }: EvaluationsQueryDto,
  ): Promise<DataResponseDto<DriverEvaluationsDto>> {
    const driver = new Types.ObjectId(await this.tripsService.resolveDashboardDriver(viewer, driverId));
    const filter = { driver, decision: { $ne: null } };

    const [rows, total, counts] = await Promise.all([
      this.findRows(filter)
        .sort({ 'decision.decidedAt': -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.tripModel.countDocuments(filter).exec(),
      this.tripModel
        .aggregate<{ _id: EvaluationResult; count: number }>([
          { $match: filter },
          { $group: { _id: '$decision.result', count: { $sum: 1 } } },
        ])
        .exec(),
    ]);

    const thresholds = await this.thresholds(rows.map((row) => row.organization));
    const passed = counts.find((c) => c._id === EvaluationResult.PASS)?.count ?? 0;
    const failed = counts.find((c) => c._id === EvaluationResult.FAIL)?.count ?? 0;
    const evaluated = passed + failed;

    return {
      message: 'Driver evaluations',
      data: {
        summary: { evaluated, passed, failed, passRate: evaluated ? roundToOneDecimal((passed / evaluated) * 100) : null },
        evaluations: rows.map((row) => toEvaluation(row, thresholds.get(row.organization.toString()))),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }

  private async evaluationOf(tripId: Types.ObjectId): Promise<TripEvaluationDto> {
    const [row] = await this.findRows({ _id: tripId }).limit(1).exec();
    if (!row) throw new NotFoundException('Trip not found');
    const thresholds = await this.thresholds([row.organization]);
    return toEvaluation(row, thresholds.get(row.organization.toString()));
  }

  // autopopulate is off: the trip's incidents virtual isn't needed here
  private findRows(filter: Record<string, unknown>) {
    return this.tripModel
      .find(filter, EVALUATION_FIELDS, { autopopulate: false })
      .populate({ path: 'decision.evaluator', select: 'fullName' })
      .lean<EvaluationRow[]>();
  }

  /** passThreshold per organization id. Read live, so a changed threshold applies to every evaluation at once. */
  private async thresholds(organizationIds: Types.ObjectId[]): Promise<Map<string, number>> {
    const ids = [...new Set(organizationIds.map((id) => id.toString()))];
    if (!ids.length) return new Map();
    const organizations = await this.organizationModel
      .find({ _id: { $in: ids } }, 'settings.passThreshold')
      .lean<{ _id: Types.ObjectId; settings?: { passThreshold?: number } }[]>()
      .exec();
    return new Map(organizations.map((o) => [o._id.toString(), o.settings?.passThreshold ?? DEFAULT_PASS_THRESHOLD]));
  }
}

export function toEvaluation(row: EvaluationRow, passThreshold = DEFAULT_PASS_THRESHOLD): TripEvaluationDto {
  const { decision } = row;
  return {
    tripId: row._id.toString(),
    code: row.code,
    status: row.status,
    startedAt: row.startedAt.toISOString(),
    score: row.score,
    passThreshold,
    meetsStandard: typeof row.score === 'number' ? row.score >= passThreshold : null,
    decision: decision
      ? {
          result: decision.result,
          notes: decision.notes ?? '',
          evaluator: decision.evaluator
            ? { _id: decision.evaluator._id.toString(), name: decision.evaluator.fullName ?? null }
            : null,
          decidedAt: decision.decidedAt.toISOString(),
        }
      : null,
  };
}

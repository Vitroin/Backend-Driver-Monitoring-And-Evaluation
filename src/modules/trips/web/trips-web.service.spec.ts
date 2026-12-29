import { IncidentType, Permission, ReviewStatus, TripStatus, UserRole } from '@common/enums';
import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { eventsQuerySchema, tripsListQuerySchema } from './trips-web.dto';
import { summarizeTrips, toEventDto } from './trips-web.mapper';
import { TripsWebService } from './trips-web.service';

describe('TripsWebService', () => {
  const org = new Types.ObjectId();
  const ownerId = new Types.ObjectId();
  const organization = {
    _id: org,
    name: 'Hambozo',
    organizationOwner: ownerId,
    settings: { passThreshold: 75, speedLimitKmh: 40 },
  };
  const owner = { _id: ownerId, role: UserRole.SCHOOL_ADMINISTRATOR, organization: org };
  const driver = { _id: new Types.ObjectId(), fullName: 'Ana', email: 'ana@example.com' };

  const repository = { findTrips: vi.fn(), findEvents: vi.fn(), findScoredTrips: vi.fn(), searchFilter: vi.fn() };
  const tripsService = { listMatch: vi.fn() };
  const incidents = { findTripIds: vi.fn() };
  const access = { resolveScope: vi.fn(), findAssignedDrivers: vi.fn() };
  const organizations = { getById: vi.fn() };
  const users = { findDrivers: vi.fn() };
  const service = new TripsWebService(
    repository as never,
    tripsService as never,
    incidents as never,
    access as never,
    organizations as never,
    users as never,
  );
  const list = (query: object = {}) => service.listTrips(owner, tripsListQuerySchema.parse(query));

  beforeEach(() => {
    vi.resetAllMocks();
    organizations.getById.mockResolvedValue(organization);
    tripsService.listMatch.mockResolvedValue({ organization: org });
    repository.findTrips.mockResolvedValue({ trips: [], total: 0 });
  });

  it('gives a new school empty lists, not errors', async () => {
    access.resolveScope.mockResolvedValue({ kind: 'organization', organization: org });
    users.findDrivers.mockResolvedValue([]);
    repository.findEvents.mockResolvedValue([]);
    expect(await list()).toEqual({ data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } });
    expect(await service.listDrivers(owner)).toEqual([]);
    expect(await service.listEvents(owner, eventsQuerySchema.parse({ limit: '200', minSeverity: '2' }))).toEqual([]);
  });

  it('only narrows what the viewer may see', async () => {
    const scope = { _id: { $in: [] } };
    tripsService.listMatch.mockResolvedValue(scope);
    incidents.findTripIds.mockResolvedValue([new Types.ObjectId()]);
    await list({ eventType: IncidentType.SPEEDING, status: 'completed' });
    const [{ $and }] = repository.findTrips.mock.lastCall!;
    expect($and[0]).toBe(scope);
    expect($and).toContainEqual({ status: TripStatus.COMPLETED });
  });

  it('refuses whoever may not see trips', async () => {
    tripsService.listMatch.mockRejectedValue(new ForbiddenException());
    await expect(list()).rejects.toThrow(ForbiddenException);
    expect(repository.findTrips).not.toHaveBeenCalled();
  });

  it('sorts by the stored field and includes the whole last day', async () => {
    await list({ sort: 'score.value', from: '2026-12-01', to: '2026-12-02' });
    const [{ $and }, page] = repository.findTrips.mock.lastCall!;
    expect(page).toEqual({ field: 'score', direction: 1, page: 1, limit: 10 });
    expect($and).toContainEqual({
      startedAt: { $gte: new Date('2026-12-01T00:00:00Z'), $lte: new Date('2026-12-02T23:59:59.999Z') },
    });
    expect(tripsListQuerySchema.safeParse({ sort: 'passwordHash' }).success).toBe(false);
  });

  it("limits to a manager's drivers, but an owner's own list has everyone", async () => {
    const manager = new Types.ObjectId().toString();
    access.findAssignedDrivers.mockResolvedValue([driver._id]);
    await list({ managerId: manager });
    expect(repository.findTrips.mock.lastCall![0].$and).toContainEqual({ driver: { $in: [driver._id] } });
    access.findAssignedDrivers.mockClear();
    await list({ managerId: ownerId.toString() });
    expect(access.findAssignedDrivers).not.toHaveBeenCalled();
  });

  it('shows a planned trip without a start, score or end', async () => {
    const startedAt = new Date('2026-12-30T08:00:00Z');
    const planned = {
      _id: new Types.ObjectId(),
      organization: org,
      driver: driver._id,
      driverUser: driver,
      vehicle: 'Car 1',
      vehicleId: null,
      status: TripStatus.PLANNED,
      startedAt,
      createdAt: new Date(),
      speedLimitKmh: 40,
      durationSeconds: null,
      distanceKm: null,
      score: null,
      counts: [],
      decision: null,
      detection: null,
    };
    repository.findTrips.mockResolvedValue({ trips: [planned], total: 1 });
    const { data } = await list();
    expect(data[0]).toMatchObject({
      createdAt: startedAt.toISOString(),
      startedAt: null,
      endedAt: null,
      score: null,
      driver: { name: 'Ana' },
      vehicle: { label: 'Car 1' },
      settings: { passThreshold: 75 },
    });
  });

  it('hides the staff comment on an event from the driver', async () => {
    const review = { status: ReviewStatus.CONFIRMED, reviewer: null, comment: 'Careless again', reviewedAt: null };
    const event = {
      _id: new Types.ObjectId(),
      trip: new Types.ObjectId(),
      driver: driver._id,
      type: IncidentType.SPEEDING,
      occurredAt: new Date(),
      location: null,
      penalty: null,
      dispute: null,
      review,
    };
    repository.findEvents.mockResolvedValue([event]);
    const query = eventsQuerySchema.parse({});
    expect((await service.listEvents(owner, query))[0].review.comment).toBe('Careless again');
    expect((await service.listEvents({ ...owner, role: UserRole.DRIVER }, query))[0].review.comment).toBeNull();
  });

  it('lists the assigned drivers of staff without DRIVERS_VIEW, new ones with empty figures', async () => {
    access.resolveScope.mockResolvedValue({ kind: 'drivers', organization: org, drivers: [driver._id] });
    users.findDrivers.mockResolvedValue([driver]);
    repository.findScoredTrips.mockResolvedValue([]);
    const viewer = { ...owner, role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.TRIPS_VIEW] };
    const [ana] = await service.listDrivers(viewer);
    expect(users.findDrivers).toHaveBeenCalledWith(org, [driver._id]);
    expect(ana).toMatchObject({
      name: 'Ana',
      organization: { name: 'Hambozo' },
      longTermScore: null,
      tripCount: 0,
      recentScores: [],
    });
  });
});

describe('the web app shapes', () => {
  const trip = (score: number, daysAgo: number) => ({
    _id: new Types.ObjectId(),
    driver: new Types.ObjectId(),
    score,
    distanceKm: 2,
    durationSeconds: 600,
    startedAt: new Date(Date.now() - daysAgo * 86_400_000),
  });

  it('adds up trips given newest first', () => {
    const figures = summarizeTrips([trip(90, 1), trip(90, 2), trip(90, 3), trip(80, 4)]);
    expect(figures).toMatchObject({
      tripCount: 4,
      totalDistanceM: 8000,
      totalDurationSec: 2400,
      trendDelta: 10,
      riskLevel: 'low',
    });
    expect(figures.recentScores).toEqual([80, 90, 90, 90]);
    expect(summarizeTrips([trip(90, 1), trip(90, 2), trip(90, 3)]).trendDelta).toBeNull();
  });

  it('describes an event, with null for what was not recorded', () => {
    const occurredAt = new Date('2026-12-29T10:00:05Z');
    const event = toEventDto({
      _id: new Types.ObjectId(),
      trip: new Types.ObjectId(),
      driver: new Types.ObjectId(),
      driverUser: { fullName: 'Ana' },
      type: IncidentType.HARSH_BRAKING,
      severity: 2,
      occurredAt,
      tripStartedAt: new Date('2026-12-29T10:00:00Z'),
      durationMs: 1500,
      location: null,
      pointsDeducted: 3,
      penalty: null,
      clipUrl: null,
      review: { status: ReviewStatus.PENDING, reviewer: null, comment: null, reviewedAt: null },
      dispute: null,
    } as never);
    expect(event).toMatchObject({
      driver: { name: 'Ana' },
      category: 'driving_action',
      offsetMs: 5000,
      endedAt: '2026-12-29T10:00:06.500Z',
      location: null,
      confidence: null,
      penalty: 3,
      correlated: false,
    });
  });
});

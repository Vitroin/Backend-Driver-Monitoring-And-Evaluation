import { TripRisk, UserRole, UserStatus, VehicleStatus } from '@common/enums';
import { NO_DRIVING } from '@modules/trips/stats/trip-stats.service';
import { Types } from 'mongoose';
import { FleetService } from './fleet.service';
import { fleetOverviewSchema } from './response';

describe('FleetService', () => {
  const organization = new Types.ObjectId();
  const viewer = { _id: new Types.ObjectId(), role: UserRole.FLEET_MANAGER, organization };
  const query = { days: 30 };
  const person = (fullName: string, status = UserStatus.ACTIVE) => ({ _id: new Types.ObjectId(), fullName, status });
  const stats = (over: object) => ({ ...NO_DRIVING, trips: 4, distanceKm: 200, averageScore: 80, incidentsPer100Km: 2, ...over });
  const perDriver = (entries: [{ _id: Types.ObjectId }, object][]) =>
    tripStats.per.mockResolvedValue(new Map(entries.map(([driver, value]) => [driver._id.toString(), stats(value)])));

  const access = { resolveScope: vi.fn() };
  const tripStats = { overall: vi.fn(), per: vi.fn() };
  const users = { findDrivers: vi.fn() };
  const vehicles = { list: vi.fn() };
  const service = new FleetService(access as never, tripStats as never, users as never, vehicles as never);

  beforeEach(() => {
    vi.resetAllMocks();
    access.resolveScope.mockResolvedValue({ kind: 'organization', organization });
    tripStats.overall.mockResolvedValue(NO_DRIVING);
    tripStats.per.mockResolvedValue(new Map());
    users.findDrivers.mockResolvedValue([]);
    vehicles.list.mockResolvedValue({ data: [] });
  });

  it('ranks by incidents per 100 km, shares equal ranks, and does not rank short distances', async () => {
    const [a, b, c, d, e] = ['A', 'B', 'C', 'D', 'E'].map((name) => person(name));
    users.findDrivers.mockResolvedValue([a, b, c, d, e]);
    perDriver([
      [a, { incidentsPer100Km: 5 }],
      [b, { incidentsPer100Km: 1 }],
      [c, { incidentsPer100Km: 1 }],
      [d, { incidentsPer100Km: 0, distanceKm: 99.9 }],
    ]);
    const { data } = await service.drivers(viewer, query);
    expect(data.map(({ name, rank }) => [name, rank])).toEqual([['B', 1], ['C', 1], ['A', 3], ['D', null], ['E', null]]);
    expect(data[4]).toMatchObject({ trips: 0, averageScore: null, risk: null });
  });

  it('lists only high-risk drivers, lowest score first, and leaves out deactivated ones', async () => {
    const [low, lower, fine, gone] = [person('Low'), person('Lower'), person('Fine'), person('Gone', UserStatus.INACTIVE)];
    users.findDrivers.mockResolvedValue([low, lower, fine, gone]);
    perDriver([[low, { averageScore: 64.9 }], [lower, { averageScore: 40 }], [fine, { averageScore: 65 }], [gone, { averageScore: 10 }]]);
    const { data } = await service.overview(viewer, query);
    expect(data.highRiskDrivers.map((driver) => driver.name)).toEqual(['Lower', 'Low']);
    expect(data.drivers).toBe(3);
  });

  it('compares the score with the period before, and counts vehicles without retired ones', async () => {
    tripStats.overall.mockResolvedValueOnce(stats({ averageScore: 82.3 })).mockResolvedValueOnce(stats({ averageScore: 80 }));
    vehicles.list.mockResolvedValue({
      data: [VehicleStatus.ACTIVE, VehicleStatus.ACTIVE, VehicleStatus.MAINTENANCE, VehicleStatus.RETIRED].map((status) => ({ status })),
    });
    const { data } = await service.overview(viewer, query);
    expect(data).toMatchObject({ scoreChange: 2.3, vehicles: 3 });
    expect(fleetOverviewSchema.safeParse(data).success).toBe(true);

    const [[, from], [, previousFrom, previousTo]] = tripStats.overall.mock.calls;
    const dayMs = 24 * 60 * 60 * 1000;
    expect(Math.abs(previousTo - from)).toBeLessThan(1000);
    expect(Math.round((previousTo - previousFrom) / dayMs)).toBe(30);
  });

  it('has no score change when the period before is empty', async () => {
    tripStats.overall.mockResolvedValueOnce(stats({})).mockResolvedValueOnce(NO_DRIVING);
    expect((await service.overview(viewer, query)).data.scoreChange).toBeNull();
  });

  it('keeps a manager to their assigned drivers', async () => {
    const drivers = [new Types.ObjectId()];
    access.resolveScope.mockResolvedValue({ kind: 'drivers', organization, drivers });
    await service.drivers(viewer, query);
    expect(users.findDrivers).toHaveBeenCalledWith(organization, drivers);
    expect(tripStats.per).toHaveBeenCalledWith('driver', { organization, driver: { $in: drivers } }, expect.anything());
  });

  it('shows unused vehicles too, and is a 404 without an organization', async () => {
    vehicles.list.mockResolvedValue({ data: [{ _id: 'v1', label: 'Van 1', plate: null, status: VehicleStatus.ACTIVE }] });
    expect((await service.vehicles(viewer, query)).data).toEqual([
      { _id: 'v1', label: 'Van 1', plate: null, status: VehicleStatus.ACTIVE, ...NO_DRIVING },
    ]);
    access.resolveScope.mockResolvedValue({ kind: 'none' });
    await expect(service.vehicles(viewer, query)).rejects.toMatchObject({ status: 404 });
  });

  it('gives each driver a risk level from their average', async () => {
    const driver = person('A');
    users.findDrivers.mockResolvedValue([driver]);
    perDriver([[driver, { averageScore: 90 }]]);
    expect((await service.drivers(viewer, query)).data[0].risk).toBe(TripRisk.LOW);
  });
});

import { IncidentType, TripStatus, UserRole } from '@common/enums';
import { Types } from 'mongoose';
import { ClientReportService } from '../client-report/client-report.service';
import { ClientStatus } from '../clients/client.model';

describe('ClientReportService', () => {
  const [organization, driver, clientId, night, day, short] = Array.from({ length: 6 }, () => new Types.ObjectId());
  const employee = { _id: new Types.ObjectId(), role: UserRole.INSURANCE_MANAGER, organization };
  const trip = (_id: Types.ObjectId, startedAt: string, distanceKm: number, topSpeedKmh: number | null, score: number) => ({
    _id,
    status: TripStatus.COMPLETED,
    startedAt: new Date(startedAt),
    distanceKm,
    durationSeconds: 1800,
    topSpeedKmh,
    score,
  });

  const clientTrips = { findClientSharingTrips: vi.fn() };
  const trips = { findOfDrivers: vi.fn() };
  const incidents = { getScopedIncidents: vi.fn() };
  const service = new ClientReportService(clientTrips as never, trips as never, incidents as never);

  beforeEach(() => {
    vi.resetAllMocks();
    clientTrips.findClientSharingTrips.mockResolvedValue({ driver, minTripKm: 5, status: ClientStatus.UNDER_REVIEW });
    trips.findOfDrivers.mockResolvedValue([
      trip(night, '2026-12-03T20:30:00Z', 30, 95, 80), // 22:30 in Egypt
      trip(day, '2026-12-02T10:00:00Z', 10, null, 91),
      trip(short, '2026-12-01T10:00:00Z', 2, 140, 10),
    ]);
    const byType = [{ type: IncidentType.SPEEDING, count: 2, pointsLost: 9.000001 }];
    incidents.getScopedIncidents.mockResolvedValue({ data: { total: 2, byType, incidents: [] } });
  });

  it('adds up only the valid trips', async () => {
    const { data } = await service.get(employee, clientId);
    expect(incidents.getScopedIncidents).toHaveBeenCalledWith({ driver, trip: { $in: [night, day] } }, { limit: 1 });
    expect(data).toEqual({
      trips: 2,
      nightTrips: 1,
      firstTripAt: '2026-12-02T10:00:00.000Z',
      lastTripAt: '2026-12-03T20:30:00.000Z',
      distanceKm: 40,
      durationSeconds: 3600,
      averageSpeedKmh: 40,
      topSpeedKmh: 95,
      averageScore: 85.5,
      incidents: 2,
      incidentsPer100Km: 5,
      incidentsByType: [{ type: IncidentType.SPEEDING, count: 2, pointsLost: 9 }],
    });
  });

  it('leaves out what cannot be calculated when nothing was measured', async () => {
    clientTrips.findClientSharingTrips.mockResolvedValue({ driver, minTripKm: 0, status: ClientStatus.UNDER_REVIEW });
    trips.findOfDrivers.mockResolvedValue([{ ...trip(day, '2026-12-02T10:00:00Z', 0, null, 100), durationSeconds: 0 }]);
    const { data } = await service.get(employee, clientId);
    expect(data).toMatchObject({ averageSpeedKmh: null, topSpeedKmh: null, incidentsPer100Km: null });
  });

  it('is not ready while the client still has trips to drive', async () => {
    clientTrips.findClientSharingTrips.mockResolvedValue({ driver, minTripKm: 5, status: ClientStatus.IN_PROGRESS });
    await expect(service.get(employee, clientId)).rejects.toMatchObject({ status: 409 });
    expect(trips.findOfDrivers).not.toHaveBeenCalled();
  });
});

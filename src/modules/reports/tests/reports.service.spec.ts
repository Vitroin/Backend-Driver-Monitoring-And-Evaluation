import { IncidentType, TripStatus } from '@common/enums';
import { buildUser } from '../../../../test/factories/user.factory';
import type { DriverReportData } from '../pdf/driver-report-data';
import { ReportsService } from '../reports.service';

// Visibility and the contents of the report have spec files of their own
describe('ReportsService', () => {
  const incidents = { getMyIncidents: vi.fn() };
  const trips = { averageLongTermScore: vi.fn(), getTotals: vi.fn(), filterTrips: vi.fn() };
  const fastApi = { getrecommendations: vi.fn() };
  const service = new ReportsService(incidents as never, trips as never, fastApi as never, {} as never);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    incidents.getMyIncidents.mockResolvedValue({ data: { total: 0, byType: [] } });
    trips.averageLongTermScore.mockResolvedValue([{ averageScore: 81.6 }]);
    trips.getTotals.mockResolvedValue({ data: { trips: 2, durationSeconds: 1830 } });
    trips.filterTrips.mockResolvedValue({ data: { trips: [] } });
  });

  describe('recommendations', () => {
    const recommendations = async () => (await service.buildReportData(buildUser())).recommendations;

    it('come from the AI service, keeping only texts', async () => {
      fastApi.getrecommendations.mockResolvedValue({ recommendations: ['Brake earlier', 5, null] });
      await expect(recommendations()).resolves.toEqual(['Brake earlier']);
    });

    it('are left out when the AI service has none yet, or is down', async () => {
      fastApi.getrecommendations.mockResolvedValueOnce({ success: true, message: 'placeholder' });
      await expect(recommendations()).resolves.toEqual([]);
      fastApi.getrecommendations.mockRejectedValueOnce(new Error('fetch failed'));
      await expect(recommendations()).resolves.toEqual([]);
    });
  });

  it('rounds the totals', async () => {
    await expect(service.buildReportData(buildUser())).resolves.toMatchObject({
      averageScore: 82,
      totalTrips: 2,
      totalDrivingMinutes: 31,
    });
  });

  it.each(['en', 'ar'] as const)('renders a PDF (%s)', async (language) => {
    const report: DriverReportData = {
      driverId: 'id',
      driverName: 'Youssef Nabil',
      averageScore: 82,
      totalTrips: 1,
      totalIncidents: 1,
      totalDrivingMinutes: 31,
      incidents: [{ type: IncidentType.SPEEDING, count: 1, pointsLost: 4 }],
      trips: [
        { startedAt: new Date(), durationMinutes: 31, score: 82, status: TripStatus.COMPLETED, incidentCount: 1 },
      ],
      recommendations: [],
    };
    const pdf = await service.renderPdf(report, language);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  });
});

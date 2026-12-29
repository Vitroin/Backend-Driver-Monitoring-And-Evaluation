import { IncidentType, ReviewStatus, TripStatus } from '@common/enums';
import { rtlPdfMake, spaceNumbers } from '../pdf/rtl-pdfmake';
import { ReportsService } from '../reports.service';

describe('driver report', () => {
  const startedAt = new Date('2026-12-03T10:00:00.000Z');
  const incidents = [{ type: IncidentType.HARSH_BRAKING, count: 2, pointsLost: 8 }];
  const trips = {
    averageLongTermScore: vi.fn().mockResolvedValue([{ averageScore: 82.4 }]),
    getTotals: vi.fn().mockResolvedValue({ data: { trips: 1, durationSeconds: 1920 } }),
    filterTrips: vi.fn().mockResolvedValue({
      data: {
        trips: [
          {
            startedAt,
            durationSeconds: 1920,
            score: 84,
            status: TripStatus.COMPLETED,
            incidents: [
              { review: { status: ReviewStatus.PENDING } },
              { review: { status: ReviewStatus.CONFIRMED } },
              { review: { status: ReviewStatus.FALSE_POSITIVE } },
            ],
          },
        ],
      },
    }),
  };
  const incidentsService = { getMyIncidents: vi.fn().mockResolvedValue({ data: { total: 2, byType: incidents } }) };
  const fastApi = { getrecommendations: vi.fn().mockResolvedValue({}) };
  const service = new ReportsService(incidentsService as never, trips as never, fastApi as never, {} as never);
  const build = () => service.buildReportData({ id: 'driver-id', fullName: 'Sample Driver' } as never);

  it("leaves false detections out of a trip's incident count, like the totals", async () => {
    const report = await build();
    expect(report.trips[0].incidentCount).toBe(2);
    expect(report.totalIncidents).toBe(2);
  });

  // Every text of the document given to pdfmake
  const textsOf = async (language: 'en' | 'ar') => {
    const createPdf = vi.spyOn(rtlPdfMake, 'createPdf').mockReturnValue({ write: () => Promise.reject(new Error('stop')) });
    await service.renderPdf(await build(), language).catch(() => undefined);
    const { content } = createPdf.mock.calls[0][0] as { content: unknown };
    createPdf.mockRestore();
    return JSON.stringify(content);
  };

  it('translates the period, incident types, statuses and dates in Arabic', async () => {
    const texts = await textsOf('ar');
    for (const arabic of ['كل الرحلات', 'فرملة مفاجئة', 'مكتملة', 'ديسمبر']) expect(texts).toContain(arabic);
    for (const english of ['All time', 'harsh', 'completed', 'Dec']) expect(texts).not.toContain(english);
  });

  it('uses no Arabic digits, which pdfmake-rtl prints backwards', async () => {
    expect(await textsOf('ar')).not.toMatch(/[٠-٩]/);
  });

  it('draws Arabic text with numbers word by word, so its spaces stay in place', () => {
    const doc = spaceNumbers({ content: ['29 ديسمبر', 'Car 12'], footer: () => ({ text: 'سري 1/2' }) }) as {
      content: unknown[];
      footer: () => unknown;
    };
    expect(doc.content).toEqual([{ text: [{ text: '29' }, { text: ' ' }, { text: 'ديسمبر' }] }, 'Car 12']);
    expect(doc.footer()).toEqual({ text: [{ text: 'سري' }, { text: ' ' }, { text: '1/2' }] });
  });

  it('keeps the English report as it was', async () => {
    const texts = await textsOf('en');
    for (const text of ['All time', 'harsh braking', 'completed', '3 Dec 2026']) expect(texts).toContain(text);
  });
});

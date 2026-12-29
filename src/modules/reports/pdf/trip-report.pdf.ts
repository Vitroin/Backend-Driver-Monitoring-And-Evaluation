import type { TripDetailsService } from '@modules/trips/web/trip-details.service';
import type { ReportLanguage } from './driver-report-data';
import { FEEDBACK_TEXTS } from './feedback-texts';
import { reportTranslations } from './report-translations';

export type TripReport = Awaited<ReturnType<TripDetailsService['report']>>;
type Feedback = TripReport['feedback']['strengths'][number];

const TEXT = {
  en: {
    title: 'Trip Report',
    driver: 'Driver',
    vehicle: 'Vehicle',
    date: 'Date',
    distance: 'Distance',
    km: 'km',
    topSpeed: 'Top speed',
    limit: 'Speed limit',
    kmh: 'km/h',
    trend: 'Compared with the last trips',
    noEvents: 'No events cost points on this trip.',
    strengths: 'What went well',
    improvements: 'What to improve',
    recommendations: 'Recommendations',
    nothing: 'Nothing to add.',
  },
  ar: {
    title: 'تقرير الرحلة',
    driver: 'السائق',
    vehicle: 'المركبة',
    date: 'التاريخ',
    distance: 'المسافة',
    km: 'كم',
    topSpeed: 'أقصى سرعة',
    limit: 'حد السرعة',
    kmh: 'كم/س',
    trend: 'مقارنة بالرحلات السابقة',
    noEvents: 'لم تُخصم نقاط في هذه الرحلة.',
    strengths: 'ما أحسنت فيه',
    improvements: 'ما يحتاج إلى تحسين',
    recommendations: 'توصيات',
    nothing: 'لا يوجد ما يضاف.',
  },
};

/** The same report as the web page, laid out for pdfmake. */
export function tripReportDocument(report: TripReport, language: ReportLanguage) {
  const t = TEXT[language];
  const labels = reportTranslations[language];
  const isArabic = language === 'ar';
  const { trip, breakdown, feedback, trend } = report;
  // Western digits in Arabic too: pdfmake-rtl prints ٢٧/١٢ backwards
  const date = new Intl.DateTimeFormat(isArabic ? 'ar-EG-u-nu-latn' : 'en-GB', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Africa/Cairo',
  }).format(new Date(trip.startedAt!));
  const table = (widths: string[], body: string[][]) => ({ table: { widths, body }, layout: 'lightHorizontalLines' });
  const list = (items: Feedback[]) => ({
    ul: items.length ? items.map((item) => sentence(item, language)) : [t.nothing],
  });
  const heading = (text: string) => ({ text, style: 'section' });

  return {
    pageSize: 'A4',
    pageMargins: [40, 48, 40, 48],
    ...(isArabic ? { rtl: true } : {}),
    info: { title: `${t.title} - ${trip.driver.name}`, creator: 'Sahi' },
    content: [
      { text: 'SAHI', style: 'brand' },
      { text: t.title, style: 'title' },
      { text: `${labels.score.replace(/Average |متوسط /, '')}: ${trip.score?.value ?? '—'}/100`, style: 'score' },
      table(
        ['35%', '*'],
        [
          [t.driver, trip.driver.name],
          [t.vehicle, trip.vehicle.label],
          [t.date, date],
          [labels.duration, `${Math.round(trip.metrics.durationSec / 60)} ${labels.minutes}`],
          [t.distance, `${(trip.metrics.distanceM / 1000).toFixed(1)} ${t.km}`],
          [t.topSpeed, `${trip.metrics.maxSpeedKmh} ${t.kmh}`],
          [t.limit, `${trip.settings.speedLimitKmh} ${t.kmh}`],
          ...(trend.delta === null ? [] : [[t.trend, `${trend.delta > 0 ? '+' : ''}${trend.delta}`]]),
        ],
      ),
      heading(labels.incidentAnalysis),
      breakdown.length
        ? table(
            ['*', 'auto', 'auto'],
            [
              [labels.type, labels.count, labels.pointsLost],
              ...breakdown.map(({ type, count, penalty }) => [
                labels.incidentTypes[type],
                String(count),
                String(penalty),
              ]),
            ],
          )
        : t.noEvents,
      heading(t.strengths),
      list(feedback.strengths),
      heading(t.improvements),
      list(feedback.improvements),
      heading(t.recommendations),
      list(feedback.recommendations),
    ],
    styles: {
      brand: { fontSize: 11, bold: true, color: '#0E7490', margin: [0, 0, 0, 8] },
      title: { fontSize: 22, bold: true, color: '#0F172A', margin: [0, 0, 0, 4] },
      score: { fontSize: 13, bold: true, color: '#0F172A', margin: [0, 0, 0, 12] },
      section: { fontSize: 13, bold: true, color: '#1E293B', margin: [0, 16, 0, 8] },
    },
    defaultStyle: { font: isArabic ? 'Cairo' : 'Roboto', fontSize: 10, alignment: isArabic ? 'right' : 'left' },
    footer: (page: number, pages: number) => ({
      text: `Sahi | ${labels.confidential} | ${page}/${pages}`,
      alignment: 'center',
      fontSize: 8,
      color: '#64748B',
      margin: [0, 18, 0, 0],
    }),
  };
}

function sentence({ key, params = {} }: Feedback, language: ReportLanguage): string {
  const text = FEEDBACK_TEXTS[language][key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''));
}

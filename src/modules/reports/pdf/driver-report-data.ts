import type { IncidentType, TripStatus } from '@common/enums';

export type ReportLanguage = 'en' | 'ar';

// Everything the driver report PDF shows, in no language yet: renderPdf() translates the types, statuses and dates
export interface DriverReportData {
  driverId: string;
  driverName: string;
  averageScore: number;
  totalTrips: number;
  totalIncidents: number;
  totalDrivingMinutes: number;
  incidents: { type: IncidentType; count: number; pointsLost: number }[];
  trips: { startedAt: Date; durationMinutes: number; score: number; status: TripStatus; incidentCount: number }[];
  recommendations: string[];
}

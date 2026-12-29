import { IncidentSeverity, IncidentType, ReviewStatus } from '@common/enums';
import { Types } from 'mongoose';
import { Incident } from './incidents.model';

// One incident as returned by the repository queries
export type IncidentRow = Pick<
  Incident,
  'trip' | 'driver' | 'type' | 'severity' | 'occurredAt' | 'location' | 'speedKmh' | 'clipUrl' | 'pointsDeducted' | 'review' | 'dispute'
> &
  Partial<Pick<Incident, 'durationMs' | 'verified' | 'peak' | 'threshold' | 'penalty'>> & { _id: Types.ObjectId; driverName?: string | null };

// What findOverview returns: the top incidents + counts for all matching incidents
export type IncidentOverview = {
  incidents: IncidentRow[];
  total: number;
  byType: { type: IncidentType; count: number; pointsLost: number }[];
};

// findOverview's input. `match` is the base filter: one driver ({ driver }) or a DriverScope (scopeMatch()).
export type IncidentOverviewFilter = {
  match: Record<string, unknown>;
  trip?: string | Types.ObjectId;
  since?: Date;
  severities?: IncidentSeverity[];
  reviewStatus?: ReviewStatus; // omitted = everything except false detections
  disputed?: boolean; // only events with an open dispute
};

// findByTrip's input (trip map)
export type TripIncidentFilter = {
  eventType?: IncidentType;
  severity?: IncidentSeverity;
  driver?: string | Types.ObjectId; // only this driver's incidents (ownership check)
};

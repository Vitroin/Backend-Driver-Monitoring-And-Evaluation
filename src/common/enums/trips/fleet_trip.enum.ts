// These three travel to the web app as they are
export enum AlertMode {
  STANDARD = 'STANDARD',
  SILENT = 'SILENT', // a driving school's mock exam: warnings that aren't critical are muted
}

export enum TripOrigin {
  ASSIGNED = 'ASSIGNED', // planned by staff
  DECLARED = 'DECLARED', // declared by a fleet driver
}

/** Fleet rules a trip broke. */
export enum ComplianceFlag {
  OVERWEIGHT = 'OVERWEIGHT',
  HAZMAT_VEHICLE = 'HAZMAT_VEHICLE',
  HAZMAT_DRIVER = 'HAZMAT_DRIVER',
  LICENSE_EXPIRED = 'LICENSE_EXPIRED',
  REGISTRATION_EXPIRED = 'REGISTRATION_EXPIRED',
  INSURANCE_EXPIRED = 'INSURANCE_EXPIRED',
  VEHICLE_NOT_ACTIVE = 'VEHICLE_NOT_ACTIVE',
}

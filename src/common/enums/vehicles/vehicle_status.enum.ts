// Only ACTIVE vehicles can be planned for a trip. RETIRED replaces deleting, so old trips keep their vehicle.
export enum VehicleStatus {
  ACTIVE = 'active',
  MAINTENANCE = 'maintenance',
  OUT_OF_SERVICE = 'out_of_service',
  RETIRED = 'retired',
}

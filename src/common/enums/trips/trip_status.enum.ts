export enum TripStatus {
  COMPLETED = 'completed',
  RECORDING = 'recording',
  UPLOADING = 'uploading',
  PROCESSING = 'processing',
  PLANNED = 'planned',
  FAILED = 'failed',
  CANCELLED = 'cancelled', // planned, never driven
}

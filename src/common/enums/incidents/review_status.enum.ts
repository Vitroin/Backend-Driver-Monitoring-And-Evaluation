// What a reviewer decided about a detected event. FALSE_POSITIVE events no longer count toward the score.
export enum ReviewStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  FALSE_POSITIVE = 'FALSE_POSITIVE',
}

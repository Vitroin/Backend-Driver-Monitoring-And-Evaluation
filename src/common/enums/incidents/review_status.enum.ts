// What a reviewer decided about a detected event. FALSE_POSITIVE events no longer count toward the score.
export enum ReviewStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  FALSE_POSITIVE = 'false_positive',
}

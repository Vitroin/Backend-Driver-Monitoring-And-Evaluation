/** The total, and a count for every status, also the ones nobody has. */
export function toStatusCounts<Status extends string>(statuses: Record<string, Status>, counts: Map<Status, number>) {
  const byStatus = Object.fromEntries(
    Object.values(statuses).map((status) => [status, counts.get(status) ?? 0]),
  ) as Record<Status, number>;
  return { total: [...counts.values()].reduce((sum, count) => sum + count, 0), byStatus };
}

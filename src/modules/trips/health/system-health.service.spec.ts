import { SystemHealthService } from './system-health.service';

describe('SystemHealthService', () => {
  const failed = { data: { tripId: 'trip' }, finishedOn: Date.parse('2026-12-29T10:00:00.000Z'), timestamp: 0 };
  const build = (ai: () => Promise<unknown>) =>
    new SystemHealthService(
      { db: { admin: () => ({ ping: async () => ({}) }) } } as never,
      { getJobCounts: async () => ({}), getFailed: async () => [failed] } as never,
      { FastApiHealthCheck: ai } as never,
      { count: async () => 2 } as never,
    );

  it('reports the services, waiting uploads and failed trips', async () => {
    const health = await build(async () => ({})).check();
    expect(health.services.map(({ name, state }) => [name, state])).toEqual([
      ['MongoDB', 'UP'],
      ['Redis', 'UP'],
      ['AI service', 'UP'],
    ]);
    expect(health.uploadQueue).toBe(2);
    expect(health.processingFailures).toEqual([
      { tripId: 'trip', reason: 'failures.unknown', failedAt: '2026-12-29T10:00:00.000Z' },
    ]);
  });

  it('still answers when a service is down or hangs', async () => {
    const down = await build(() => Promise.reject(new Error('refused'))).check();
    expect(down.services[2].state).toBe('DOWN');

    vi.useFakeTimers();
    const hanging = build(() => new Promise(() => {})).check();
    await vi.advanceTimersByTimeAsync(3000);
    expect((await hanging).services[2].state).toBe('DOWN');
    vi.useRealTimers();
  });
});

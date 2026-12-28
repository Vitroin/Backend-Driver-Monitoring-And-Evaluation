import { ConfigNames } from '@config';
import { fastapiEndpoints } from '@common/constant/fastApi';
import { FastApiService } from './fast-api.service';

describe('FastApiService', () => {
  const settings: Record<string, string> = {
    [ConfigNames.FASTAPI_URL]: 'http://ai.test',
    [ConfigNames.SERVICE_TOKEN]: 'service-token',
  };
  const service = new FastApiService({ getOrThrow: (name: string) => settings[name] } as never);
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['getCoachingTips', fastapiEndpoints.coachingTips],
    ['getWhatWentWell', fastapiEndpoints.whatWentWell],
    ['getWhatToImprove', fastapiEndpoints.whatToImprove],
    ['getrecommendations', fastapiEndpoints.recommendations],
    ['FastApiHealthCheck', fastapiEndpoints.healthCheck],
  ] as const)('%s calls %s with the service token and returns the answer', async (method, path) => {
    await expect(service[method]()).resolves.toEqual({ success: true });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`http://ai.test${path}`);
    expect(options.headers['X-Service-Token']).toBe('service-token');
  });

  it('fails when the AI service answers with an error', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, statusText: 'Unauthorized' });
    await expect(service.getCoachingTips()).rejects.toThrow('Failed to connect to FastAPI: 401 Unauthorized');
  });

  it('says which call timed out', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'TimeoutError' }));
    await expect(service.getCoachingTips()).rejects.toThrow(`${fastapiEndpoints.coachingTips} timed out after 5000 ms`);
  });

  it('passes on a connection error', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(service.getCoachingTips()).rejects.toThrow('fetch failed');
  });
});

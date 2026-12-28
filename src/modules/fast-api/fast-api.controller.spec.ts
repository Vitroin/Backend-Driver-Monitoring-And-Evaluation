import { AllowedRoles, IS_PUBLIC_KEY } from '@common/decorators';
import { UserRole } from '@common/enums';
import { Reflector } from '@nestjs/core';
import { FastApiController } from './fast-api.controller';

describe('FastApiController', () => {
  const service = {
    FastApiHealthCheck: vi.fn().mockResolvedValue('health'),
    getCoachingTips: vi.fn().mockResolvedValue('tips'),
    getWhatWentWell: vi.fn().mockResolvedValue('well'),
    getWhatToImprove: vi.fn().mockResolvedValue('improve'),
    getrecommendations: vi.fn().mockResolvedValue('recommendations'),
  };
  const controller = new FastApiController(service as never);
  const reflector = new Reflector();

  it.each([
    ['coachingTips', 'tips'],
    ['whatWentWell', 'well'],
    ['whatToImprove', 'improve'],
    ['recommendations', 'recommendations'],
  ] as const)('%s is for drivers and returns its own section', async (route, answer) => {
    await expect(controller[route]()).resolves.toBe(answer);
    expect(reflector.get(AllowedRoles, controller[route])).toEqual([UserRole.DRIVER]);
  });

  it('opens only the health check to everyone', async () => {
    await expect(controller.healthCheck()).resolves.toBe('health');
    expect(reflector.get(IS_PUBLIC_KEY, controller.healthCheck)).toBe(true);
    expect(reflector.get(IS_PUBLIC_KEY, controller.coachingTips)).toBeUndefined();
  });
});

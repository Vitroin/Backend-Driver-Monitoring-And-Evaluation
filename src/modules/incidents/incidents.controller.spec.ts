import { AllowedRoles } from '@common/decorators';
import { IncidentSeverity, UserRole } from '@common/enums';
import { Reflector } from '@nestjs/core';
import { myIncidentsQuerySchema } from './dtos/my-incidents.query';
import { IncidentsController } from './incidents.controller';

describe('IncidentsController', () => {
  it('is for drivers, and always asks for the logged-in one', async () => {
    const service = { getMyIncidents: vi.fn().mockResolvedValue('overview') };
    const controller = new IncidentsController(service as never);

    await expect(controller.getMyIncidents('driver-id', { limit: 5 })).resolves.toBe('overview');
    expect(service.getMyIncidents).toHaveBeenCalledWith('driver-id', { limit: 5 });
    expect(new Reflector().get(AllowedRoles, IncidentsController)).toEqual([UserRole.DRIVER]);
  });

  describe('query', () => {
    it('reads the text of a query string', () => {
      expect(myIncidentsQuerySchema.parse({ sinceDays: '21', severity: '2, 3' })).toEqual({
        sinceDays: 21,
        severity: [IncidentSeverity.MEDIUM, IncidentSeverity.HIGH],
        limit: 5,
      });
    });

    it.each([
      { severity: '4' },
      { severity: 'high' },
      { limit: '51' },
      { sinceDays: '0' },
      { tripId: 'x' },
      { driverId: 'x' },
    ])('refuses %j', (query) => expect(myIncidentsQuerySchema.safeParse(query).success).toBe(false));
  });
});

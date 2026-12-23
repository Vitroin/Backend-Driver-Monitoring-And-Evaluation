import { safetyProblems } from './trip-safety';

describe('safetyProblems', () => {
  const driver = { licenseExpiresOn: null, hazmatQualified: false };
  const vehicle = { registrationExpiresOn: null, insuranceExpiresOn: null, maxLoadKg: null, hazmatApproved: false };
  const cargo = { description: null, weightKg: null, hazardous: false };
  const startedAt = new Date('2027-05-31T10:00:00.000Z');
  const check = (over: { driver?: object; vehicle?: object; cargo?: object | null; startedAt?: Date } = {}) =>
    safetyProblems({
      driver: { ...driver, ...over.driver },
      vehicle: { ...vehicle, ...over.vehicle },
      cargo: over.cargo ? { ...cargo, ...over.cargo } : null,
      startedAt: over.startedAt ?? startedAt,
    });

  it('allows a trip when nothing was entered', () => {
    expect(check()).toEqual([]);
    expect(check({ cargo: { weightKg: 90_000 } })).toEqual([]); // the vehicle's maximum load isn't known
  });

  it('allows the last valid day and refuses the day after', () => {
    expect(check({ driver: { licenseExpiresOn: '2027-05-31' } })).toEqual([]);
    expect(check({ driver: { licenseExpiresOn: '2027-05-30' } })).toHaveLength(1);
    expect(check({ vehicle: { registrationExpiresOn: '2027-05-30', insuranceExpiresOn: '2027-05-30' } })).toHaveLength(2);
  });

  it('uses the day in Egypt, not in UTC', () => {
    const justAfterMidnightInCairo = new Date('2027-05-31T22:30:00.000Z');
    expect(check({ driver: { licenseExpiresOn: '2027-05-31' }, startedAt: justAfterMidnightInCairo })).toHaveLength(1);
  });

  it('allows the maximum load exactly, and refuses more', () => {
    expect(check({ vehicle: { maxLoadKg: 500 }, cargo: { weightKg: 500 } })).toEqual([]);
    expect(check({ vehicle: { maxLoadKg: 500 }, cargo: { weightKg: 500.5 } })).toHaveLength(1);
  });

  it('needs both the vehicle and the driver approved for hazardous goods', () => {
    const hazardous = { hazardous: true };
    expect(check({ cargo: hazardous })).toHaveLength(2);
    expect(check({ cargo: hazardous, vehicle: { hazmatApproved: true } })).toHaveLength(1);
    expect(check({ cargo: hazardous, vehicle: { hazmatApproved: true }, driver: { hazmatQualified: true } })).toEqual([]);
  });
});

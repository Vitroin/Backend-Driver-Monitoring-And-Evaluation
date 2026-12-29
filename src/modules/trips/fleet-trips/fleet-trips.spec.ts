import { ComplianceFlag, VehicleStatus } from '@common/enums';
import { DEFAULT_FLEET_POLICY } from '@modules/organizations/fleet-policy';
import { complianceFlags } from './compliance';
import { checkDeclaration, declarationSchema } from './declaration';

describe('checkDeclaration', () => {
  const policy = { ...DEFAULT_FLEET_POLICY, cargoCategories: ['Fuel'], carriesHazmat: true };
  const check = (dto: object, company = policy) => checkDeclaration(declarationSchema.parse(dto), company);

  it('clears what doesn’t apply to an empty vehicle', () => {
    expect(check({ loaded: false, cargoCategory: 'Fuel', hazmat: true, hazardClass: 3, weightKg: 5, notes: ' x ' })).toEqual({
      loaded: false,
      cargoCategory: null,
      hazmat: false,
      hazardClass: null,
      weightKg: null,
      reference: null,
      destination: null,
      notes: 'x',
    });
  });

  it('ignores hazardous goods in a company that carries none', () => {
    const safe = { ...policy, carriesHazmat: false };
    expect(check({ loaded: true, cargoCategory: 'Fuel', hazmat: true }, safe)).toMatchObject({ hazmat: false, hazardClass: null });
  });

  it.each([
    [{ cargoCategory: 'Bananas' }, 'cargo'],
    [{ cargoCategory: 'Fuel', hazmat: true, hazardClass: 10 }, 'hazardClass'],
    [{ cargoCategory: 'Fuel', weightKg: 0 }, 'weight'],
  ])('refuses %j', (dto, field) => {
    expect(() => check({ loaded: true, ...dto })).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ messageKey: `trips.declare.errors.${field}` }) }),
    );
  });
});

describe('complianceFlags', () => {
  const trip = { startedAt: new Date('2026-06-15T10:00:00Z'), declaration: null };
  const vehicle = {
    maxLoadKg: 1000,
    hazmatApproved: false,
    registrationExpiresOn: '2026-06-15',
    insuranceExpiresOn: null,
    status: VehicleStatus.ACTIVE,
  };
  const driver = { licenseExpiresOn: null, hazmatQualified: false };
  const load = { loaded: true, cargoCategory: 'Fuel', hazmat: true, hazardClass: 3, weightKg: 1001, reference: null, destination: null, notes: null };

  it('is empty when every rule is kept: a paper is valid on its last day, and an unknown date is not checked', () => {
    expect(complianceFlags(trip, vehicle, driver)).toEqual([]);
    expect(complianceFlags(trip, null, null)).toEqual([]);
  });

  it('names every broken rule', () => {
    const old = { ...vehicle, registrationExpiresOn: '2026-06-14', insuranceExpiresOn: '2026-01-01', status: VehicleStatus.MAINTENANCE };
    const flags = complianceFlags({ ...trip, declaration: load }, old, { ...driver, licenseExpiresOn: '2026-06-14' });
    expect(new Set(flags)).toEqual(new Set(Object.values(ComplianceFlag)));
  });
});

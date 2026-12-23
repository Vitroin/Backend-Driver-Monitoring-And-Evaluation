import { normalizeEgyptianPlate } from './egyptian-plate.schema';
import { createVehicleSchema, updateVehicleSchema } from './index';

describe('normalizeEgyptianPlate', () => {
  it.each(['س ص ع 1234', 'سصع1234', '1234 س ص ع', '١٢٣٤ س ص ع', 'س-ص-ع ١٢٣٤'])('stores %s in one form', (plate) => {
    expect(normalizeEgyptianPlate(plate)).toBe('س ص ع 1234');
  });

  it('accepts Giza and Cairo lengths, and other ways to write the same letter', () => {
    expect(normalizeEgyptianPlate('ط د 1234')).toBe('ط د 1234');
    expect(normalizeEgyptianPlate('هـ ي ا 123')).toBe('ه ى أ 123');
  });

  it.each(['', 'ABC 123', 'س ص ع', '1234', 'س ص ع ب 123', 'س ص ع 12345', 'خ ص ع 123', 'س ص ع 1034', 'س 12 ص'])(
    'rejects "%s"',
    (plate) => {
      expect(normalizeEgyptianPlate(plate)).toBeNull();
    },
  );
});

describe('vehicle DTOs', () => {
  it('reports a bad plate on the plate field', () => {
    const result = createVehicleSchema.safeParse({ label: 'Van 1', plate: 'ABC 123' });
    expect(result.error?.issues[0].path).toEqual(['plate']);
  });

  it('create refuses unknown fields and a status; update refuses an empty body', () => {
    expect(createVehicleSchema.safeParse({ label: 'Van 1', make: 'Toyota' }).success).toBe(false);
    expect(createVehicleSchema.safeParse({ label: 'Van 1', status: 'retired' }).success).toBe(false);
    expect(updateVehicleSchema.safeParse({}).success).toBe(false);
  });

  it('update keeps only the fields sent, so the others are not overwritten', () => {
    expect(updateVehicleSchema.parse({ plate: null })).toEqual({ plate: null });
  });
});

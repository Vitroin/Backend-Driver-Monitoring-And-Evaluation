import { VehicleStatus } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { mongo, Types } from 'mongoose';
import { createVehicleSchema } from './dtos';
import { VehiclesService } from './vehicles.service';

describe('VehiclesService', () => {
  const organization = new Types.ObjectId();
  const vehicleId = new Types.ObjectId();
  const calibration = { wheelCircumferenceM: 0.87, pulsesPerRevolution: 4, imuMounting: 'X-forward' };
  const vehicle = { _id: vehicleId, organization, label: 'Car 1', status: VehicleStatus.ACTIVE, createdAt: new Date(0) };
  const profile = {
    plate: 'abc  123',
    vehicleClass: 'VAN',
    make: 'Ford',
    model: 'Transit',
    year: 2022,
    vin: null,
    payloadKg: 1000,
    approvedForHazmat: false,
    speedLimitKmh: null,
    status: 'IN_MAINTENANCE',
    registrationExpiresOn: null,
    insuranceExpiresOn: null,
  };
  const repository = { findInOrganization: vi.fn(), findOne: vi.fn(), create: vi.fn(), updateOne: vi.fn() };
  const organizations = { getById: vi.fn() };
  const query = { find: () => query, sort: () => query, populate: () => query, lean: () => query, exec: () => Promise.resolve([]) };
  const service = new VehiclesService(repository as never, organizations as never, query as never);
  const inA = (organizationType: OrganizationTypes) =>
    organizations.getById.mockResolvedValue({ _id: organization, name: 'IT', organizationType });
  const request = (extra: object = {}) =>
    createVehicleSchema.parse({ label: 'Car 1', type: 'Go-kart', calibration, fleet: null, ...extra });

  beforeEach(() => {
    vi.resetAllMocks();
    repository.create.mockResolvedValue(vehicle);
    inA(OrganizationTypes.DRIVING_SCHOOL);
  });

  it('adds a school’s vehicle', async () => {
    expect(await service.create(organization, request())).toMatchObject({ label: 'Car 1', fleet: null, device: null });
    expect(repository.create).toHaveBeenCalledWith({ organization, label: 'Car 1', type: 'Go-kart', calibration });
  });

  it('names a fleet vehicle after its plate and stores its profile', async () => {
    inA(OrganizationTypes.FLEET_COMPANY);
    await service.create(organization, request({ label: '', type: '', fleet: profile }));
    expect(repository.create.mock.calls[0][0]).toMatchObject({
      label: 'ABC 123',
      plate: 'ABC 123',
      type: 'Ford Transit',
      maxLoadKg: 1000,
      status: VehicleStatus.MAINTENANCE,
    });
  });

  it('needs a profile in a fleet and refuses one anywhere else', async () => {
    await expect(service.create(organization, request({ fleet: profile }))).rejects.toMatchObject({ status: 422 });
    inA(OrganizationTypes.FLEET_COMPANY);
    await expect(service.create(organization, request())).rejects.toMatchObject({ status: 422 });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it.each([
    ['plate', 'org.vehicles.errors.plateTaken'],
    ['label', 'org.vehicles.errors.duplicate'],
  ])('says that the %s is taken', async (field, messageKey) => {
    repository.create.mockRejectedValue(
      new mongo.MongoServerError({ message: 'E11000', code: 11000, keyPattern: { organization: 1, [field]: 1 } }),
    );
    await expect(service.create(organization, request())).rejects.toMatchObject({ status: 409, response: { messageKey } });
  });

  it('finds and changes vehicles only inside the organization', async () => {
    repository.findOne.mockResolvedValue(null);
    await expect(service.get(organization, vehicleId)).rejects.toMatchObject({ status: 404 });
    await expect(service.update(organization, vehicleId, { label: 'New' })).rejects.toMatchObject({ status: 404 });
    expect(repository.findOne).toHaveBeenCalledWith({ _id: vehicleId, organization });
    expect(repository.updateOne).not.toHaveBeenCalled();
  });

  it('gives only active vehicles for a trip', async () => {
    repository.findOne.mockResolvedValueOnce(vehicle);
    await expect(service.requireActive(organization, vehicleId.toString())).resolves.toBe(vehicle);
    repository.findOne.mockResolvedValueOnce({ ...vehicle, status: VehicleStatus.MAINTENANCE });
    await expect(service.requireActive(organization, vehicleId.toString())).rejects.toMatchObject({ status: 422 });
    repository.findOne.mockResolvedValueOnce(null);
    await expect(service.requireActive(organization, vehicleId.toString())).rejects.toMatchObject({ status: 422 });
  });
});

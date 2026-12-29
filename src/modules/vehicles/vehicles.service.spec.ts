import { VehicleStatus } from '@common/enums';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { createVehicleSchema } from './dtos';
import { VehiclesService } from './vehicles.service';

describe('VehiclesService', () => {
  const organization = new Types.ObjectId();
  const vehicleId = new Types.ObjectId();
  const vehicle = {
    _id: vehicleId,
    organization,
    label: 'Van 1',
    plate: null,
    manufacturer: null,
    model: null,
    year: null,
    status: VehicleStatus.ACTIVE,
    speedLimitKmh: null,
    createdAt: new Date('2026-12-23T00:00:00.000Z'),
  };
  const repository = { findInOrganization: vi.fn(), findOne: vi.fn(), create: vi.fn(), updateOne: vi.fn() };
  const service = new VehiclesService(repository as never);

  const duplicate = (field: string) =>
    new mongo.MongoServerError({ message: 'E11000', code: 11000, keyPattern: { organization: 1, [field]: 1 } });

  beforeEach(() => vi.resetAllMocks());

  it('creates the vehicle in the caller’s organization', async () => {
    repository.create.mockResolvedValue(vehicle);
    const { data } = await service.create(organization, { label: 'Van 1' });
    expect(repository.create).toHaveBeenCalledWith({ label: 'Van 1', organization });
    expect(data).toMatchObject({ _id: vehicleId.toString(), createdAt: '2026-12-23T00:00:00.000Z' });
    expect(data).not.toHaveProperty('organization');
  });

  it.each(['plate', 'label'])('answers 409 naming the %s when it is taken', async (field) => {
    repository.create.mockRejectedValue(duplicate(field));
    const error = await service.create(organization, { label: 'Van 1' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as Error).message).toContain(field);
  });

  it('looks up and updates only inside the organization; anything else is a 404', async () => {
    repository.findOne.mockResolvedValue(null);
    repository.updateOne.mockResolvedValue(null);
    await expect(service.get(organization, vehicleId)).rejects.toThrow(NotFoundException);
    await expect(service.update(organization, vehicleId, { label: 'X' })).rejects.toThrow(NotFoundException);
    expect(repository.findOne).toHaveBeenCalledWith({ _id: vehicleId, organization });
    expect(repository.updateOne).toHaveBeenCalledWith({ _id: vehicleId, organization }, { $set: { label: 'X' } });
  });

  it('is a 404 for a user without an organization', async () => {
    await expect(service.list(undefined, {})).rejects.toThrow('Organization not found');
    expect(repository.findInOrganization).not.toHaveBeenCalled();
  });

  it('requireActive gives only active vehicles of the organization, otherwise a 422', async () => {
    repository.findOne.mockResolvedValueOnce(vehicle);
    await expect(service.requireActive(organization, vehicleId.toString())).resolves.toBe(vehicle);
    expect(repository.findOne).toHaveBeenCalledWith({ _id: vehicleId.toString(), organization });

    repository.findOne.mockResolvedValueOnce({ ...vehicle, status: VehicleStatus.MAINTENANCE });
    await expect(service.requireActive(organization, vehicleId.toString())).rejects.toMatchObject({ status: 422 });

    repository.findOne.mockResolvedValueOnce(null);
    await expect(service.requireActive(organization, vehicleId.toString())).rejects.toMatchObject({ status: 422 });
  });
});

describe('vehicle requests from the web app', () => {
  const calibration = { wheelCircumferenceM: 0.87, pulsesPerRevolution: 4, imuMounting: 'X-forward, Z-up' };

  it('takes a school’s free-text type and calibration, and drops its empty fleet profile', () => {
    const request = { label: 'Kart 1', type: 'Go-kart', calibration, fleet: null };
    expect(createVehicleSchema.parse(request)).toEqual({ label: 'Kart 1', type: 'Go-kart', calibration });
  });
});

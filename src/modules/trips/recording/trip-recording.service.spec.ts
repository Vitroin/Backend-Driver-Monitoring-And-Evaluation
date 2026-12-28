import { TripStatus, UserRole } from '@common/enums';
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { TripRecordingService } from './trip-recording.service';

describe('TripRecordingService', () => {
  const tripId = new Types.ObjectId();
  const driver = { _id: new Types.ObjectId(), role: UserRole.DRIVER, licenseExpiresOn: null, hazmatQualified: false };
  const planned = {
    _id: tripId,
    code: 'T-10001',
    organization: new Types.ObjectId(),
    vehicleId: new Types.ObjectId(),
    vehicle: 'Kart 1',
    speedLimitKmh: 40,
    cargo: null,
    status: TripStatus.PLANNED,
    startedAt: new Date(),
  };
  const repository = { findOne: vi.fn(), updateOne: vi.fn(), create: vi.fn() };
  const vehicles = { requireActive: vi.fn() };
  const service = new TripRecordingService(repository as never, { nextCode: vi.fn() } as never, vehicles as never);

  beforeEach(() => {
    vi.resetAllMocks();
    repository.findOne.mockResolvedValue(planned);
    repository.updateOne.mockResolvedValue({ ...planned, status: TripStatus.RECORDING });
    vehicles.requireActive.mockResolvedValue({ registrationExpiresOn: null, insuranceExpiresOn: null });
  });

  it('starts a planned trip', async () => {
    const { data } = await service.startPlanned(driver as never, tripId);
    expect(data.status).toBe(TripStatus.RECORDING);
    expect(repository.updateOne.mock.calls[0][0]).toMatchObject({ driver: driver._id, status: TripStatus.PLANNED });
  });

  it("answers 404 for another driver's trip", async () => {
    repository.findOne.mockResolvedValue(null);
    await expect(service.startPlanned(driver as never, tripId)).rejects.toThrow(NotFoundException);
    await expect(service.stop(driver as never, tripId)).rejects.toThrow(NotFoundException);
  });

  it('refuses a trip that already started', async () => {
    repository.findOne.mockResolvedValue({ ...planned, status: TripStatus.RECORDING });
    await expect(service.startPlanned(driver as never, tripId)).rejects.toThrow(ConflictException);
  });

  it('checks the safety rules again on the day', async () => {
    const expired = { ...driver, licenseExpiresOn: '2020-01-01' };
    await expect(service.startPlanned(expired as never, tripId)).rejects.toThrow(UnprocessableEntityException);
    expect(repository.updateOne).not.toHaveBeenCalled();
  });

  it('refuses a second recording trip', async () => {
    const duplicate = new mongo.MongoServerError({ code: 11000, keyPattern: { driver: 1 } });
    repository.updateOne.mockRejectedValue(duplicate);
    await expect(service.startPlanned(driver as never, tripId)).rejects.toThrow('still recording');
  });

  it('stops only a recording trip', async () => {
    repository.updateOne.mockResolvedValue(null);
    await expect(service.stop(driver as never, tripId)).rejects.toThrow(ConflictException);
  });
});

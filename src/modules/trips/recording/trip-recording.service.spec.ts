import { TripStatus } from '@common/enums';
import { NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { TripRecordingService } from './trip-recording.service';

describe('TripRecordingService', () => {
  const tripId = new Types.ObjectId();
  const driver = { _id: new Types.ObjectId() };
  const planned = {
    _id: tripId,
    code: 'T-10001',
    organization: new Types.ObjectId(),
    vehicleId: new Types.ObjectId(),
    vehicle: 'Kart 1',
    speedLimitKmh: 40,
    declarationConfirmed: true,
    status: TripStatus.PLANNED,
    startedAt: new Date(),
  };
  const repository = { findOne: vi.fn(), updateOne: vi.fn(), create: vi.fn(), exists: vi.fn() };
  const service = new TripRecordingService(repository as never, { nextCode: vi.fn() } as never);

  beforeEach(() => {
    vi.resetAllMocks();
    repository.findOne.mockResolvedValue(planned);
    repository.updateOne.mockResolvedValue({ ...planned, status: TripStatus.RECORDING });
    repository.exists.mockResolvedValue(null);
  });

  it('starts a planned trip', async () => {
    await service.startPlanned(tripId);
    expect(repository.updateOne.mock.calls[0][1].$set.status).toBe(TripStatus.RECORDING);
    expect(repository.updateOne.mock.calls[0][0]).toEqual({ _id: tripId, status: TripStatus.PLANNED });
  });

  it("answers 404 for another driver's trip", async () => {
    repository.findOne.mockResolvedValue(null);
    await expect(service.stop(driver, tripId)).rejects.toThrow(NotFoundException);
  });

  it('refuses a trip that already started', async () => {
    repository.findOne.mockResolvedValue({ ...planned, status: TripStatus.RECORDING });
    await expect(service.startPlanned(tripId)).rejects.toMatchObject({ status: 409 });
  });

  it('waits until a fleet driver confirmed the job', async () => {
    repository.findOne.mockResolvedValue({ ...planned, declarationConfirmed: false });
    await expect(service.startPlanned(tripId)).rejects.toThrow('confirm the job');
    expect(repository.updateOne).not.toHaveBeenCalled();
  });

  it('refuses a vehicle that is on another trip', async () => {
    repository.exists.mockResolvedValue({});
    await expect(service.startPlanned(tripId)).rejects.toThrow('Another trip');
  });

  it('refuses a second recording trip', async () => {
    const duplicate = new mongo.MongoServerError({ code: 11000, keyPattern: { driver: 1 } });
    repository.updateOne.mockRejectedValue(duplicate);
    await expect(service.startPlanned(tripId)).rejects.toThrow('still recording');
  });

  it('stops only a recording trip', async () => {
    repository.updateOne.mockResolvedValue(null);
    await expect(service.stop(driver, tripId)).rejects.toMatchObject({ status: 409 });
  });
});

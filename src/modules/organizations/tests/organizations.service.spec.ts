import { UserRole, UserStatus } from '@common/enums';
import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { OrganizationTypes } from '../organizations.enum';
import { DEFAULT_FLEET_POLICY } from '../fleet-policy';
import { OrganizationsService } from '../organizations.service';

// createOrganization, changeOwner, and employees and invitations have spec files of their own
describe('OrganizationsService', () => {
  const organization = {
    _id: new Types.ObjectId(),
    name: 'Nile Swift',
    organizationType: OrganizationTypes.FLEET_COMPANY,
    settings: { passThreshold: 75, speedLimitKmh: 40 },
  };
  const repository = { find: vi.fn(), findById: vi.fn(), updateById: vi.fn() };
  const users = { findEmployees: vi.fn() };
  const service = new OrganizationsService(repository as never, {} as never, users as never, {} as never, {} as never, {} as never);

  beforeEach(() => {
    vi.resetAllMocks();
    repository.findById.mockResolvedValue(organization);
  });

  it('lists every organization by name', async () => {
    repository.find.mockResolvedValue([organization]);
    await expect(service.findAllOrganizations()).resolves.toEqual({ success: true, data: [organization] });
    expect(repository.find.mock.calls[0][2]).toEqual({ sort: { name: 1 } });
  });

  it('shows members the profile of their organization', async () => {
    expect(await service.getProfile(organization._id)).toEqual({
      _id: organization._id.toString(),
      name: 'Nile Swift',
      type: OrganizationTypes.FLEET_COMPANY,
      settings: { ...organization.settings, fleet: DEFAULT_FLEET_POLICY, assessment: null },
    });
  });

  it('is a 404 for the profile of a super admin, who has no organization', async () => {
    await expect(service.getProfile(undefined)).rejects.toThrow(NotFoundException);
  });

  describe('updateSettings', () => {
    const settings = { passThreshold: 80, speedLimitKmh: 60 };

    it('changes the two settings and nothing else', async () => {
      repository.updateById.mockResolvedValue({ ...organization, settings });
      const saved = await service.updateSettings(organization._id, settings);
      expect(repository.updateById).toHaveBeenCalledWith(organization._id.toString(), {
        $set: { 'settings.passThreshold': 80, 'settings.speedLimitKmh': 60 },
      });
      expect(saved.settings).toMatchObject(settings);
    });

    it('saves a fleet’s policy, checked, and ignores what belongs to insurers', async () => {
      repository.updateById.mockResolvedValue({ ...organization, settings });
      const assessment = { requiredTrips: 5, minTripKm: 5 };
      await service.updateSettings(organization._id, { ...settings, fleet: DEFAULT_FLEET_POLICY, assessment });
      expect(repository.updateById.mock.lastCall![1].$set).toMatchObject({ 'settings.fleet': DEFAULT_FLEET_POLICY });
      expect(repository.updateById.mock.lastCall![1].$set).not.toHaveProperty(['settings.assessment']);
      const broken = { ...DEFAULT_FLEET_POLICY, dailyDrivingLimitMin: 120 };
      await expect(service.updateSettings(organization._id, { ...settings, fleet: broken })).rejects.toMatchObject({ status: 422 });
    });

    it('is a 404 for an unknown organization', async () => {
      repository.updateById.mockResolvedValue(null);
      await expect(service.updateSettings(organization._id, settings)).rejects.toThrow(NotFoundException);
    });
  });

  it("lists the employee role of the organization's type, without their password hash", async () => {
    const createdAt = new Date();
    users.findEmployees.mockResolvedValue([
      {
        _id: new Types.ObjectId(),
        fullName: 'Laila',
        role: UserRole.FLEET_ANALYST,
        email: 'laila@example.com',
        status: UserStatus.ACTIVE,
        permissions: [],
        passwordHash: 'secret-hash',
        get: () => createdAt,
      },
    ]);
    const employees = await service.listEmployees(organization._id);
    expect(users.findEmployees).toHaveBeenCalledWith(organization._id, UserRole.FLEET_ANALYST);
    expect(employees[0]).toMatchObject({ name: 'Laila', role: UserRole.FLEET_ANALYST, createdAt: createdAt.toISOString() });
    expect(JSON.stringify(employees)).not.toContain('secret-hash');
  });
});

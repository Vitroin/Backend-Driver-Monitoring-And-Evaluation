import { Permission, UserRole, UserStatus } from '@common/enums';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrganizationTypes } from '../organizations.enum';
import { OrganizationsService } from '../organizations.service';

describe('OrganizationsService: employees and invitations', () => {
  const organizationsRepository = { findById: vi.fn(), findOne: vi.fn() };
  const events = { emitAsync: vi.fn() };
  const usersService = { markRemoved: vi.fn(), updateFullName: vi.fn(), findOne: vi.fn(), findDriverInOrganization: vi.fn(), setPermissions: vi.fn() };
  const authService = { resendInvitation: vi.fn(), inviteUser: vi.fn(), deactivateUser: vi.fn(), reactivateUser: vi.fn() };
  const transactions = { run: (work: () => unknown) => work() };
  const service = new OrganizationsService(
    organizationsRepository as never, {} as never, usersService as never, transactions as never, authService as never, events as never,
  );

  const orgId = new Types.ObjectId();
  const org = { _id: orgId, organizationType: OrganizationTypes.DRIVING_SCHOOL };
  const owner = { _id: new Types.ObjectId(), role: UserRole.SCHOOL_ADMINISTRATOR, organization: orgId, permissions: [] };
  const employee = (permissions: Permission[], status = UserStatus.ACTIVE) => ({ _id: new Types.ObjectId(), permissions, status });

  beforeEach(() => {
    vi.clearAllMocks();
    organizationsRepository.findById.mockResolvedValue(org);
  });

  describe('inviteEmployee', () => {
    const dto = { fullName: 'Omar Hassan', email: 'omar@example.com', permissions: [Permission.TRIPS_MANAGE, Permission.CLAIMS_MANAGE] };
    const superAdmin = { _id: new Types.ObjectId(), role: UserRole.SUPER_ADMIN, permissions: [] };

    beforeEach(() => organizationsRepository.findOne.mockResolvedValue(org));

    it('lets a super admin grant the permissions the organization type offers, in any organization', async () => {
      await service.inviteEmployee(orgId.toString(), superAdmin as never, dto);
      expect(organizationsRepository.findOne).toHaveBeenCalledWith({ _id: orgId });
      // CLAIMS_MANAGE is for insurance companies only
      expect(authService.inviteUser).toHaveBeenCalledWith({
        ...dto,
        permissions: [Permission.TRIPS_MANAGE, Permission.TRIPS_VIEW],
        role: UserRole.DRIVER_INSTRUCTOR,
        organization: orgId.toString(),
      });
    });

    it('lets an owner invite only into their own organization', async () => {
      await service.inviteEmployee(orgId.toString(), owner as never, dto);
      expect(organizationsRepository.findOne).toHaveBeenCalledWith({ _id: orgId, organizationOwner: owner._id });
      expect(authService.inviteUser).toHaveBeenCalledOnce();
    });

    it('refuses anyone else a permission they do not hold', async () => {
      const inviter = { _id: new Types.ObjectId(), role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.TRIPS_VIEW] };
      await expect(service.inviteEmployee(orgId.toString(), inviter as never, dto)).rejects.toThrow(ForbiddenException);
      expect(authService.inviteUser).not.toHaveBeenCalled();
    });
  });

  describe('inviteOwnEmployee', () => {
    const dto = { name: 'Omar Hassan', email: 'omar@example.com', role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.TRIPS_MANAGE] };

    it('invites into the editor’s organization and answers with the employee', async () => {
      authService.inviteUser.mockResolvedValue({
        _id: new Types.ObjectId(), fullName: dto.name, email: dto.email, role: dto.role, permissions: [],
        status: UserStatus.WAITING_FOR_ACTIVATION, get: () => new Date(0),
      });
      const employee = await service.inviteOwnEmployee(owner as never, dto);
      expect(authService.inviteUser).toHaveBeenCalledWith({
        fullName: dto.name, email: dto.email, role: dto.role, organization: orgId.toString(),
        permissions: [Permission.TRIPS_MANAGE, Permission.TRIPS_VIEW],
      });
      expect(employee).toMatchObject({ name: dto.name, status: UserStatus.WAITING_FOR_ACTIVATION, hasDriverRecord: false });
    });

    it('refuses another role, and permissions the editor does not hold', async () => {
      const editor = { ...owner, role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.EMPLOYEES_MANAGE] };
      await expect(service.inviteOwnEmployee(owner as never, { ...dto, role: UserRole.SUPER_ADMIN })).rejects.toMatchObject({ status: 422 });
      await expect(service.inviteOwnEmployee(editor as never, dto)).rejects.toMatchObject({ status: 403 });
      expect(authService.inviteUser).not.toHaveBeenCalled();
    });
  });

  describe('updateEmployee', () => {
    const stored = (permissions: Permission[], status = UserStatus.ACTIVE) => {
      const _id = new Types.ObjectId();
      return { _id, id: _id.toString(), permissions, status, get: () => new Date(0) };
    };

    it('changes the name and takes access away', async () => {
      const emp = stored([]);
      usersService.findOne.mockResolvedValue(emp);
      await service.updateEmployee({ ...owner, id: 'owner' } as never, emp._id, { name: 'Omar Ali', status: UserStatus.INACTIVE });
      expect(usersService.updateFullName).toHaveBeenCalledWith(emp.id, 'Omar Ali');
      expect(authService.deactivateUser).toHaveBeenCalledWith(emp.id, 'owner');
      expect(usersService.setPermissions).not.toHaveBeenCalled();
    });

    it('refuses your own account, someone with more authority, and a status before activation', async () => {
      const editor = { ...owner, role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.EMPLOYEES_MANAGE] };
      const status = UserStatus.INACTIVE as const;
      await expect(service.updateEmployee(owner as never, owner._id, { status })).rejects.toMatchObject({ status: 422 });
      usersService.findOne.mockResolvedValue(stored([Permission.SETTINGS_MANAGE]));
      await expect(service.updateEmployee(editor as never, new Types.ObjectId(), { status })).rejects.toMatchObject({ status: 403 });
      usersService.findOne.mockResolvedValue(stored([], UserStatus.WAITING_FOR_ACTIVATION));
      await expect(service.updateEmployee(owner as never, new Types.ObjectId(), { status })).rejects.toMatchObject({ status: 422 });
      expect(authService.deactivateUser).not.toHaveBeenCalled();
    });
  });

  describe('removeEmployee', () => {
    it('ends their access, hides the account and lets others undo their assignments', async () => {
      const id = new Types.ObjectId();
      usersService.findOne.mockResolvedValue({ _id: id, id: id.toString(), permissions: [] });
      await service.removeEmployee({ ...owner, id: 'owner' } as never, id);
      expect(authService.deactivateUser).toHaveBeenCalledWith(id.toString(), 'owner');
      expect(usersService.markRemoved).toHaveBeenCalledWith(id);
      expect(events.emitAsync).toHaveBeenCalledWith('employee.removed', id);
    });

    it('refuses yourself and someone with more authority', async () => {
      const editor = { ...owner, role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.EMPLOYEES_MANAGE] };
      await expect(service.removeEmployee(owner as never, owner._id)).rejects.toMatchObject({ status: 422 });
      usersService.findOne.mockResolvedValue({ _id: new Types.ObjectId(), permissions: [Permission.SETTINGS_MANAGE] });
      await expect(service.removeEmployee(editor as never, new Types.ObjectId())).rejects.toMatchObject({ status: 403 });
      expect(usersService.markRemoved).not.toHaveBeenCalled();
    });
  });

  describe('updateEmployeePermissions', () => {
    it('stores the normalized permissions (implied ones added, foreign ones dropped)', async () => {
      const emp = employee([]);
      usersService.findOne.mockResolvedValue(emp);
      const res = await service.updateEmployeePermissions(owner as never, emp._id, {
        permissions: [Permission.EVALUATIONS_MANAGE, Permission.CLAIMS_MANAGE],
      });
      expect(res.data.permissions).toEqual([Permission.EVALUATIONS_MANAGE, Permission.TRIPS_VIEW]);
      expect(usersService.setPermissions).toHaveBeenCalledWith(emp._id, [Permission.EVALUATIONS_MANAGE, Permission.TRIPS_VIEW]);
    });

    it('refuses to edit your own permissions', async () => {
      await expect(service.updateEmployeePermissions(owner as never, owner._id, { permissions: [] })).rejects.toThrow(ForbiddenException);
      expect(usersService.setPermissions).not.toHaveBeenCalled();
    });

    it('lets an editor change only permissions they hold', async () => {
      const editor = { _id: new Types.ObjectId(), role: UserRole.DRIVER_INSTRUCTOR, organization: orgId, permissions: [Permission.EMPLOYEES_MANAGE, Permission.TRIPS_VIEW] };
      const emp = employee([Permission.TRIPS_VIEW, Permission.SETTINGS_MANAGE]);
      usersService.findOne.mockResolvedValue(emp);

      // removing TRIPS_VIEW (held) and keeping SETTINGS_MANAGE (not held, unchanged) is fine
      await expect(service.updateEmployeePermissions(editor as never, emp._id, { permissions: [Permission.SETTINGS_MANAGE] })).resolves.toBeDefined();
      // removing SETTINGS_MANAGE (not held) is not
      await expect(service.updateEmployeePermissions(editor as never, emp._id, { permissions: [] })).rejects.toThrow(ForbiddenException);
      // granting DRIVERS_MANAGE (not held) is not
      await expect(service.updateEmployeePermissions(editor as never, emp._id, {
        permissions: [Permission.TRIPS_VIEW, Permission.SETTINGS_MANAGE, Permission.DRIVERS_MANAGE],
      })).rejects.toThrow(ForbiddenException);
    });

    it('is a 404 for someone who is not an employee of the organization', async () => {
      usersService.findOne.mockResolvedValue(null);
      await expect(service.updateEmployeePermissions(owner as never, new Types.ObjectId(), { permissions: [] })).rejects.toThrow(NotFoundException);
      expect(usersService.findOne).toHaveBeenCalledWith(expect.any(String), orgId.toString(), UserRole.DRIVER_INSTRUCTOR);
    });
  });

  describe('resendEmployeeInvitation', () => {
    it('emails an employee who has not activated', async () => {
      const emp = employee([], UserStatus.WAITING_FOR_ACTIVATION);
      usersService.findOne.mockResolvedValue(emp);
      await expect(service.resendEmployeeInvitation(owner as never, emp._id)).resolves.toEqual({ message: 'Invitation sent' });
      expect(authService.resendInvitation).toHaveBeenCalledWith(emp);
    });

    it('is a 409 for an employee who already activated', async () => {
      usersService.findOne.mockResolvedValue(employee([]));
      await expect(service.resendEmployeeInvitation(owner as never, new Types.ObjectId())).rejects.toThrow(ConflictException);
      expect(authService.resendInvitation).not.toHaveBeenCalled();
    });
  });

  describe('resendDriverInvitation', () => {
    it('emails a driver who has not activated', async () => {
      const driver = employee([], UserStatus.WAITING_FOR_ACTIVATION);
      usersService.findDriverInOrganization.mockResolvedValue(driver);
      await expect(service.resendDriverInvitation(orgId, driver._id)).resolves.toEqual({ message: 'Invitation sent' });
      expect(usersService.findDriverInOrganization).toHaveBeenCalledWith(driver._id.toString(), orgId.toString());
      expect(authService.resendInvitation).toHaveBeenCalledWith(driver);
    });

    it('is a 409 for an active driver and a 404 for an unknown one', async () => {
      usersService.findDriverInOrganization.mockResolvedValueOnce(employee([])).mockResolvedValueOnce(null);
      await expect(service.resendDriverInvitation(orgId, new Types.ObjectId())).rejects.toThrow(ConflictException);
      await expect(service.resendDriverInvitation(orgId, new Types.ObjectId())).rejects.toThrow(NotFoundException);
      expect(authService.resendInvitation).not.toHaveBeenCalled();
    });

    it('is a 404 without an organization', async () => {
      await expect(service.resendDriverInvitation(undefined, new Types.ObjectId())).rejects.toThrow(NotFoundException);
    });
  });
});

import { AllowedRoles } from '@common/decorators';
import { Permission, UserRole } from '@common/enums';
import { RequiredPermissions } from '@modules/access';
import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { buildUser } from '../../../../test/factories/user.factory';
import { OrganizationsController } from '../organizations.controller';

describe('OrganizationsController', () => {
  const service = { inviteEmployee: vi.fn(), changeOwner: vi.fn(), updateSettings: vi.fn(), listEmployees: vi.fn() };
  const controller = new OrganizationsController(service as never);
  const reflector = new Reflector();
  const id = new Types.ObjectId();

  it.each([
    'listOrganizations',
    'registerOrganization',
    'resendOwnerInvitation',
    'getAllOrganizations',
    'createOrganization',
    'changeOwner',
  ] as const)('%s is for super admins', (route) => {
    expect(reflector.get(AllowedRoles, controller[route])).toEqual([UserRole.SUPER_ADMIN]);
  });

  it('lets super admins and owners invite employees, but no employee or driver', () => {
    expect(reflector.get(AllowedRoles, controller.inviteEmployee)).toEqual([
      UserRole.SUPER_ADMIN,
      UserRole.SCHOOL_ADMINISTRATOR,
      UserRole.FLEET_MANAGER,
      UserRole.INSURANCE_MANAGER,
    ]);
  });

  it.each([
    ['listEmployees', Permission.EMPLOYEES_MANAGE],
    ['inviteOwnEmployee', Permission.EMPLOYEES_MANAGE],
    ['updateEmployee', Permission.EMPLOYEES_MANAGE],
    ['updateEmployeePermissions', Permission.EMPLOYEES_MANAGE],
    ['resendEmployeeInvitation', Permission.EMPLOYEES_MANAGE],
    ['updateSettings', Permission.SETTINGS_MANAGE],
  ] as const)('%s needs %s', (route, permission) => {
    expect(reflector.get(RequiredPermissions, controller[route])).toEqual([permission]);
  });

  it('passes on who is inviting, for the ownership check', async () => {
    const inviter = buildUser({ role: UserRole.FLEET_MANAGER });
    const dto = { fullName: 'Laila', email: 'laila@example.com', permissions: [] };
    await controller.inviteEmployee(id, dto as never, inviter);
    expect(service.inviteEmployee).toHaveBeenCalledWith(id.toString(), inviter, dto);
  });
});

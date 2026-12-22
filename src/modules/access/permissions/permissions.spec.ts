import { Permission, UserRole } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { describe, expect, it } from 'vitest';
import { canViewTrips, effectivePermissions, normalizePermissions, PERMISSIONS_OFFERED } from './permissions';

describe('permissions', () => {
  describe('normalizePermissions', () => {
    it('drops permissions the organization type does not offer', () => {
      expect(normalizePermissions([Permission.CLAIMS_MANAGE, Permission.TRIPS_VIEW], OrganizationTypes.DRIVING_SCHOOL)).toEqual([
        Permission.TRIPS_VIEW,
      ]);
      expect(normalizePermissions([Permission.TRIPS_VIEW], OrganizationTypes.INSURANCE_COMPANY)).toEqual([]);
    });

    it('adds implied permissions once', () => {
      expect(
        normalizePermissions([Permission.EVALUATIONS_MANAGE, Permission.TRIPS_MANAGE], OrganizationTypes.DRIVING_SCHOOL),
      ).toEqual([Permission.EVALUATIONS_MANAGE, Permission.TRIPS_MANAGE, Permission.TRIPS_VIEW]);
      expect(normalizePermissions([Permission.DRIVERS_MANAGE], OrganizationTypes.FLEET_COMPANY)).toEqual([
        Permission.DRIVERS_MANAGE,
        Permission.DRIVERS_VIEW,
      ]);
    });
  });

  describe('effectivePermissions', () => {
    it('gives owners everything their type offers, whatever is stored', () => {
      expect(effectivePermissions({ role: UserRole.SCHOOL_ADMINISTRATOR, permissions: [] })).toEqual([
        ...PERMISSIONS_OFFERED[OrganizationTypes.DRIVING_SCHOOL],
      ]);
      expect(effectivePermissions({ role: UserRole.INSURANCE_MANAGER })).toEqual([
        ...PERMISSIONS_OFFERED[OrganizationTypes.INSURANCE_COMPANY],
      ]);
    });

    it('gives drivers and the super admin none, even if some are stored', () => {
      expect(effectivePermissions({ role: UserRole.DRIVER, permissions: [Permission.TRIPS_VIEW] })).toEqual([]);
      expect(effectivePermissions({ role: UserRole.SUPER_ADMIN, permissions: [Permission.TRIPS_VIEW] })).toEqual([]);
    });

    it('gives employees what is stored', () => {
      expect(effectivePermissions({ role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.TRIPS_VIEW] })).toEqual([
        Permission.TRIPS_VIEW,
      ]);
      expect(effectivePermissions({ role: UserRole.FLEET_ANALYST })).toEqual([]);
    });
  });

  describe('canViewTrips', () => {
    it('lets drivers, owners with trips and staff with TRIPS_VIEW see trips', () => {
      expect(canViewTrips({ role: UserRole.DRIVER })).toBe(true);
      expect(canViewTrips({ role: UserRole.SCHOOL_ADMINISTRATOR })).toBe(true);
      expect(canViewTrips({ role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.TRIPS_VIEW] })).toBe(true);
    });

    it('refuses staff without TRIPS_VIEW, insurers and the super admin', () => {
      expect(canViewTrips({ role: UserRole.DRIVER_INSTRUCTOR, permissions: [Permission.DRIVERS_VIEW] })).toBe(false);
      expect(canViewTrips({ role: UserRole.INSURANCE_MANAGER })).toBe(false);
      expect(canViewTrips({ role: UserRole.SUPER_ADMIN })).toBe(false);
    });
  });
});

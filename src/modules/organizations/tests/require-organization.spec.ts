import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { OrganizationsService } from '../organizations.service';
import { requireOrganization } from '../require-organization';

describe('requireOrganization', () => {
  it('returns the id it was given', () => {
    const id = new Types.ObjectId();
    expect(requireOrganization(id)).toBe(id);
  });

  it('is a 404 for a user without an organization', () => {
    expect(() => requireOrganization(undefined)).toThrow(NotFoundException);
    expect(() => requireOrganization(null)).toThrow(NotFoundException);
  });
});

describe('OrganizationsService.getById', () => {
  const repository = { findById: vi.fn() };
  const service = new OrganizationsService(repository as never, {} as never, {} as never, {} as never, {} as never, {} as never);

  it('returns the organization', async () => {
    const organization = { name: 'School' };
    repository.findById.mockResolvedValue(organization);
    expect(await service.getById('id')).toBe(organization);
  });

  it('is a 404 when it does not exist', async () => {
    repository.findById.mockResolvedValue(null);
    await expect(service.getById('id')).rejects.toThrow('Organization not found');
  });
});

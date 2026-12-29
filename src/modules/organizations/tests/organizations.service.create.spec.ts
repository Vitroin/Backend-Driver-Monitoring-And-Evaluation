import { mongo } from 'mongoose';
import { OrganizationSchema } from '../organization.model';
import { OrganizationsService } from '../organizations.service';

describe('OrganizationsService.createOrganization', () => {
  it('is a 409 when an organization of this type already has the name, and invites nobody', async () => {
    const repository = {
      create: vi.fn().mockRejectedValue(new mongo.MongoServerError({ message: 'E11000', code: 11000 })),
    };
    const auth = { inviteUser: vi.fn() };
    const transactions = { run: (work: () => Promise<unknown>) => work() };
    const factory = { createOrganization: vi.fn() };
    const service = new OrganizationsService(repository as never, factory as never, {} as never, transactions as never, auth as never, {} as never);

    await expect(service.createOrganization({ name: 'Cairo School' } as never)).rejects.toMatchObject({ status: 409 });
    expect(auth.inviteUser).not.toHaveBeenCalled();
  });

  it('keeps names unique per type, ignoring case', () => {
    expect(OrganizationSchema.indexes()).toContainEqual([
      { organizationType: 1, name: 1 },
      expect.objectContaining({ unique: true, collation: { locale: 'en', strength: 2 } }),
    ]);
  });
});

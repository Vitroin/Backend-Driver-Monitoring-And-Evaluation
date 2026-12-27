import { AuthController } from './auth.controller';

describe('AuthController.inviteUser', () => {
  it('answers with a message only, never the user (it holds the password hash)', async () => {
    const auth = { inviteUser: vi.fn().mockResolvedValue({ email: 'y@example.com', passwordHash: 'secret' }) };
    const controller = new AuthController(auth as never);
    await expect(controller.inviteUser({} as never)).resolves.toEqual({ message: 'User invited successfully' });
  });
});

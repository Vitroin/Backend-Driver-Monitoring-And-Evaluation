import { TransactionService } from './transactions.service';

describe('TransactionService', () => {
  const connection = { transaction: vi.fn() };
  const service = new TransactionService(connection as never);
  const email = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    email.mockResolvedValue(undefined);
    connection.transaction.mockImplementation((work: () => Promise<unknown>) => work());
  });

  it('runs an action once, after the commit, even when MongoDB tries again', async () => {
    connection.transaction.mockImplementation(async (work: () => Promise<unknown>) => {
      await work(); // the first try is thrown away
      const result = await work();
      expect(email).not.toHaveBeenCalled();
      return result;
    });
    expect(await service.run(async () => (await service.afterCommit(email), 'saved'))).toBe('saved');
    expect(email).toHaveBeenCalledTimes(1);
  });

  it('never runs the action when the transaction fails', async () => {
    const work = async () => {
      await service.afterCommit(email);
      throw new Error('not saved');
    };
    await expect(service.run(work)).rejects.toThrow('not saved');
    expect(email).not.toHaveBeenCalled();
  });

  it('waits for the outer transaction', async () => {
    await service.run(async () => {
      await service.run(() => service.afterCommit(email));
      expect(email).not.toHaveBeenCalled();
    });
    expect(email).toHaveBeenCalledTimes(1);
    expect(connection.transaction).toHaveBeenCalledTimes(1);
  });

  it('runs the action right away without a transaction, and passes on its error', async () => {
    email.mockRejectedValue(new Error('no mail server'));
    await expect(service.afterCommit(email)).rejects.toThrow('no mail server');
  });

  it('still returns what was saved when the action fails', async () => {
    vi.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
    email.mockRejectedValue(new Error('no mail server'));
    expect(await service.run(async () => (await service.afterCommit(email), 'saved'))).toBe('saved');
    expect(service['logger'].error).toHaveBeenCalledTimes(1);
  });
});

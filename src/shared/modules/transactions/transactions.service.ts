import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { type AfterCommit, transactionContext } from './transactions.context';

@Injectable()
export class TransactionService {
  private readonly logger = new Logger(TransactionService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  /**
   * Runs `work` in a transaction. Nested calls join the outer transaction instead of opening a new one.
   * MongoDB may run `work` more than once, so anything it can't undo, like an email, belongs in afterCommit().
   */
  async run<T>(work: () => Promise<T>): Promise<T> {
    if (transactionContext.getStore()) return work();

    let actions: AfterCommit[] = [];
    const result = await this.connection.transaction(() => {
      actions = []; // a new try starts over
      return transactionContext.run(actions, work);
    });

    for (const action of actions) {
      // Everything is saved by now, so a failure here must not look like the request failed
      await action().catch((error) => this.logger.error('An action after a transaction failed', error));
    }
    return result;
  }

  /** Runs `action` once the current transaction is saved, and never if it fails. Without a transaction, right away. */
  async afterCommit(action: AfterCommit): Promise<void> {
    const actions = transactionContext.getStore();
    if (actions) actions.push(action);
    else await action();
  }
}

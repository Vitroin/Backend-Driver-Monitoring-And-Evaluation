import { AsyncLocalStorage } from 'node:async_hooks';

export type AfterCommit = () => Promise<void>;

/** Set while a transaction is running in this request: what to do once it is saved. */
export const transactionContext = new AsyncLocalStorage<AfterCommit[]>();

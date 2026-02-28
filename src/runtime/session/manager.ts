import type { RuntimeSessionRef, RuntimeTurnResult } from "../contracts.ts";
import { SessionLockManager } from "./lock.ts";
import { RuntimeSessionStore } from "./store.ts";

export interface RuntimeSessionManagerOptions {
  store?: RuntimeSessionStore;
  lockManager?: SessionLockManager;
  now?: () => Date;
}

export class RuntimeSessionManager {
  private readonly store: RuntimeSessionStore;

  private readonly lockManager: SessionLockManager;

  private readonly now: () => Date;

  constructor(options: RuntimeSessionManagerOptions = {}) {
    this.store = options.store || new RuntimeSessionStore();
    this.lockManager = options.lockManager || new SessionLockManager();
    this.now = options.now || (() => new Date());
  }

  async runExclusive<T>(sessionKey: string, fn: () => Promise<T>): Promise<T> {
    return this.lockManager.runExclusive(sessionKey, fn);
  }

  resolveSession(sessionKey: string): RuntimeSessionRef {
    return this.store.resolveSession(sessionKey, this.now());
  }

  getCachedTurn(sessionKey: string, idempotencyKey: string): RuntimeTurnResult | null {
    return this.store.getTurnByIdempotency(sessionKey, idempotencyKey);
  }

  recordTurn(sessionKey: string, result: RuntimeTurnResult, idempotencyKey?: string): void {
    this.store.recordTurn(sessionKey, result, idempotencyKey);
  }

  getSession(sessionKey: string): RuntimeSessionRef | null {
    return this.store.getSession(sessionKey);
  }
}

export class SessionLockManager {
  private readonly tails = new Map<string, Promise<void>>();

  async runExclusive<T>(sessionKey: string, fn: () => Promise<T>): Promise<T> {
    const key = String(sessionKey || "").trim();
    if (!key) {
      throw new Error("sessionKey is required for locking.");
    }

    const prior = this.tails.get(key) || Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prior.then(() => gate);
    this.tails.set(key, chained);

    await prior;
    try {
      return await fn();
    } finally {
      release();
      const active = this.tails.get(key);
      if (active === chained) {
        this.tails.delete(key);
      }
    }
  }
}

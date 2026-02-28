import type { RuntimeSessionRef, RuntimeTurnResult } from "../contracts.ts";
import { buildTurnCacheKey, normalizeSessionKey } from "./keys.ts";

interface SessionRecord {
  ref: RuntimeSessionRef;
  turns: RuntimeTurnResult[];
}

export class RuntimeSessionStore {
  private readonly sessions = new Map<string, SessionRecord>();

  private readonly idempotency = new Map<string, RuntimeTurnResult>();

  resolveSession(sessionKey: string, now: Date = new Date()): RuntimeSessionRef {
    const key = normalizeSessionKey(sessionKey);
    const existing = this.sessions.get(key);
    if (existing) {
      existing.ref.updatedAt = now.toISOString();
      return { ...existing.ref };
    }

    const created: RuntimeSessionRef = {
      sessionKey: key,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      turns: 0
    };
    this.sessions.set(key, {
      ref: { ...created },
      turns: []
    });
    return created;
  }

  getTurnByIdempotency(sessionKey: string, idempotencyKey: string): RuntimeTurnResult | null {
    const cacheKey = buildTurnCacheKey(sessionKey, idempotencyKey);
    if (!cacheKey) return null;
    const value = this.idempotency.get(cacheKey);
    return value ? structuredClone(value) : null;
  }

  recordTurn(sessionKey: string, result: RuntimeTurnResult, idempotencyKey?: string): void {
    const key = normalizeSessionKey(sessionKey);
    const nowIso = new Date().toISOString();
    const record = this.sessions.get(key) || {
      ref: {
        sessionKey: key,
        createdAt: nowIso,
        updatedAt: nowIso,
        turns: 0
      },
      turns: []
    };

    record.turns.push(structuredClone(result));
    record.ref.turns += 1;
    record.ref.updatedAt = result.finishedAt || nowIso;
    this.sessions.set(key, record);

    const cacheKey = buildTurnCacheKey(key, idempotencyKey || "");
    if (cacheKey) {
      this.idempotency.set(cacheKey, structuredClone(result));
    }
  }

  getSession(sessionKey: string): RuntimeSessionRef | null {
    const key = normalizeSessionKey(sessionKey);
    const record = this.sessions.get(key);
    return record ? { ...record.ref } : null;
  }
}

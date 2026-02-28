import { resolve } from "node:path";
import type { RuntimeMode } from "./contracts.ts";

export interface RuntimeLifecycleAcquireOptions {
  stateRoot: string;
  runtimeMode: RuntimeMode;
  holderId: string;
}

interface RuntimeLifecycleEntry {
  mode: RuntimeMode;
  holders: Set<string>;
}

const ACTIVE_RUNTIME_BY_ROOT = new Map<string, RuntimeLifecycleEntry>();

export class RuntimeConflictError extends Error {
  readonly category = "runtime_conflict" as const;

  readonly retryable = true;

  constructor(message: string) {
    super(message);
    this.name = "RuntimeConflictError";
  }
}

function normalizeRoot(pathValue: string): string {
  const trimmed = String(pathValue || "").trim();
  if (!trimmed) {
    throw new Error("stateRoot is required.");
  }
  return resolve(trimmed);
}

export class RuntimeLifecycle {
  acquire(options: RuntimeLifecycleAcquireOptions): () => void {
    const root = normalizeRoot(options.stateRoot);
    const holder = String(options.holderId || "").trim() || "runtime-holder";
    const mode = options.runtimeMode;
    const entry = ACTIVE_RUNTIME_BY_ROOT.get(root);

    if (entry && entry.mode !== mode) {
      throw new RuntimeConflictError(
        `Runtime mode conflict for ${root}: active=${entry.mode}, requested=${mode}.`
      );
    }

    if (entry) {
      entry.holders.add(holder);
      return () => {
        entry.holders.delete(holder);
        if (entry.holders.size === 0) {
          ACTIVE_RUNTIME_BY_ROOT.delete(root);
        }
      };
    }

    ACTIVE_RUNTIME_BY_ROOT.set(root, {
      mode,
      holders: new Set([holder])
    });

    return () => {
      const active = ACTIVE_RUNTIME_BY_ROOT.get(root);
      if (!active) return;
      active.holders.delete(holder);
      if (active.holders.size === 0) {
        ACTIVE_RUNTIME_BY_ROOT.delete(root);
      }
    };
  }

  static resetForTests(): void {
    ACTIVE_RUNTIME_BY_ROOT.clear();
  }
}

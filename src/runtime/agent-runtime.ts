import type { UserTurn, RuntimeTurnResult } from "./contracts.js";
import { RuntimeLifecycle } from "./lifecycle.js";
import { runTurn, type RunTurnDeps } from "./run-turn.js";
import { RuntimeSessionManager } from "./session/manager.js";

export interface AgentRuntimeOptions extends Omit<RunTurnDeps, "sessionManager" | "lifecycle"> {
  sessionManager?: RuntimeSessionManager;
  lifecycle?: RuntimeLifecycle;
}

export class AgentRuntime {
  private readonly deps: RunTurnDeps;

  constructor(options: AgentRuntimeOptions) {
    const sessionManager = options.sessionManager || new RuntimeSessionManager();
    const lifecycle = options.lifecycle || new RuntimeLifecycle();
    this.deps = {
      ...options,
      sessionManager,
      lifecycle
    };
  }

  async turn(input: UserTurn): Promise<RuntimeTurnResult> {
    return runTurn(input, this.deps);
  }

  getSessionManager(): RuntimeSessionManager {
    return this.deps.sessionManager as RuntimeSessionManager;
  }

  getLifecycle(): RuntimeLifecycle {
    return this.deps.lifecycle as RuntimeLifecycle;
  }
}

export function createAgentRuntime(options: AgentRuntimeOptions): AgentRuntime {
  return new AgentRuntime(options);
}

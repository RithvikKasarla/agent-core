export type RuntimeMode = "local" | "cloud";

export type RuntimeEventStream = "lifecycle" | "assistant" | "tool" | "error";

export type RuntimeErrorCategory =
  | "validation"
  | "session"
  | "policy_denied"
  | "runtime_conflict"
  | "agent"
  | "persistence"
  | "timeout"
  | "cancelled"
  | "internal";

export interface RuntimeError {
  category: RuntimeErrorCategory;
  message: string;
  retryable: boolean;
  details?: Record<string, unknown>;
}

export interface RuntimeClientInfo {
  id?: string;
  surface?: string;
  metadata?: Record<string, unknown>;
}

export interface UserTurn {
  sessionKey: string;
  message: string;
  runtimeMode?: RuntimeMode;
  idempotencyKey?: string;
  client?: RuntimeClientInfo;
  metadata?: Record<string, unknown>;
}

export interface TurnContext {
  promptExtensions?: string[];
  meta?: Record<string, unknown>;
}

export interface TurnContextRequest {
  input: UserTurn;
  runtimeMode: RuntimeMode;
  stateRoot: string;
  workspaceDir: string;
  now: Date;
}

export interface RuntimeEvent {
  runId: string;
  sessionKey: string;
  seq: number;
  ts: string;
  stream: RuntimeEventStream;
  type: string;
  data: Record<string, unknown>;
}

export interface RuntimeSessionRef {
  sessionKey: string;
  createdAt: string;
  updatedAt: string;
  turns: number;
}

export interface RuntimeTurnResult {
  ok: boolean;
  runId: string;
  sessionKey: string;
  runtimeMode: RuntimeMode;
  outputText: string;
  events: RuntimeEvent[];
  error: RuntimeError | null;
  startedAt: string;
  finishedAt: string;
  persistence: {
    sessionUpdated: boolean;
    idempotencyStored: boolean;
  };
  meta: {
    model?: string;
    toolSummary?: Record<string, unknown>;
    promptChars?: number;
  };
}

export interface RuntimeExecutionInput {
  runId: string;
  input: UserTurn;
  session: RuntimeSessionRef;
  runtimeMode: RuntimeMode;
  systemPrompt: string;
  context: TurnContext | null;
  emit: (stream: RuntimeEventStream, type: string, data?: Record<string, unknown>) => RuntimeEvent;
}

export interface RuntimeExecutionResult {
  ok: boolean;
  outputText: string;
  model?: string;
  toolSummary?: Record<string, unknown>;
}

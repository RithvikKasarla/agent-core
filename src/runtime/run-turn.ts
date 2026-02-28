import { join } from "node:path";
import { buildSystemPrompt, type PromptBuildContext } from "../prompt/builder.ts";
import { createRuntimeEventWriter } from "./event-stream.ts";
import {
  type RuntimeError,
  type RuntimeExecutionInput,
  type RuntimeExecutionResult,
  type RuntimeMode,
  type RuntimeTurnResult,
  type TurnContext,
  type TurnContextRequest,
  type UserTurn
} from "./contracts.ts";
import { RuntimeLifecycle, RuntimeConflictError } from "./lifecycle.ts";
import { RuntimeSessionManager } from "./session/manager.ts";

export interface RunTurnDeps {
  execute: (input: RuntimeExecutionInput) => Promise<RuntimeExecutionResult>;
  sessionManager?: RuntimeSessionManager;
  lifecycle?: RuntimeLifecycle;
  promptBuilder?: (context: PromptBuildContext) => Promise<string>;
  contextProvider?: (request: TurnContextRequest) => Promise<TurnContext | null>;
  errorClassifier?: (error: unknown) => RuntimeError;
  now?: () => Date;
  runIdGenerator?: () => string;
  onEvent?: (event: RuntimeTurnResult["events"][number]) => void;
  stateRoot?: string;
  workspaceDir?: string;
}

function normalizeText(value: unknown): string {
  return String(value || "").trim();
}

function normalizeErrorMessage(error: unknown, fallback = "Runtime execution failed."): string {
  if (error instanceof Error) {
    const message = normalizeText(error.message);
    if (message) return message;
  }
  const text = normalizeText(error);
  return text || fallback;
}

function createRuntimeError(
  category: RuntimeError["category"],
  message: string,
  retryable: boolean,
  details?: Record<string, unknown>
): RuntimeError {
  return {
    category,
    message: normalizeText(message) || "Runtime execution failed.",
    retryable,
    ...(details ? { details } : {})
  };
}

function classifyExecutionError(error: unknown): RuntimeError {
  const message = normalizeErrorMessage(error);
  const lowered = message.toLowerCase();
  const details =
    error && typeof error === "object"
      ? {
          ...(Object.prototype.hasOwnProperty.call(error, "code")
            ? { code: String((error as { code?: unknown }).code || "") }
            : {}),
          ...(Object.prototype.hasOwnProperty.call(error, "fingerprint")
            ? { fingerprint: String((error as { fingerprint?: unknown }).fingerprint || "") }
            : {})
        }
      : undefined;

  if (lowered.includes("approval_required")) {
    return createRuntimeError("policy_denied", message, true, {
      ...(details || {}),
      approvalRequired: true
    });
  }
  if (lowered.includes("policy_denied")) {
    return createRuntimeError("policy_denied", message, false, details);
  }
  if (lowered.includes("timed out") || lowered.includes("timeout")) {
    return createRuntimeError("timeout", message, true, details);
  }
  if (lowered.includes("cancelled") || lowered.includes("aborted")) {
    return createRuntimeError("cancelled", message, true, details);
  }
  return createRuntimeError("internal", message, true, details);
}

function resolveRuntimeMode(value: unknown): RuntimeMode {
  const mode = normalizeText(value).toLowerCase();
  if (mode === "cloud") return "cloud";
  return "local";
}

function resolveStateRoot(deps: RunTurnDeps): string {
  const explicit = normalizeText(deps.stateRoot);
  if (explicit) return explicit;

  const agentCoreRoot = normalizeText(process.env.AGENT_CORE_HOME);
  if (agentCoreRoot) return agentCoreRoot;

  const compatibilityRoot = normalizeText(process.env.VANNALAB_HOME);
  if (compatibilityRoot) return compatibilityRoot;

  const home = normalizeText(process.env.HOME);
  if (!home) return ".agent-core";
  return join(home, ".agent-core");
}

function resolveWorkspaceDir(deps: RunTurnDeps, stateRoot: string): string {
  const explicit = normalizeText(deps.workspaceDir);
  if (explicit) return explicit;
  return join(stateRoot, "workspace");
}

function normalizeExtensions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => normalizeText(entry)).filter(Boolean);
}

export async function runTurn(input: UserTurn, deps: RunTurnDeps): Promise<RuntimeTurnResult> {
  const now = deps.now || (() => new Date());
  const startedAt = now();
  const runId = normalizeText(deps.runIdGenerator ? deps.runIdGenerator() : "") || `run-${startedAt.getTime().toString(36)}`;
  const runtimeMode = resolveRuntimeMode(input.runtimeMode);
  const sessionKey = normalizeText(input.sessionKey);
  const message = normalizeText(input.message);
  const stateRoot = resolveStateRoot(deps);
  const workspaceDir = resolveWorkspaceDir(deps, stateRoot);
  const sessionManager = deps.sessionManager || new RuntimeSessionManager({ now });
  const lifecycle = deps.lifecycle || new RuntimeLifecycle();
  const errorClassifier = deps.errorClassifier || classifyExecutionError;

  const eventWriter = createRuntimeEventWriter({
    runId,
    sessionKey,
    now,
    onEvent: deps.onEvent
  });

  const baseResult = (
    ok: boolean,
    outputText: string,
    error: RuntimeError | null,
    idempotencyStored: boolean,
    promptChars?: number,
    model?: string,
    toolSummary?: Record<string, unknown>
  ): RuntimeTurnResult => ({
    ok,
    runId,
    sessionKey,
    runtimeMode,
    outputText,
    events: eventWriter.list(),
    error,
    startedAt: startedAt.toISOString(),
    finishedAt: now().toISOString(),
    persistence: {
      sessionUpdated: true,
      idempotencyStored
    },
    meta: {
      ...(typeof promptChars === "number" ? { promptChars } : {}),
      ...(model ? { model } : {}),
      ...(toolSummary ? { toolSummary } : {})
    }
  });

  if (!sessionKey) {
    const error = createRuntimeError("validation", "sessionKey is required.", false);
    eventWriter.emit("error", "validation_failed", { message: error.message });
    return baseResult(false, "", error, false);
  }

  if (!message) {
    const error = createRuntimeError("validation", "message is required.", false);
    eventWriter.emit("error", "validation_failed", { message: error.message });
    return baseResult(false, "", error, false);
  }

  return sessionManager.runExclusive(sessionKey, async () => {
    const cached =
      normalizeText(input.idempotencyKey) && input.idempotencyKey
        ? sessionManager.getCachedTurn(sessionKey, input.idempotencyKey)
        : null;
    if (cached) {
      const marker = {
        runId: cached.runId,
        sessionKey: cached.sessionKey,
        seq: (cached.events.at(-1)?.seq || 0) + 1,
        ts: now().toISOString(),
        stream: "lifecycle" as const,
        type: "idempotency_hit",
        data: {
          idempotencyKey: normalizeText(input.idempotencyKey)
        }
      };
      return {
        ...cached,
        events: [...cached.events, marker],
        persistence: {
          ...cached.persistence,
          idempotencyStored: true
        }
      };
    }

    eventWriter.emit("lifecycle", "starting", {
      runtimeMode,
      clientId: normalizeText(input.client?.id || input.client?.surface)
    });

    const session = sessionManager.resolveSession(sessionKey);
    eventWriter.emit("lifecycle", "session_resolved", {
      sessionTurns: session.turns
    });

    let releaseLifecycle: (() => void) | null = null;
    try {
      releaseLifecycle = lifecycle.acquire({
        stateRoot,
        runtimeMode,
        holderId: runId
      });
      eventWriter.emit("lifecycle", "runtime_acquired", {
        stateRoot,
        runtimeMode
      });
    } catch (error) {
      const runtimeError =
        error instanceof RuntimeConflictError
          ? createRuntimeError("runtime_conflict", error.message, true)
          : createRuntimeError("internal", normalizeErrorMessage(error), true);
      eventWriter.emit("error", "runtime_acquire_failed", { message: runtimeError.message });
      const failed = baseResult(false, "", runtimeError, false);
      sessionManager.recordTurn(sessionKey, failed, input.idempotencyKey);
      return failed;
    }

    try {
      let context: TurnContext | null = null;
      if (deps.contextProvider) {
        context = await deps.contextProvider({
          input,
          runtimeMode,
          stateRoot,
          workspaceDir,
          now: startedAt
        });
      }

      if (context) {
        eventWriter.emit("lifecycle", "context_ready", {
          extensionCount: normalizeExtensions(context.promptExtensions).length,
          ...(context.meta ? { meta: context.meta } : {})
        });
      }

      const promptBuilder = deps.promptBuilder || buildSystemPrompt;
      const systemPrompt = await promptBuilder({
        input,
        runtimeMode,
        stateRoot,
        workspaceDir,
        extensions: normalizeExtensions(context?.promptExtensions)
      });
      eventWriter.emit("lifecycle", "prompt_ready", {
        chars: systemPrompt.length
      });

      const execution = await deps.execute({
        runId,
        input,
        session,
        runtimeMode,
        systemPrompt,
        context,
        emit: eventWriter.emit
      });

      if (execution.ok) {
        eventWriter.emit("lifecycle", "completed", {
          ok: true
        });
        const result = baseResult(
          true,
          normalizeText(execution.outputText),
          null,
          Boolean(normalizeText(input.idempotencyKey)),
          systemPrompt.length,
          execution.model,
          execution.toolSummary
        );
        sessionManager.recordTurn(sessionKey, result, input.idempotencyKey);
        return result;
      }

      const runtimeError = createRuntimeError("agent", "Agent execution returned an unsuccessful result.", true);
      eventWriter.emit("error", "execution_failed", {
        message: runtimeError.message
      });
      const failed = baseResult(
        false,
        normalizeText(execution.outputText),
        runtimeError,
        Boolean(normalizeText(input.idempotencyKey)),
        systemPrompt.length,
        execution.model,
        execution.toolSummary
      );
      sessionManager.recordTurn(sessionKey, failed, input.idempotencyKey);
      return failed;
    } catch (error) {
      const runtimeError = errorClassifier(error);
      eventWriter.emit("error", "run_failed", {
        message: runtimeError.message
      });
      const failed = baseResult(false, "", runtimeError, Boolean(normalizeText(input.idempotencyKey)));
      sessionManager.recordTurn(sessionKey, failed, input.idempotencyKey);
      return failed;
    } finally {
      releaseLifecycle?.();
    }
  });
}

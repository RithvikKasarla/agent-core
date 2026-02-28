import test from "node:test";
import assert from "node:assert/strict";
import { runTurn } from "../src/runtime/run-turn.ts";
import { RuntimeSessionManager } from "../src/runtime/session/manager.ts";
import { RuntimeLifecycle } from "../src/runtime/lifecycle.ts";

function createClock(seedIso = "2026-02-19T12:00:00.000Z") {
  let cursor = new Date(seedIso).getTime();
  return () => {
    const next = new Date(cursor);
    cursor += 1_000;
    return next;
  };
}

test("runTurn emits ordered events and returns assistant output", async () => {
  const now = createClock();
  const sessionManager = new RuntimeSessionManager({ now });
  const lifecycle = new RuntimeLifecycle();

  const result = await runTurn(
    {
      sessionKey: "session-1",
      message: "hello runtime",
      runtimeMode: "local",
      client: { id: "test-client" }
    },
    {
      now,
      sessionManager,
      lifecycle,
      stateRoot: "/tmp/agent-core-runtime-test",
      execute: async ({ emit }) => {
        emit("assistant", "delta", { delta: "Hello" });
        emit("assistant", "delta", { delta: " world" });
        return {
          ok: true,
          outputText: "Hello world",
          model: "openai/gpt-5"
        };
      }
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.outputText, "Hello world");
  assert.equal(result.meta.model, "openai/gpt-5");

  const seq = result.events.map((event) => event.seq);
  assert.deepEqual(seq, seq.slice().sort((a, b) => a - b));
  assert.ok(result.events.some((event) => event.type === "prompt_ready"));
  assert.ok(result.events.some((event) => event.type === "completed"));
  assert.ok(result.events.some((event) => event.type === "delta"));
});

test("runTurn enforces idempotency and does not re-execute duplicate turn", async () => {
  const now = createClock("2026-02-19T13:00:00.000Z");
  const sessionManager = new RuntimeSessionManager({ now });
  const lifecycle = new RuntimeLifecycle();
  let executions = 0;

  const deps = {
    now,
    sessionManager,
    lifecycle,
    stateRoot: "/tmp/agent-core-runtime-test-idempotency",
    execute: async () => {
      executions += 1;
      return {
        ok: true,
        outputText: "stable reply"
      };
    }
  };

  const first = await runTurn(
    {
      sessionKey: "session-2",
      message: "same message",
      runtimeMode: "local",
      idempotencyKey: "dup-1"
    },
    deps
  );

  const second = await runTurn(
    {
      sessionKey: "session-2",
      message: "same message",
      runtimeMode: "local",
      idempotencyKey: "dup-1"
    },
    deps
  );

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(first.outputText, "stable reply");
  assert.equal(second.outputText, "stable reply");
  assert.equal(executions, 1);
  assert.ok(second.events.some((event) => event.type === "idempotency_hit"));
});

test("runTurn rejects mixed local/cloud ownership for same state root", async () => {
  const now = createClock("2026-02-19T14:00:00.000Z");
  const sessionManager = new RuntimeSessionManager({ now });
  const lifecycle = new RuntimeLifecycle();
  const stateRoot = "/tmp/agent-core-runtime-test-conflict";

  const release = lifecycle.acquire({
    stateRoot,
    runtimeMode: "local",
    holderId: "external-holder"
  });

  try {
    const result = await runTurn(
      {
        sessionKey: "session-3",
        message: "conflict check",
        runtimeMode: "cloud"
      },
      {
        now,
        sessionManager,
        lifecycle,
        stateRoot,
        execute: async () => ({ ok: true, outputText: "should not run" })
      }
    );

    assert.equal(result.ok, false);
    assert.equal(result.error?.category, "runtime_conflict");
  } finally {
    release();
  }
});

test("runTurn passes context from contextProvider into prompt and lifecycle events", async () => {
  const now = createClock("2026-02-19T15:00:00.000Z");
  const sessionManager = new RuntimeSessionManager({ now });
  const lifecycle = new RuntimeLifecycle();
  let receivedSystemPrompt = "";

  const result = await runTurn(
    {
      sessionKey: "session-4",
      message: "use context",
      runtimeMode: "local"
    },
    {
      now,
      sessionManager,
      lifecycle,
      stateRoot: "/tmp/agent-core-runtime-test-context",
      contextProvider: async () => ({
        promptExtensions: ["<available_capabilities>\n- web_search\n</available_capabilities>"],
        meta: { source: "fixture" }
      }),
      promptBuilder: async (ctx) => {
        assert.equal(Array.isArray(ctx.extensions), true);
        assert.equal(ctx.extensions.length, 1);
        return `SYSTEM\n\n${ctx.extensions[0]}`;
      },
      execute: async ({ systemPrompt, context }) => {
        receivedSystemPrompt = systemPrompt;
        assert.equal(context?.meta?.source, "fixture");
        return {
          ok: true,
          outputText: "done"
        };
      }
    }
  );

  assert.equal(result.ok, true);
  assert.match(receivedSystemPrompt, /available_capabilities/);
  assert.ok(result.events.some((event) => event.type === "context_ready"));
});

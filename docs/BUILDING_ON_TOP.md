# Building On Top Of `vanna-agent-core`

This guide shows how to use `vanna-agent-core` as the orchestration layer in your own app.

The intended model is: **your app owns product logic and adapters; this package owns deterministic turn orchestration primitives**.

## 1) Pull The Repo

```bash
git clone <your-repo-url> agent-core
cd agent-core
npm install
```

If you want this code as a dependency inside another project:

```bash
npm install ../agent-core
```

Or directly from git:

```bash
npm install git+ssh://git@github.com/<org>/<repo>.git#main
```

Or publish it and consume from npm:

```bash
npm install vanna-agent-core
```

## 2) Core Integration Pattern

Wire one long-lived runtime instance in your app process.

1. `execute`: required model/tool execution function.
2. `contextProvider`: optional per-turn context and prompt extensions.
3. `promptBuilder`: optional custom prompt composition.
4. `onEvent`: optional event streaming hook for UI/websocket.
5. `errorClassifier`: optional custom error mapping.

Minimal shape in an application service:

```ts
import { createAgentRuntime } from "vanna-agent-core/runtime";

export const runtime = createAgentRuntime({
  stateRoot: "/var/lib/my-app/agent-core",
  execute: async ({ emit, input }) => {
    emit("lifecycle", "model_start", { provider: "my-provider" });
    const outputText = `You said: ${input.message}`;
    emit("lifecycle", "model_end", { ok: true });
    return { ok: true, outputText };
  }
});
```

Then call it per request:

```ts
const result = await runtime.turn({
  sessionKey: req.user.id,
  message: req.body.message,
  runtimeMode: "local"
});
```

## 3) Recommended Production Layering

1. API/server layer:
   - validates external request payloads.
   - maps external auth/session identity into `UserTurn`.
2. Runtime orchestration layer:
   - calls `runTurn(...)`.
   - keeps session/lifecycle ownership centralized.
3. Execution adapter layer:
   - provider SDK calls.
   - tool registry and policy enforcement.
4. UI transport layer:
   - streams `onEvent` callbacks to clients.

## 3.1) Web API Example (Express)

```ts
import express from "express";
import { createAgentRuntime } from "vanna-agent-core/runtime";

const app = express();
app.use(express.json());

const runtime = createAgentRuntime({
  stateRoot: "/var/lib/my-app/agent-core",
  onEvent: (event) => {
    // Forward to logs/telemetry/socket layer.
    console.log(event.stream, event.type);
  },
  execute: async ({ input }) => ({
    ok: true,
    outputText: `assistant: ${input.message}`
  })
});

app.post("/turn", async (req, res) => {
  const result = await runtime.turn({
    sessionKey: String(req.body.sessionKey || "anonymous"),
    message: String(req.body.message || ""),
    runtimeMode: "local"
  });
  res.json(result);
});
```

## 4) Persistence Notes

Current package storage is intentionally in-memory:

1. Session records are in-memory (`RuntimeSessionStore`).
2. Idempotency cache is in-memory.
3. Session locking is in-memory.

For multi-process or long-lived systems, replace these with your own durable components via:

1. custom `sessionManager` passed to `runTurn(...)`.
2. process-safe/distributed locking strategy.

## 5) Runtime Root Resolution

Default root resolution in `runTurn`:

1. `deps.stateRoot` (highest priority)
2. `AGENT_CORE_HOME`
3. `VANNALAB_HOME` (compatibility fallback)
4. `~/.agent-core`

For deterministic deployments, always pass `stateRoot` explicitly.

## 6) Event Streaming Contract

Each event includes:

1. `runId`
2. `sessionKey`
3. monotonic `seq`
4. `ts`
5. `stream` (`lifecycle|assistant|tool|error`)
6. `type`
7. `data`

Use `onEvent(event)` to forward events to logs, websockets, or UI channels.

## 7) Suggested First Extensions

1. Add a provider adapter in your app that implements `execute`.
2. Add policy-aware tool execution in `execute` (approval and allowlist).
3. Add a `contextProvider` for capabilities and retrieval snippets.
4. Replace in-memory sessions with a durable backend.

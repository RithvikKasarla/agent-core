# API Reference

For source setup and integration patterns, see `docs/BUILDING_ON_TOP.md`.

## Runtime Contracts

Exports from `vanna-agent-core/runtime`:

1. `createAgentRuntime(options)`, `AgentRuntime`
2. `runTurn(input, deps)`
3. `RuntimeSessionManager`, `RuntimeSessionStore`, `SessionLockManager`
4. `RuntimeLifecycle`, `RuntimeConflictError`
5. `createRuntimeEventWriter`
6. Contract types from `src/runtime/contracts.ts`

### `createAgentRuntime(options)`

Creates a long-lived runtime facade for application integration.

Usage:

```ts
const runtime = createAgentRuntime({
  stateRoot: "/tmp/agent-core",
  execute: async ({ input }) => ({ ok: true, outputText: input.message })
});

const result = await runtime.turn({
  sessionKey: "user-1",
  message: "hello",
  runtimeMode: "local"
});
```

### `runTurn(input, deps)`

Input:

1. `sessionKey: string` (required)
2. `message: string` (required)
3. `runtimeMode?: "local" | "cloud"`
4. `idempotencyKey?: string`
5. `client?: { id?: string; surface?: string; metadata?: Record<string, unknown> }`
6. `metadata?: Record<string, unknown>`

Dependencies:

1. `execute(input)` required
2. `contextProvider(request)?`
3. `promptBuilder(context)?`
4. `errorClassifier(error)?`
5. `sessionManager?`
6. `lifecycle?`
7. `now?`, `runIdGenerator?`, `onEvent?`
8. `stateRoot?`, `workspaceDir?`

### `RuntimeExecutionInput`

1. `runId`
2. `input`
3. `session`
4. `runtimeMode`
5. `systemPrompt`
6. `context`
7. `emit(stream, type, data?)`

### `TurnContext`

1. `promptExtensions?: string[]`
2. `meta?: Record<string, unknown>`

## Prompt Helpers

Exports from `vanna-agent-core/prompt`:

1. `buildSystemPrompt(context)`
2. `loadPersonalityContext({ workspaceDir })`
3. `buildRuntimePolicySection()`

`buildSystemPrompt` includes:

1. `<runtime_policy>`
2. `<runtime_context>`
3. `<soul>`
4. `<user_profile>`
5. `<risk_policy>`
6. `<runtime_extensions>`

## Error Semantics

`RuntimeError.category` values:

1. `validation`
2. `session`
3. `policy_denied`
4. `runtime_conflict`
5. `agent`
6. `persistence`
7. `timeout`
8. `cancelled`
9. `internal`

## Versioning Policy

1. Additive contract changes are minor releases.
2. Breaking contract changes require major release.
3. Runtime event shape/order guarantees are treated as contract.

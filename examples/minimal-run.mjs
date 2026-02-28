import { runTurn } from "../src/runtime/run-turn.ts";

const result = await runTurn(
  {
    sessionKey: "example-minimal",
    message: "hello",
    runtimeMode: "local"
  },
  {
    stateRoot: "/tmp/agent-core-example",
    execute: async ({ emit }) => {
      emit("assistant", "delta", { delta: "Hello" });
      emit("assistant", "delta", { delta: " from agent-core" });
      return {
        ok: true,
        outputText: "Hello from agent-core",
        model: "example-model"
      };
    }
  }
);

console.log(JSON.stringify(result, null, 2));

import { runTurn } from "../src/runtime/run-turn.ts";

const result = await runTurn(
  {
    sessionKey: "example-hooks",
    message: "Show hook behavior",
    runtimeMode: "local"
  },
  {
    stateRoot: "/tmp/agent-core-example",
    contextProvider: async () => ({
      promptExtensions: ["<available_capabilities>\n- web_search\n- bash\n</available_capabilities>"],
      meta: { source: "example" }
    }),
    promptBuilder: async (ctx) => {
      const ext = Array.isArray(ctx.extensions) ? ctx.extensions.join("\n\n") : "";
      return ["<system>", "You are a deterministic agent runtime.", ext, "</system>"].join("\n");
    },
    execute: async ({ context, systemPrompt, emit }) => {
      emit("tool", "tool_execution_start", { name: "example_tool" });
      emit("tool", "tool_execution_end", { name: "example_tool", ok: true });
      return {
        ok: true,
        outputText: `Context source=${context?.meta?.source || "unknown"}; promptChars=${systemPrompt.length}`
      };
    },
    onEvent: (event) => {
      if (event.stream === "tool") {
        process.stdout.write(`[tool-event] ${event.type}\n`);
      }
    }
  }
);

console.log(JSON.stringify({ ok: result.ok, text: result.outputText }, null, 2));

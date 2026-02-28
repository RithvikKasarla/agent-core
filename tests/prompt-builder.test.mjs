import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { buildSystemPrompt } from "../src/prompt/builder.ts";

test("system prompt builder composes policy, runtime context, personality, and extensions", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "agent-core-system-prompt-"));
  try {
    const workspaceDir = path.join(root, "workspace");
    await mkdir(workspaceDir, { recursive: true });
    await writeFile(path.join(workspaceDir, "SOUL.md"), "# Soul\n\nOperate with precision.\n", "utf8");
    await writeFile(path.join(workspaceDir, "USER.md"), "# User\n\nPrefers concise risk framing.\n", "utf8");
    await writeFile(path.join(workspaceDir, "RISK_POLICY.md"), "# Risk\n\nNever exceed daily loss cap.\n", "utf8");

    const prompt = await buildSystemPrompt({
      input: {
        sessionKey: "session-1",
        message: "build prompt",
        client: { id: "desktop-host" }
      },
      runtimeMode: "local",
      workspaceDir,
      extensions: ["<available_capabilities>\n- web_search\n</available_capabilities>"]
    });

    assert.match(prompt, /<runtime_policy>/);
    assert.match(prompt, /<runtime_context>/);
    assert.match(prompt, /<soul>/);
    assert.match(prompt, /<user_profile>/);
    assert.match(prompt, /<risk_policy>/);
    assert.match(prompt, /<runtime_extensions>/);

    assert.ok(prompt.indexOf("<runtime_policy>") < prompt.indexOf("<soul>"));
    assert.ok(prompt.indexOf("<soul>") < prompt.indexOf("<runtime_extensions>"));
    assert.match(prompt, /available_capabilities/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

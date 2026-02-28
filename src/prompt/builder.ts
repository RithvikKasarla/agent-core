import { join } from "node:path";
import { loadPersonalityContext, type PersonalityContext } from "./personality-loader.ts";
import { buildRuntimePolicySection } from "./policy.ts";
import type { RuntimeMode, UserTurn } from "../runtime/contracts.ts";

export interface PromptBuildContext {
  input: UserTurn;
  runtimeMode: RuntimeMode;
  stateRoot?: string;
  workspaceDir?: string;
  personality?: Partial<PersonalityContext> | null;
  extensions?: string[];
}

function normalizeText(value: unknown): string {
  return String(value || "").trim();
}

function normalizeExtensions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => normalizeText(entry)).filter(Boolean);
}

function buildRuntimeInfoSection(runtimeMode: RuntimeMode, clientId: string): string {
  const lines = ["<runtime_context>", `- mode: ${runtimeMode}`];
  if (clientId) {
    lines.push(`- client: ${clientId}`);
  }
  lines.push("</runtime_context>");
  return lines.join("\n");
}

function buildPersonalitySection(label: string, body: string): string {
  const trimmed = normalizeText(body);
  if (!trimmed) {
    return `<${label}>\n(none)\n</${label}>`;
  }
  return `<${label}>\n${trimmed}\n</${label}>`;
}

function buildExtensionsSection(extensions: string[]): string {
  if (extensions.length === 0) {
    return "<runtime_extensions>\n(none)\n</runtime_extensions>";
  }

  const lines = ["<runtime_extensions>"];
  for (let index = 0; index < extensions.length; index += 1) {
    lines.push(`## extension_${index + 1}`);
    lines.push(extensions[index]);
  }
  lines.push("</runtime_extensions>");
  return lines.join("\n");
}

function normalizePersonality(value: Partial<PersonalityContext> | null | undefined): PersonalityContext {
  return {
    soul: normalizeText(value?.soul),
    user: normalizeText(value?.user),
    riskPolicy: normalizeText(value?.riskPolicy)
  };
}

export async function buildSystemPrompt(context: PromptBuildContext): Promise<string> {
  const workspaceDir =
    normalizeText(context.workspaceDir) ||
    (normalizeText(context.stateRoot) ? join(normalizeText(context.stateRoot), "workspace") : "");
  const clientId = normalizeText(context.input.client?.id || context.input.client?.surface);

  const personality = context.personality
    ? normalizePersonality(context.personality)
    : await loadPersonalityContext({ workspaceDir });

  const sections: string[] = [];
  sections.push(buildRuntimePolicySection());
  sections.push(buildRuntimeInfoSection(context.runtimeMode, clientId));
  sections.push(buildPersonalitySection("soul", personality.soul));
  sections.push(buildPersonalitySection("user_profile", personality.user));
  sections.push(buildPersonalitySection("risk_policy", personality.riskPolicy));
  sections.push(buildExtensionsSection(normalizeExtensions(context.extensions)));

  return sections.join("\n\n");
}

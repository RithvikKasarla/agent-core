import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface PersonalityContext {
  soul: string;
  user: string;
  riskPolicy: string;
}

export interface LoadPersonalityContextOptions {
  workspaceDir: string;
}

function normalizeText(value: unknown): string {
  return String(value || "").trim();
}

async function readOptional(path: string): Promise<string> {
  try {
    const raw = await readFile(path, "utf8");
    return normalizeText(raw);
  } catch {
    return "";
  }
}

export async function loadPersonalityContext(
  options: LoadPersonalityContextOptions
): Promise<PersonalityContext> {
  const workspaceDir = normalizeText(options.workspaceDir);
  if (!workspaceDir) {
    return {
      soul: "",
      user: "",
      riskPolicy: ""
    };
  }

  const [soul, user, riskPolicy] = await Promise.all([
    readOptional(join(workspaceDir, "SOUL.md")),
    readOptional(join(workspaceDir, "USER.md")),
    readOptional(join(workspaceDir, "RISK_POLICY.md"))
  ]);

  return {
    soul,
    user,
    riskPolicy
  };
}

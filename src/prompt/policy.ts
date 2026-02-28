export function buildRuntimePolicySection(): string {
  return [
    "<runtime_policy>",
    "- Runtime is the single business-logic authority.",
    "- Tool and write paths should be policy-gated.",
    "- Preserve deterministic contracts and replayability.",
    "- Emit auditable events tied to run/session identifiers.",
    "</runtime_policy>"
  ].join("\n");
}

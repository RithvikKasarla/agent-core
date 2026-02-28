function normalizeText(value: unknown): string {
  return String(value || "").trim();
}

export function normalizeSessionKey(value: unknown): string {
  const key = normalizeText(value);
  if (!key) {
    throw new Error("sessionKey is required.");
  }
  return key;
}

export function normalizeIdempotencyKey(value: unknown): string {
  return normalizeText(value);
}

export function buildTurnCacheKey(sessionKey: string, idempotencyKey: string): string {
  const normalizedSession = normalizeSessionKey(sessionKey);
  const normalizedIdempotency = normalizeIdempotencyKey(idempotencyKey);
  if (!normalizedIdempotency) {
    return "";
  }
  return `${normalizedSession}::${normalizedIdempotency}`;
}

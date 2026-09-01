import crypto from "crypto";

const KEY_PREFIX = "azora_";
const KEY_BYTES = 32;

/**
 * Generate a new API key. Returns the raw key (shown once to the user)
 * and the SHA-256 hash (stored in the database).
 */
export function generateApiKey(): { raw: string; hash: string; hint: string } {
  const randomPart = crypto.randomBytes(KEY_BYTES).toString("hex");
  const raw = `${KEY_PREFIX}${randomPart}`;
  const hash = hashApiKey(raw);
  const hint = raw.slice(-4);
  return { raw, hash, hint };
}

/**
 * Hash an API key using SHA-256 for storage/lookup.
 */
export function hashApiKey(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

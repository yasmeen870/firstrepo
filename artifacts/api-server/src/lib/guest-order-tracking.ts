import { createHash, randomBytes } from "node:crypto";

export const GUEST_ORDER_TRACKING_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const TRACKING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function createGuestOrderTrackingCredential(now = new Date()): {
  token: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashGuestOrderTrackingToken(token)!,
    expiresAt: new Date(now.getTime() + GUEST_ORDER_TRACKING_LIFETIME_MS),
  };
}

export function hashGuestOrderTrackingToken(token: string): string | null {
  if (!TRACKING_TOKEN_PATTERN.test(token)) return null;
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isGuestOrderTrackingCredentialActive(
  token: string,
  storedTokenHash: string | null,
  expiresAt: Date | string | null,
  now = new Date(),
): boolean {
  const tokenHash = hashGuestOrderTrackingToken(token);
  if (!tokenHash || !storedTokenHash || tokenHash !== storedTokenHash || expiresAt == null) {
    return false;
  }
  const expiryTime =
    expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  return Number.isFinite(expiryTime) && expiryTime > now.getTime();
}

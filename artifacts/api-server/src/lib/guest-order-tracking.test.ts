import assert from "node:assert/strict";
import test from "node:test";
import {
  createGuestOrderTrackingCredential,
  GUEST_ORDER_TRACKING_LIFETIME_MS,
  hashGuestOrderTrackingToken,
  isGuestOrderTrackingCredentialActive,
} from "./guest-order-tracking.js";

test("guest tracking credentials are random, hashed, and expire after 30 days", () => {
  const now = new Date("2026-12-12T00:00:00.000Z");
  const first = createGuestOrderTrackingCredential(now);
  const second = createGuestOrderTrackingCredential(now);

  assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first.token, second.token);
  assert.equal(first.tokenHash, hashGuestOrderTrackingToken(first.token));
  assert.notEqual(first.tokenHash, first.token);
  assert.equal(
    first.expiresAt.getTime(),
    now.getTime() + GUEST_ORDER_TRACKING_LIFETIME_MS,
  );
});

test("malformed, missing, and expired guest links are denied", () => {
  const now = new Date("2026-12-12T00:00:00.000Z");
  const credential = createGuestOrderTrackingCredential(now);

  assert.equal(
    isGuestOrderTrackingCredentialActive(
      credential.token,
      credential.tokenHash,
      credential.expiresAt,
      now,
    ),
    true,
  );
  assert.equal(
    isGuestOrderTrackingCredentialActive(
      "not-a-token",
      credential.tokenHash,
      credential.expiresAt,
      now,
    ),
    false,
  );
  assert.equal(
    isGuestOrderTrackingCredentialActive(
      createGuestOrderTrackingCredential(now).token,
      credential.tokenHash,
      credential.expiresAt,
      now,
    ),
    false,
    "a validly shaped token for another order must not match this order",
  );
  assert.equal(
    isGuestOrderTrackingCredentialActive(
      credential.token,
      credential.tokenHash,
      null,
      now,
    ),
    false,
  );
  assert.equal(
    isGuestOrderTrackingCredentialActive(
      credential.token,
      credential.tokenHash,
      new Date(now.getTime() - 1),
      now,
    ),
    false,
  );
});

test("guest tracking tokens cannot be hashed from malformed input", () => {
  assert.equal(hashGuestOrderTrackingToken(""), null);
  assert.equal(hashGuestOrderTrackingToken("x".repeat(42)), null);
  assert.equal(hashGuestOrderTrackingToken("x".repeat(44)), null);
});

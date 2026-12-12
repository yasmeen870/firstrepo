import assert from "node:assert/strict";
import test from "node:test";
import {
  isMatchingPaidSession,
  toStripeKwdAmount,
} from "./stripe-pricing";

test("KWD totals convert to Stripe's thousand-unit amount", () => {
  assert.equal(toStripeKwdAmount(12.345), 12345);
  assert.equal(toStripeKwdAmount(0.001), 1);
});

test("invalid KWD totals are rejected", () => {
  assert.throws(() => toStripeKwdAmount(-1), RangeError);
  assert.throws(() => toStripeKwdAmount(Number.NaN), RangeError);
});

test("only a complete, paid session with matching order values is accepted", () => {
  const session = {
    status: "complete",
    payment_status: "paid",
    currency: "kwd",
    amount_total: 7000,
    metadata: { order_id: "42" },
  };
  assert.equal(
    isMatchingPaidSession({ session, orderId: 42, finalTotal: 7 }),
    true,
  );
  assert.equal(
    isMatchingPaidSession({
      session: { ...session, amount_total: 6999 },
      orderId: 42,
      finalTotal: 7,
    }),
    false,
  );
  assert.equal(
    isMatchingPaidSession({
      session: { ...session, metadata: { order_id: "43" } },
      orderId: 42,
      finalTotal: 7,
    }),
    false,
  );
  assert.equal(
    isMatchingPaidSession({
      session: { ...session, payment_status: "unpaid" },
      orderId: 42,
      finalTotal: 7,
    }),
    false,
  );
});

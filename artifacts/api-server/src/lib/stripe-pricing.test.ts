import assert from "node:assert/strict";
import test from "node:test";
import {
  isMatchingStripeSession,
  isMatchingPaidSession,
  KWD_TO_AED_RATE,
  toStripeAedAmount,
  toStripeAedOrderAmount,
} from "./stripe-pricing";

test("KWD product prices convert to AED minor units at the fixed rate", () => {
  assert.equal(KWD_TO_AED_RATE, 12);
  assert.equal(toStripeAedAmount(12.345), 14814);
  assert.equal(toStripeAedAmount(1.234), 1481);
  assert.equal(toStripeAedAmount(0.001), 1);
});

test("AED order totals round each unit price before applying the discount", () => {
  assert.equal(
    toStripeAedOrderAmount(
      [
        { unitPrice: 1, quantity: 2 },
        { unitPrice: 0.5, quantity: 1 },
      ],
      0.6,
    ),
    2280,
  );
});

test("invalid KWD amounts and AED discounts are rejected", () => {
  assert.throws(() => toStripeAedAmount(-1), RangeError);
  assert.throws(() => toStripeAedAmount(Number.NaN), RangeError);
  assert.throws(
    () => toStripeAedOrderAmount([{ unitPrice: 1, quantity: 1 }], 2),
    RangeError,
  );
});

test("only a complete, paid session with matching order values is accepted", () => {
  const session = {
    status: "complete",
    payment_status: "paid",
    currency: "aed",
    amount_total: 1680,
    metadata: { order_id: "42" },
  };
  assert.equal(
    isMatchingPaidSession({
      session,
      orderId: 42,
      orderItems: [{ unitPrice: 1, quantity: 2 }],
      discountAmount: 0.6,
    }),
    true,
  );
  assert.equal(
    isMatchingPaidSession({
      session: { ...session, amount_total: 1679 },
      orderId: 42,
      orderItems: [{ unitPrice: 1, quantity: 2 }],
      discountAmount: 0.6,
    }),
    false,
  );
  assert.equal(
    isMatchingPaidSession({
      session: { ...session, metadata: { order_id: "43" } },
      orderId: 42,
      orderItems: [{ unitPrice: 1, quantity: 2 }],
      discountAmount: 0.6,
    }),
    false,
  );
  assert.equal(
    isMatchingPaidSession({
      session: { ...session, payment_status: "unpaid" },
      orderId: 42,
      orderItems: [{ unitPrice: 1, quantity: 2 }],
      discountAmount: 0.6,
    }),
    false,
  );
});

test("an open checkout session can be safely resumed for its matching order", () => {
  const session = {
    status: "open",
    payment_status: "unpaid",
    currency: "aed",
    amount_total: 1200,
    metadata: { order_id: "17" },
  };
  assert.equal(
    isMatchingStripeSession({
      session,
      orderId: 17,
      orderItems: [{ unitPrice: 1, quantity: 1 }],
      discountAmount: 0,
    }),
    true,
  );
  assert.equal(
    isMatchingStripeSession({
      session: { ...session, amount_total: 1201 },
      orderId: 17,
      orderItems: [{ unitPrice: 1, quantity: 1 }],
      discountAmount: 0,
    }),
    false,
  );
});

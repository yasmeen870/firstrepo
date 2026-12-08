import assert from "node:assert/strict";
import test from "node:test";
import { CreateOrderBody } from "@workspace/api-zod";
import type { RequestAuth } from "./supabase-auth.js";
import { calculateOrderTotals, getOrderUserId } from "./order-pricing.js";

test("guest checkout keeps a nullable owner and never receives first-order discount", () => {
  const userId = getOrderUserId({ kind: "anonymous" });

  assert.equal(userId, null);
  assert.deepEqual(calculateOrderTotals(42.1254, userId, false), {
    originalTotal: 42.125,
    discountAmount: 0,
    finalTotal: 42.125,
  });
});

test("a registered customer's first order gets exactly 30 percent off", () => {
  const auth = {
    kind: "authenticated",
    user: { id: "auth-user-1" },
  } as RequestAuth;
  const userId = getOrderUserId(auth);

  assert.equal(userId, "auth-user-1");
  assert.deepEqual(calculateOrderTotals(42.125, userId, false), {
    originalTotal: 42.125,
    discountAmount: 12.638,
    finalTotal: 29.487,
  });
});

test("a registered customer with a previous order pays the regular total", () => {
  const userId = getOrderUserId({
    kind: "authenticated",
    user: { id: "auth-user-2" },
  } as RequestAuth);

  assert.deepEqual(calculateOrderTotals(42.125, userId, true), {
    originalTotal: 42.125,
    discountAmount: 0,
    finalTotal: 42.125,
  });
});

test("guest order validation requires name, phone, email, and delivery address", () => {
  const validGuestOrder: Record<string, unknown> = {
    customerName: "Guest Customer",
    phone: "+96512345678",
    email: "guest@example.test",
    city: "Kuwait City",
    address: "123 Garden Street",
    paymentMethod: "cash-on-delivery",
    items: [{ productId: "plant-1", quantity: 1 }],
  };
  const requiredFields = ["customerName", "phone", "email", "address"];

  assert.equal(CreateOrderBody.safeParse(validGuestOrder).success, true);
  for (const field of requiredFields) {
    const incompleteOrder = { ...validGuestOrder };
    delete incompleteOrder[field];
    assert.equal(
      CreateOrderBody.safeParse(incompleteOrder).success,
      false,
      `${field} must be required`,
    );
  }
});

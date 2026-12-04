import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCustomerOrderEmail,
  buildStoreOrderEmail,
  sendOrderEmail,
  type OrderEmailData,
} from "./order-emails.js";

const order: OrderEmailData = {
  id: 248,
  customerName: "عميل <غراس>",
  email: "customer@example.com",
  phone: "+96512345678",
  city: "مدينة الكويت",
  address: "شارع النباتات، منزل 12",
  notes: "اتصل قبل الوصول",
  total: 18.75,
  items: [
    { name: "نبتة داخلية", quantity: 2, unitPrice: 5.25 },
    { name: "تربة عضوية", quantity: 1, unitPrice: 8.25 },
  ],
};

test("customer confirmation includes the order summary and branded Arabic layout", () => {
  const message = buildCustomerOrderEmail(order);
  assert.match(message.subject, /248/);
  assert.match(message.text, /الكمية 2/);
  assert.match(message.text, /18\.750 د\.ك/);
  assert.match(message.text, /مدينة الكويت، شارع النباتات/);
  assert.match(message.html, /#52765B/);
  assert.match(message.html, /عميل &lt;غراس&gt;/);
  assert.match(message.idempotencyKey, /customer-confirmation/);
});

test("store notification includes customer contact details and a separate key", () => {
  const message = buildStoreOrderEmail(order);
  assert.match(message.subject, /طلب جديد/);
  assert.match(message.text, /customer@example\.com/);
  assert.match(message.text, /\+96512345678/);
  assert.match(message.idempotencyKey, /store-notification/);
});

test("Resend request uses the branded sender and idempotency header", async () => {
  let captured: { connector: string; path: string; options?: { headers?: Record<string, string>; body?: unknown } } | undefined;
  const client = {
    proxy: async (connector: string, path: string, options?: { headers?: Record<string, string>; body?: unknown }) => {
      captured = { connector, path, options };
      return new Response(null, { status: 200 });
    },
  };

  await sendOrderEmail(buildCustomerOrderEmail(order), order.email, "orders@gheras.com", client);

  assert.equal(captured?.connector, "resend");
  assert.equal(captured?.path, "/emails");
  assert.equal(captured?.options?.headers?.["Idempotency-Key"], "ghiras-order-248-customer-confirmation");
  assert.match(String((captured?.options?.body as { from?: string }).from), /^غراس </);
});

test("Resend errors are surfaced for the order route to handle without losing the order", async () => {
  const client = {
    proxy: async () => new Response("failed", { status: 503 }),
  };
  await assert.rejects(
    sendOrderEmail(buildStoreOrderEmail(order), "store@example.com", "orders@gheras.com", client),
    /status 503/,
  );
});

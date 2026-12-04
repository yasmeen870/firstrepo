import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import { and, desc, eq } from "drizzle-orm";
import {
  CreateOrderBody,
  CreateOrderResponse,
  GetOrderParams,
  GetOrderResponse,
  ListOrdersResponse,
} from "@workspace/api-zod";
import { db, ordersTable, type StoredOrderItem } from "@workspace/db";
import { products } from "../lib/catalog";
import {
  buildCustomerOrderEmail,
  buildStoreOrderEmail,
  sendOrderEmail,
  type OrderEmailData,
} from "../lib/order-emails";

const router: IRouter = Router();

function toOrderResponse(order: typeof ordersTable.$inferSelect) {
  return {
    ...order,
    total: Number(order.total),
    items: order.items as StoredOrderItem[],
  };
}

router.post("/orders", async (req, res): Promise<void> => {
  const parsed = CreateOrderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "يرجى مراجعة بيانات الطلب." });
    return;
  }

  const requested = new Map<string, number>();
  for (const item of parsed.data.items) {
    requested.set(
      item.productId,
      (requested.get(item.productId) ?? 0) + item.quantity,
    );
  }

  const orderItems: StoredOrderItem[] = [];
  for (const [productId, quantity] of requested) {
    const product = products.find((item) => item.id === productId);
    if (!product) {
      res.status(400).json({ error: "أحد المنتجات لم يعد متاحًا." });
      return;
    }
    if (quantity > product.stock) {
      res.status(400).json({
        error: `الكمية المطلوبة من ${product.name} غير متوفرة حاليًا.`,
      });
      return;
    }
    orderItems.push({
      productId,
      name: product.name,
      image: product.image,
      quantity,
      unitPrice: product.price,
    });
  }

  const total = Number(
    orderItems
      .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
      .toFixed(3),
  );
  const userId = getAuth(req).userId ?? null;

  const [order] = await db
    .insert(ordersTable)
    .values({
      userId,
      customerName: parsed.data.customerName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      city: parsed.data.city,
      address: parsed.data.address,
      notes: parsed.data.notes ?? null,
      paymentMethod: parsed.data.paymentMethod,
      status: "received",
      items: orderItems,
      total,
    })
    .returning();

  req.log.info({ orderId: order.id, itemCount: orderItems.length }, "Order placed");
  const emailOrder: OrderEmailData = {
    ...toOrderResponse(order),
    items: orderItems,
  };
  const senderEmail = process.env.RESEND_FROM_EMAIL?.trim();
  const storeEmail = process.env.GHIRAS_ORDER_NOTIFICATION_EMAIL?.trim();
  const attemptEmail = async (
    recipient: string | undefined,
    message: ReturnType<typeof buildCustomerOrderEmail>,
    emailType: "customer" | "store",
  ) => {
    if (!senderEmail || !recipient) {
      req.log.warn({ orderId: order.id, emailType }, "Order email skipped because its address is not configured");
      return false;
    }
    try {
      await sendOrderEmail(message, recipient, senderEmail);
      return true;
    } catch {
      req.log.warn({ orderId: order.id, emailType }, "Order email delivery failed");
      return false;
    }
  };
  const [confirmationEmailSent, storeNotificationSent] = await Promise.all([
    attemptEmail(parsed.data.email, buildCustomerOrderEmail(emailOrder), "customer"),
    attemptEmail(storeEmail, buildStoreOrderEmail(emailOrder), "store"),
  ]);
  req.log.info(
    { orderId: order.id, confirmationEmailSent, storeNotificationSent },
    "Order email delivery processed",
  );
  res.status(201).json(CreateOrderResponse.parse({
    ...toOrderResponse(order),
    confirmationEmailStatus: confirmationEmailSent ? "sent" : "failed",
  }));
});

router.get("/orders", async (req, res): Promise<void> => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "سجّل الدخول لعرض طلباتك." });
    return;
  }

  const orders = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.userId, userId))
    .orderBy(desc(ordersTable.createdAt));

  res.json(ListOrdersResponse.parse(orders.map(toOrderResponse)));
});

router.get("/orders/:id", async (req, res): Promise<void> => {
  const params = GetOrderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "رقم الطلب غير صالح." });
    return;
  }
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "سجّل الدخول لعرض هذا الطلب." });
    return;
  }

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(
      and(eq(ordersTable.id, params.data.id), eq(ordersTable.userId, userId)),
    )
    .limit(1);
  if (!order) {
    res.status(404).json({ error: "الطلب غير موجود." });
    return;
  }
  res.json(GetOrderResponse.parse(toOrderResponse(order)));
});

export default router;

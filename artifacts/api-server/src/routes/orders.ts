import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreateOrderBody,
  CreateOrderResponse,
  GetOrderParams,
  GetOrderResponse,
  ListOrdersResponse,
} from "@workspace/api-zod";
import {
  db,
  orderItemsTable,
  ordersTable,
  usersTable,
  type StoredOrderItem,
} from "@workspace/db";
import { getCatalog } from "../lib/catalog-store";
import { calculateOrderTotals, getOrderUserId } from "../lib/order-pricing";
import { getRequestAuth } from "../lib/supabase-auth";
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
    originalTotal: Number(order.originalTotal),
    discountAmount: Number(order.discountAmount),
    finalTotal: Number(order.finalTotal),
    items: order.items as StoredOrderItem[],
  };
}

router.post("/orders", async (req, res): Promise<void> => {
  const parsed = CreateOrderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "يرجى مراجعة بيانات الطلب." });
    return;
  }

  const requestAuth = await getRequestAuth(req);
  if (requestAuth.kind === "invalid") {
    res.status(401).json({ error: "انتهت جلسة الدخول. سجّل الدخول مجدداً." });
    return;
  }

  let catalogProducts: Awaited<ReturnType<typeof getCatalog>>["products"];
  try {
    ({ products: catalogProducts } = await getCatalog());
  } catch (error) {
    req.log.error(
      { errorName: error instanceof Error ? error.name : "UnknownError" },
      "Supabase catalog unavailable while placing an order",
    );
    res.status(503).json({ error: "المتجر غير متاح مؤقتًا. حاول مرة أخرى." });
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
    const product = catalogProducts.find((item) => item.id === productId);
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

  const originalTotal = Number(
    orderItems
      .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
      .toFixed(3),
  );
  const userId = getOrderUserId(requestAuth);

  const result = await db.transaction(async (tx) => {
    if (userId) {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(pg_catalog.hashtextextended(${userId}, 0))`,
      );
    }
    const priorOrders = userId
      ? await tx
          .select({ id: ordersTable.id })
          .from(ordersTable)
          .where(eq(ordersTable.userId, userId))
          .limit(1)
      : [];
    const { originalTotal: roundedOriginalTotal, discountAmount, finalTotal } =
      calculateOrderTotals(originalTotal, userId, priorOrders.length > 0);

    if (userId) {
      await tx
        .insert(usersTable)
        .values({
          id: userId,
          email: parsed.data.email,
          fullName: parsed.data.customerName,
        })
        .onConflictDoUpdate({
          target: usersTable.id,
          set: {
            email: parsed.data.email,
            fullName: parsed.data.customerName,
            updatedAt: new Date(),
          },
        });
    }

    const [createdOrder] = await tx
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
        total: finalTotal,
        originalTotal: roundedOriginalTotal,
        discountAmount,
        finalTotal,
      })
      .returning();

    if (!createdOrder) {
      throw new Error("Order insert did not return a row.");
    }
    await tx.insert(orderItemsTable).values(
      orderItems.map((item, itemIndex) => ({
        orderId: createdOrder.id,
        userId,
        itemIndex,
        productId: item.productId,
        productName: item.name,
        image: item.image,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    );
    return { order: createdOrder, discountAmount, finalTotal };
  });

  const { order, discountAmount, finalTotal } = result;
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
  const requestAuth = await getRequestAuth(req);
  if (requestAuth.kind !== "authenticated") {
    res.status(401).json({ error: "سجّل الدخول لعرض طلباتك." });
    return;
  }

  const userId = requestAuth.user.id;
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
  const requestAuth = await getRequestAuth(req);
  if (requestAuth.kind !== "authenticated") {
    res.status(401).json({ error: "سجّل الدخول لعرض هذا الطلب." });
    return;
  }

  const userId = requestAuth.user.id;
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

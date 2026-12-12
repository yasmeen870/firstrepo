import { Router, type IRouter } from "express";
import { and, desc, eq } from "drizzle-orm";
import {
  CreateOrderBody,
  CreateOrderResponse,
  GetOrderParams,
  GetOrderResponse,
  ListOrdersResponse,
  TrackGuestOrderQueryParams,
  TrackGuestOrderResponse,
} from "@workspace/api-zod";
import {
  db,
  ordersTable,
  type StoredOrderItem,
} from "@workspace/db";
import { getOrderUserId } from "../lib/order-pricing";
import {
  createOrderRecord,
  OrderCreationError,
} from "../lib/order-creation";
import { getRequestAuth } from "../lib/supabase-auth";
import {
  hashGuestOrderTrackingToken,
  isGuestOrderTrackingCredentialActive,
} from "../lib/guest-order-tracking";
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

  const userId = getOrderUserId(requestAuth);
  let order: typeof ordersTable.$inferSelect;
  let orderItems: StoredOrderItem[];
  let createdTrackingToken: string | null;
  try {
    ({ order, orderItems, trackingToken: createdTrackingToken } = await createOrderRecord({
      input: parsed.data,
      userId,
      paymentMethod: "cash-on-delivery",
      status: "received",
      paymentStatus: "not-required",
    }));
  } catch (error) {
    if (error instanceof OrderCreationError) {
      if (error.status === 503) {
        req.log.error(
          {
            errorName:
              error.cause instanceof Error ? error.cause.name : "UnknownError",
          },
          "Supabase catalog unavailable while placing an order",
        );
      }
      res.status(error.status).json({ error: error.publicMessage });
      return;
    }
    throw error;
  }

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
    trackingToken: createdTrackingToken,
  }));
});

router.get("/orders/track", async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store");
  const parsed = TrackGuestOrderQueryParams.safeParse({
    token: req.query.token,
  });
  if (!parsed.success) {
    res.status(404).json({ error: "رابط المتابعة غير صالح أو انتهت صلاحيته." });
    return;
  }
  const tokenHash = hashGuestOrderTrackingToken(parsed.data.token);
  if (!tokenHash) {
    res.status(404).json({ error: "رابط المتابعة غير صالح أو انتهت صلاحيته." });
    return;
  }

  const [order] = await db
    .select({
      id: ordersTable.id,
      status: ordersTable.status,
      paymentStatus: ordersTable.paymentStatus,
      paymentMethod: ordersTable.paymentMethod,
      city: ordersTable.city,
      address: ordersTable.address,
      items: ordersTable.items,
      createdAt: ordersTable.createdAt,
      guestTrackingTokenHash: ordersTable.guestTrackingTokenHash,
      guestTrackingExpiresAt: ordersTable.guestTrackingExpiresAt,
    })
    .from(ordersTable)
    .where(eq(ordersTable.guestTrackingTokenHash, tokenHash))
    .limit(1);

  if (
    !order ||
    !isGuestOrderTrackingCredentialActive(
      parsed.data.token,
      order.guestTrackingTokenHash,
      order.guestTrackingExpiresAt,
    )
  ) {
    res.status(404).json({ error: "رابط المتابعة غير صالح أو انتهت صلاحيته." });
    return;
  }

  res.json(
    TrackGuestOrderResponse.parse({
      id: order.id,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      city: order.city,
      address: order.address,
      items: order.items as StoredOrderItem[],
      createdAt: order.createdAt,
    }),
  );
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

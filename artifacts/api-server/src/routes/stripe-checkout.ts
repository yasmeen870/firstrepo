import { Router, type IRouter } from "express";
import {
  CancelStripeCheckoutSessionBody,
  CancelStripeCheckoutSessionResponse,
  CreateStripeCheckoutSessionBody,
  CreateStripeCheckoutSessionResponse,
  GetStripeCheckoutStatusQueryParams,
  GetStripeCheckoutStatusResponse,
} from "@workspace/api-zod";
import { db, ordersTable, type StoredOrderItem } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { getOrderUserId } from "../lib/order-pricing";
import {
  createOrderRecord,
  markStripeOrderSessionCreationFailed,
  OrderCreationError,
  setOrderCheckoutSession,
} from "../lib/order-creation";
import { createAedCheckoutLineItems } from "../lib/stripe-checkout-prices";
import {
  isMatchingStripeSession,
  isMatchingPaidSession,
  STRIPE_CURRENCY,
  toStripeAedAmount,
  toStripeAedOrderAmount,
} from "../lib/stripe-pricing";
import { getRequestAuth } from "../lib/supabase-auth";
import { getUncachableStripeClient } from "../stripeClient";

const router: IRouter = Router();
const CHECKOUT_SESSION_LIFETIME_SECONDS = 30 * 60;

function getStoreOrigin(): string {
  const configuredOrigin = process.env.STORE_ORIGIN?.trim();
  if (configuredOrigin) {
    const parsedOrigin = new URL(configuredOrigin);
    if (parsedOrigin.protocol !== "https:") {
      throw new Error("STORE_ORIGIN must use HTTPS.");
    }
    return parsedOrigin.origin;
  }

  const host =
    process.env.REPLIT_DOMAINS?.split(",")[0]?.trim() ||
    process.env.REPLIT_DEV_DOMAIN?.trim();
  if (!host) {
    throw new Error(
      "STORE_ORIGIN or a Replit domain is required for Stripe Checkout redirects.",
    );
  }
  return `https://${host}`;
}

function getStripeErrorDetails(error: unknown): {
  searchableText: string;
  code: string | null;
  param: string | null;
} {
  if (!error || typeof error !== "object") {
    return { searchableText: String(error).toLowerCase(), code: null, param: null };
  }
  const root = error as Record<string, unknown>;
  const raw =
    root.raw && typeof root.raw === "object"
      ? (root.raw as Record<string, unknown>)
      : {};
  const values = [root.message, raw.message, root.code, raw.code];
  return {
    searchableText: values
      .filter((value): value is string => typeof value === "string")
      .join(" ")
      .toLowerCase(),
    code:
      typeof root.code === "string"
        ? root.code
        : typeof raw.code === "string"
          ? raw.code
          : null,
    param:
      typeof root.param === "string"
        ? root.param
        : typeof raw.param === "string"
          ? raw.param
          : null,
  };
}

function getStripeCheckoutErrorMessage(error: unknown): string {
  const { searchableText, code } = getStripeErrorDetails(error);
  if (
    code === "currency_not_supported" ||
    searchableText.includes("invalid currency") ||
    (searchableText.includes("currency") && searchableText.includes("aed"))
  ) {
    return "حساب Stripe لا يدعم الدرهم الإماراتي (AED) لهذا الاختبار. لم يتم تحصيل أي مبلغ؛ اختر الدفع عند الاستلام أو اربط حساب اختبار يدعم AED.";
  }
  return "تعذر بدء الدفع بالبطاقة الآن. لم يتم تحصيل أي مبلغ؛ اختر الدفع عند الاستلام أو حاول مجدداً لاحقاً.";
}

type CheckoutRequest = {
  customerName: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  notes?: string;
  items: Array<{ productId: string; quantity: number }>;
};

type PendingStripeOrder = {
  id: number;
  customerName: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  notes: string | null;
  items: StoredOrderItem[];
  discountAmount: number;
  stripeCheckoutSessionId: string | null;
};

function matchesCheckoutRequest(
  order: PendingStripeOrder,
  input: CheckoutRequest,
): boolean {
  const savedItems = order.items
    .map(({ productId, quantity }) => ({ productId, quantity }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
  const requestedItems = input.items
    .map(({ productId, quantity }) => ({ productId, quantity }))
    .sort((a, b) => a.productId.localeCompare(b.productId));

  return (
    order.customerName === input.customerName &&
    order.email.toLowerCase() === input.email.toLowerCase() &&
    order.phone === input.phone &&
    order.city === input.city &&
    order.address === input.address &&
    order.notes === (input.notes ?? null) &&
    JSON.stringify(savedItems) === JSON.stringify(requestedItems)
  );
}

router.post("/orders/checkout-session", async (req, res): Promise<void> => {
  const parsed = CreateStripeCheckoutSessionBody.safeParse(req.body);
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
  if (userId) {
    const [pendingOrder] = await db
      .select({
        id: ordersTable.id,
        customerName: ordersTable.customerName,
        email: ordersTable.email,
        phone: ordersTable.phone,
        city: ordersTable.city,
        address: ordersTable.address,
        notes: ordersTable.notes,
        items: ordersTable.items,
        discountAmount: ordersTable.discountAmount,
        stripeCheckoutSessionId: ordersTable.stripeCheckoutSessionId,
      })
      .from(ordersTable)
      .where(
        and(
          eq(ordersTable.userId, userId),
          eq(ordersTable.paymentStatus, "pending"),
          eq(ordersTable.paymentMethod, "stripe"),
        ),
      )
      .orderBy(desc(ordersTable.createdAt))
      .limit(1);

    if (pendingOrder) {
      if (!matchesCheckoutRequest(pendingOrder, parsed.data)) {
        res.status(409).json({
          error: `لديك طلب دفع معلّق رقم ${pendingOrder.id} ببيانات مختلفة. استخدم السلة والبيانات نفسها لاستئناف الدفع.`,
        });
        return;
      }
      if (!pendingOrder.stripeCheckoutSessionId) {
        res.status(409).json({
          error: `تعذر استعادة جلسة الدفع للطلب ${pendingOrder.id}. لم يتم إنشاء طلب جديد؛ أعد المحاولة لاحقاً.`,
        });
        return;
      }

      try {
        const stripe = await getUncachableStripeClient();
        const session = await stripe.checkout.sessions.retrieve(
          pendingOrder.stripeCheckoutSessionId,
        );
        const orderItems = pendingOrder.items as StoredOrderItem[];
        const sessionMatchesOrder = isMatchingStripeSession({
          session,
          orderId: pendingOrder.id,
          orderItems,
          discountAmount: Number(pendingOrder.discountAmount),
        });

        if (!sessionMatchesOrder) {
          req.log.error(
            { orderId: pendingOrder.id },
            "Pending Stripe session does not match its saved order",
          );
          res.status(409).json({
            error: "تعذر التحقق من عملية الدفع المعلّقة. لم يتم إنشاء طلب جديد.",
          });
          return;
        }

        if (session.status === "open" && session.url) {
          req.log.info(
            { orderId: pendingOrder.id },
            "Reusing existing Stripe checkout session",
          );
          res.status(200).json(
            CreateStripeCheckoutSessionResponse.parse({
              checkoutUrl: session.url,
              sessionId: session.id,
              orderId: pendingOrder.id,
              trackingToken: null,
            }),
          );
          return;
        }

        if (isMatchingPaidSession({
          session,
          orderId: pendingOrder.id,
          orderItems,
          discountAmount: Number(pendingOrder.discountAmount),
        })) {
          const successUrl = `${getStoreOrigin()}/success?session_id=${encodeURIComponent(session.id)}`;
          await db
            .update(ordersTable)
            .set({ paymentStatus: "paid", status: "received" })
            .where(
              and(
                eq(ordersTable.id, pendingOrder.id),
                eq(ordersTable.paymentStatus, "pending"),
              ),
            );
          res.status(200).json(
            CreateStripeCheckoutSessionResponse.parse({
              checkoutUrl: successUrl,
              sessionId: session.id,
              orderId: pendingOrder.id,
              trackingToken: null,
            }),
          );
          return;
        }

        if (session.status === "expired" && session.payment_status === "unpaid") {
          await db
            .update(ordersTable)
            .set({ paymentStatus: "failed", status: "cancelled" })
            .where(
              and(
                eq(ordersTable.id, pendingOrder.id),
                eq(ordersTable.paymentStatus, "pending"),
              ),
            );
        } else {
          res.status(409).json({
            error: `جلسة الدفع للطلب ${pendingOrder.id} غير متاحة للاستئناف حالياً. حدّث الصفحة ثم حاول مجدداً.`,
          });
          return;
        }
      } catch (error) {
        req.log.error(
          {
            orderId: pendingOrder.id,
            errorName: error instanceof Error ? error.name : "UnknownError",
          },
          "Could not restore pending Stripe checkout session",
        );
        res.status(502).json({
          error: "تعذر فتح جلسة الدفع الحالية. لم يتم إنشاء طلب جديد؛ أعد المحاولة لاحقاً.",
        });
        return;
      }
    }
  }

  let created: Awaited<ReturnType<typeof createOrderRecord>>;
  try {
    created = await createOrderRecord({
      input: parsed.data,
      userId,
      paymentMethod: "stripe",
      status: "awaiting_payment",
      paymentStatus: "pending",
    });
  } catch (error) {
    if (error instanceof OrderCreationError) {
      if (error.status === 503) {
        req.log.error(
          {
            errorName:
              error.cause instanceof Error ? error.cause.name : "UnknownError",
          },
          "Catalog unavailable while creating Stripe checkout",
        );
      }
      res.status(error.status).json({ error: error.publicMessage });
      return;
    }
    throw error;
  }

  const { order, orderItems } = created;
  const trackingToken = created.trackingToken;
  let stripe: Awaited<ReturnType<typeof getUncachableStripeClient>> | undefined;
  let sessionId: string | undefined;

  try {
    stripe = await getUncachableStripeClient();
    const lineItems = await createAedCheckoutLineItems(stripe, orderItems);

    const discounts =
      order.discountAmount > 0
        ? [
            {
              coupon: (
                await stripe.coupons.create(
                  {
                    id: `ghiras-first-order-aed-${order.id}`,
                    amount_off: toStripeAedAmount(order.discountAmount),
                    currency: STRIPE_CURRENCY,
                    duration: "once",
                    name: "خصم الطلب الأول من غراس",
                  },
                  { idempotencyKey: `ghiras-first-order-aed-${order.id}` },
                )
              ).id,
            },
          ]
        : undefined;

    const origin = getStoreOrigin();
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        allowed_payment_method_types: ["card"],
        line_items: lineItems,
        customer_email: parsed.data.email,
        client_reference_id: String(order.id),
        metadata: {
          order_id: String(order.id),
          user_id: order.userId ?? "",
        },
        success_url:
          `${origin}/success?session_id={CHECKOUT_SESSION_ID}` +
          (trackingToken
            ? `&tracking_token=${encodeURIComponent(trackingToken)}`
            : ""),
        cancel_url: `${origin}/?stripe_checkout=cancelled&order_id=${order.id}&cancel_token=${encodeURIComponent(order.stripeCancelToken ?? "")}`,
        expires_at:
          Math.floor(Date.now() / 1000) + CHECKOUT_SESSION_LIFETIME_SECONDS,
        discounts,
        allow_promotion_codes: false,
        automatic_tax: { enabled: false },
        locale: "auto",
        custom_text: {
          submit: {
            message:
              "تنبيه: الدفع التجريبي في هذه الصفحة بالدرهم الإماراتي (AED). أسعار المتجر معروضة بالدينار الكويتي.",
          },
        },
      },
      { idempotencyKey: `ghiras-checkout-order-${order.id}` },
    );

    if (!session.url || !session.id) {
      throw new Error("Stripe did not return a usable Checkout URL.");
    }
    sessionId = session.id;

    const expectedAmount = toStripeAedOrderAmount(
      orderItems,
      order.discountAmount,
    );
    if (
      session.currency !== STRIPE_CURRENCY ||
      session.amount_total !== expectedAmount
    ) {
      await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
      throw new Error("Stripe Checkout total did not match the saved order.");
    }

    await setOrderCheckoutSession(order.id, session.id);
    req.log.info(
      { orderId: order.id, itemCount: orderItems.length },
      "Stripe checkout session created",
    );
    res.status(201).json(
      CreateStripeCheckoutSessionResponse.parse({
        checkoutUrl: session.url,
        sessionId: session.id,
        orderId: order.id,
        trackingToken,
      }),
    );
  } catch (error) {
    if (sessionId && stripe) {
      await stripe.checkout.sessions.expire(sessionId).catch(() => undefined);
    }
    await markStripeOrderSessionCreationFailed(order.id).catch(() => undefined);
    const stripeError = getStripeErrorDetails(error);
    req.log.error(
      {
        orderId: order.id,
        errorType:
          error && typeof error === "object" && "type" in error
            ? String(error.type)
            : error instanceof Error
              ? error.name
              : "UnknownError",
        errorCode: stripeError.code,
        errorParam: stripeError.param,
      },
      "Stripe checkout session creation failed",
    );
    res.status(502).json({
      error: getStripeCheckoutErrorMessage(error),
    });
  }
});

router.post("/orders/checkout-cancel", async (req, res): Promise<void> => {
  const parsed = CancelStripeCheckoutSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "بيانات إلغاء الدفع غير صالحة." });
    return;
  }

  const [order] = await db
    .select({
      id: ordersTable.id,
      stripeCheckoutSessionId: ordersTable.stripeCheckoutSessionId,
      stripeCancelToken: ordersTable.stripeCancelToken,
      paymentStatus: ordersTable.paymentStatus,
      originalTotal: ordersTable.originalTotal,
      discountAmount: ordersTable.discountAmount,
      finalTotal: ordersTable.finalTotal,
      items: ordersTable.items,
    })
    .from(ordersTable)
    .where(
      and(
        eq(ordersTable.id, parsed.data.orderId),
        eq(ordersTable.stripeCancelToken, parsed.data.cancelToken),
      ),
    )
    .limit(1);
  if (!order) {
    res.status(404).json({ error: "تعذر العثور على جلسة الدفع." });
    return;
  }

  if (order.paymentStatus === "failed") {
    res.json(
      CancelStripeCheckoutSessionResponse.parse({
        paymentStatus: "failed",
        order: {
          id: order.id,
          originalTotal: Number(order.originalTotal),
          discountAmount: Number(order.discountAmount),
          finalTotal: Number(order.finalTotal),
        },
      }),
    );
    return;
  }
  if (order.paymentStatus === "paid" && order.stripeCheckoutSessionId) {
    res.json(
      CancelStripeCheckoutSessionResponse.parse({
        paymentStatus: "paid",
        order: {
          id: order.id,
          originalTotal: Number(order.originalTotal),
          discountAmount: Number(order.discountAmount),
          finalTotal: Number(order.finalTotal),
        },
      }),
    );
    return;
  }
  if (!order.stripeCheckoutSessionId) {
    res.status(409).json({ error: "جلسة الدفع لم تكتمل بعد." });
    return;
  }

  try {
    const stripe = await getUncachableStripeClient();
    let session = await stripe.checkout.sessions.retrieve(
      order.stripeCheckoutSessionId,
    );
    if (session.status === "open") {
      session = await stripe.checkout.sessions.expire(session.id);
    }

    if (
      session.status === "complete" &&
      session.payment_status === "paid" &&
      isMatchingPaidSession({
        session,
        orderId: order.id,
        orderItems: order.items as StoredOrderItem[],
        discountAmount: Number(order.discountAmount),
      })
    ) {
      await db
        .update(ordersTable)
        .set({ paymentStatus: "paid", status: "received" })
        .where(
          and(
            eq(ordersTable.id, order.id),
            eq(ordersTable.paymentStatus, "pending"),
          ),
        );
      res.json(
        CancelStripeCheckoutSessionResponse.parse({
          paymentStatus: "paid",
          order: {
            id: order.id,
            originalTotal: Number(order.originalTotal),
            discountAmount: Number(order.discountAmount),
            finalTotal: Number(order.finalTotal),
          },
        }),
      );
      return;
    }

    if (session.status === "expired" && session.payment_status === "unpaid") {
      await db
        .update(ordersTable)
        .set({ paymentStatus: "failed", status: "cancelled" })
        .where(
          and(
            eq(ordersTable.id, order.id),
            eq(ordersTable.paymentStatus, "pending"),
          ),
        );
      res.json(
        CancelStripeCheckoutSessionResponse.parse({
          paymentStatus: "failed",
          order: {
            id: order.id,
            originalTotal: Number(order.originalTotal),
            discountAmount: Number(order.discountAmount),
            finalTotal: Number(order.finalTotal),
          },
        }),
      );
      return;
    }

    res.json(
      CancelStripeCheckoutSessionResponse.parse({
        paymentStatus: "pending",
        order: {
          id: order.id,
          originalTotal: Number(order.originalTotal),
          discountAmount: Number(order.discountAmount),
          finalTotal: Number(order.finalTotal),
        },
      }),
    );
  } catch (error) {
    req.log.error(
      {
        orderId: order.id,
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
      "Stripe Checkout cancellation failed",
    );
    res.status(502).json({ error: "تعذر تحديث حالة الدفع الآن." });
  }
});

router.get("/orders/checkout-status", async (req, res): Promise<void> => {
  const parsed = GetStripeCheckoutStatusQueryParams.safeParse({
    sessionId: req.query.sessionId,
  });
  if (!parsed.success) {
    res.status(400).json({ error: "معرّف عملية الدفع غير صالح." });
    return;
  }

  const [order] = await db
    .select({
      id: ordersTable.id,
      paymentStatus: ordersTable.paymentStatus,
      originalTotal: ordersTable.originalTotal,
      discountAmount: ordersTable.discountAmount,
      finalTotal: ordersTable.finalTotal,
      items: ordersTable.items,
    })
    .from(ordersTable)
    .where(eq(ordersTable.stripeCheckoutSessionId, parsed.data.sessionId))
    .limit(1);
  if (!order) {
    res.status(404).json({ error: "لم يتم العثور على الطلب المرتبط بالدفع." });
    return;
  }

  let paymentStatus: "pending" | "paid" | "failed";
  if (
    order.paymentStatus === "pending" ||
    order.paymentStatus === "paid" ||
    order.paymentStatus === "failed"
  ) {
    paymentStatus = order.paymentStatus;
  } else {
    res.status(404).json({ error: "حالة الدفع غير متاحة لهذا الطلب." });
    return;
  }

  if (paymentStatus === "paid") {
    try {
      const stripe = await getUncachableStripeClient();
      const session = await stripe.checkout.sessions.retrieve(
        parsed.data.sessionId,
      );
      if (
        !isMatchingPaidSession({
          session,
          orderId: order.id,
          orderItems: order.items as StoredOrderItem[],
          discountAmount: Number(order.discountAmount),
        })
      ) {
        res.status(409).json({ error: "تعذر التحقق من مطابقة عملية الدفع." });
        return;
      }
    } catch (error) {
      req.log.error(
        {
          orderId: order.id,
          errorName: error instanceof Error ? error.name : "UnknownError",
        },
        "Stripe payment status verification failed",
      );
      res.status(502).json({ error: "تعذر التحقق من حالة الدفع الآن." });
      return;
    }
  }

  res.json(
    GetStripeCheckoutStatusResponse.parse({
      paymentStatus,
      order: {
        id: order.id,
        originalTotal: Number(order.originalTotal),
        discountAmount: Number(order.discountAmount),
        finalTotal: Number(order.finalTotal),
      },
    }),
  );
});

export default router;

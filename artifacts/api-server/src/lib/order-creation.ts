import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { createGuestOrderTrackingCredential } from "./guest-order-tracking";
import {
  db,
  orderItemsTable,
  ordersTable,
  productsTable,
  usersTable,
  type StoredOrderItem,
} from "@workspace/db";
import { getCatalog } from "./catalog-store";
import { calculateOrderTotals } from "./order-pricing";

export type OrderInput = {
  customerName: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  notes?: string;
  items: Array<{ productId: string; quantity: number }>;
};

type OrderPaymentMethod = "cash-on-delivery" | "stripe";
type OrderStatus = "received" | "awaiting_payment";
type PaymentStatus = "not-required" | "pending";

export class OrderCreationError extends Error {
  constructor(
    readonly status: number,
    readonly publicMessage: string,
    options?: ErrorOptions,
  ) {
    super(publicMessage, options);
    this.name = "OrderCreationError";
  }
}

export async function createOrderRecord(options: {
  input: OrderInput;
  userId: string | null;
  paymentMethod: OrderPaymentMethod;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
}): Promise<{
  order: typeof ordersTable.$inferSelect;
  orderItems: StoredOrderItem[];
  trackingToken: string | null;
}> {
  let catalogProducts: Awaited<ReturnType<typeof getCatalog>>["products"];
  try {
    ({ products: catalogProducts } = await getCatalog());
  } catch (error) {
    throw new OrderCreationError(
      503,
      "المتجر غير متاح مؤقتًا. حاول مرة أخرى.",
      { cause: error },
    );
  }

  const requested = new Map<string, number>();
  for (const item of options.input.items) {
    requested.set(
      item.productId,
      (requested.get(item.productId) ?? 0) + item.quantity,
    );
  }

  const orderItems: StoredOrderItem[] = [];
  for (const [productId, quantity] of requested) {
    const product = catalogProducts.find((item) => item.id === productId);
    if (!product) {
      throw new OrderCreationError(400, "أحد المنتجات لم يعد متاحًا.");
    }
    if (quantity > product.stock) {
      throw new OrderCreationError(
        400,
        `الكمية المطلوبة من ${product.name} غير متوفرة حاليًا.`,
      );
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
  const trackingCredential = options.userId
    ? null
    : createGuestOrderTrackingCredential();

  const order = await db.transaction(async (tx) => {
    if (options.userId) {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(pg_catalog.hashtextextended(${options.userId}, 0))`,
      );
    }

    const pendingOrders = options.userId
      ? await tx
          .select({ id: ordersTable.id })
          .from(ordersTable)
          .where(
            and(
              eq(ordersTable.userId, options.userId),
              eq(ordersTable.paymentStatus, "pending"),
            ),
          )
          .limit(1)
      : [];
    if (pendingOrders.length > 0) {
      throw new OrderCreationError(
        409,
        "لديك عملية دفع إلكتروني معلقة. أكمِلها أو انتظر تحديث حالتها قبل إنشاء طلب جديد.",
      );
    }

    const priorOrders = options.userId
      ? await tx
          .select({ id: ordersTable.id })
          .from(ordersTable)
          .where(
            and(
              eq(ordersTable.userId, options.userId),
              ne(ordersTable.paymentStatus, "failed"),
            ),
          )
          .limit(1)
      : [];
    const { originalTotal: roundedOriginalTotal, discountAmount, finalTotal } =
      calculateOrderTotals(
        originalTotal,
        options.userId,
        priorOrders.length > 0,
      );

    if (options.userId) {
      await tx
        .insert(usersTable)
        .values({
          id: options.userId,
          email: options.input.email,
          fullName: options.input.customerName,
        })
        .onConflictDoUpdate({
          target: usersTable.id,
          set: {
            email: options.input.email,
            fullName: options.input.customerName,
            updatedAt: new Date(),
          },
        });
    }

    const [createdOrder] = await tx
      .insert(ordersTable)
      .values({
        userId: options.userId,
        customerName: options.input.customerName,
        email: options.input.email,
        phone: options.input.phone,
        city: options.input.city,
        address: options.input.address,
        notes: options.input.notes ?? null,
        paymentMethod: options.paymentMethod,
        status: options.status,
        paymentStatus: options.paymentStatus,
        stripeCancelToken:
          options.paymentMethod === "stripe" ? randomUUID() : null,
        guestTrackingTokenHash: trackingCredential?.tokenHash ?? null,
        guestTrackingExpiresAt: trackingCredential?.expiresAt ?? null,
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
        userId: options.userId,
        itemIndex,
        productId: item.productId,
        productName: item.name,
        image: item.image,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    );

    return createdOrder;
  });

  return {
    order,
    orderItems,
    trackingToken: trackingCredential?.token ?? null,
  };
}

export async function getStripeProductLinks(
  productIds: string[],
): Promise<
  Map<string, { stripeProductId: string | null; stripePriceId: string | null }>
> {
  if (productIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: productsTable.id,
      stripeProductId: productsTable.stripeProductId,
      stripePriceId: productsTable.stripePriceId,
    })
    .from(productsTable)
    .where(inArray(productsTable.id, productIds));

  return new Map(
    rows.map((row) => [
      row.id,
      {
        stripeProductId: row.stripeProductId,
        stripePriceId: row.stripePriceId,
      },
    ]),
  );
}

export async function saveStripeProductLink(
  productId: string,
  stripeProductId: string,
  stripePriceId: string,
): Promise<void> {
  await db
    .update(productsTable)
    .set({ stripeProductId, stripePriceId })
    .where(eq(productsTable.id, productId));
}

export async function setOrderCheckoutSession(
  orderId: number,
  sessionId: string,
): Promise<void> {
  const [updated] = await db
    .update(ordersTable)
    .set({ stripeCheckoutSessionId: sessionId })
    .where(
      and(
        eq(ordersTable.id, orderId),
        eq(ordersTable.paymentStatus, "pending"),
      ),
    )
    .returning({ id: ordersTable.id });
  if (!updated) {
    throw new Error("The pending order could not be linked to its Stripe session.");
  }
}

export async function markStripeOrderSessionCreationFailed(
  orderId: number,
): Promise<void> {
  await db
    .update(ordersTable)
    .set({ paymentStatus: "failed", status: "cancelled" })
    .where(
      and(
        eq(ordersTable.id, orderId),
        eq(ordersTable.paymentStatus, "pending"),
      ),
    );
}

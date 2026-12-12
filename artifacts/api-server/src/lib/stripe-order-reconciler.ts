import { eq } from "drizzle-orm";
import { db, ordersTable, pool, type StoredOrderItem } from "@workspace/db";
import { isMatchingPaidSession } from "./stripe-pricing";
import { logger } from "./logger";

type SyncedCheckoutSession = {
  order_id: number;
  discount_amount: number | string;
  items: StoredOrderItem[];
  raw_data: unknown;
};

let reconciliationInFlight = false;

export async function reconcilePendingStripeOrders(): Promise<void> {
  if (reconciliationInFlight) return;
  reconciliationInFlight = true;
  try {
    const { rows } = await pool.query<SyncedCheckoutSession>(
      `SELECT o.id AS order_id,
              o.discount_amount,
              o.items,
              s._raw_data AS raw_data
       FROM public.orders AS o
       JOIN stripe.checkout_sessions AS s
         ON s.id = o.stripe_checkout_session_id
       WHERE o.payment_status = 'pending'
       ORDER BY o.id
       LIMIT 100`,
    );

    for (const row of rows) {
      const session =
        typeof row.raw_data === "string"
          ? (JSON.parse(row.raw_data) as Record<string, unknown>)
          : (row.raw_data as Record<string, unknown> | null);
      if (!session) continue;

      if (
        isMatchingPaidSession({
          session,
          orderId: row.order_id,
          orderItems: row.items,
          discountAmount: Number(row.discount_amount),
        })
      ) {
        await db
          .update(ordersTable)
          .set({ paymentStatus: "paid", status: "received" })
          .where(eq(ordersTable.id, row.order_id));
        continue;
      }

      if (session.status === "expired" && session.payment_status === "unpaid") {
        await db
          .update(ordersTable)
          .set({ paymentStatus: "failed", status: "cancelled" })
          .where(eq(ordersTable.id, row.order_id));
        continue;
      }

      if (
        session.status === "complete" ||
        session.payment_status === "paid"
      ) {
        logger.error(
          { orderId: row.order_id },
          "Stripe session did not match the order's expected payment",
        );
      }
    }
  } finally {
    reconciliationInFlight = false;
  }
}

export function startStripeOrderReconciliation(): void {
  const run = () => {
    void reconcilePendingStripeOrders().catch((error: unknown) => {
      logger.error(
        { errorName: error instanceof Error ? error.name : "UnknownError" },
        "Stripe order reconciliation failed",
      );
    });
  };
  run();
  setInterval(run, 3000).unref();
}

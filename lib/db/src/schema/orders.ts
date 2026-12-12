import {
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export type StoredOrderItem = {
  productId: string;
  name: string;
  image: string;
  quantity: number;
  unitPrice: number;
};

export const ordersTable = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    // The cross-schema auth.users foreign key is managed by the Supabase SQL migration.
    userId: uuid("user_id"),
    customerName: varchar("customer_name", { length: 120 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    phone: varchar("phone", { length: 32 }).notNull(),
    city: varchar("city", { length: 100 }).notNull(),
    address: varchar("address", { length: 500 }).notNull(),
    notes: text("notes"),
    paymentMethod: varchar("payment_method", { length: 40 })
      .notNull()
      .default("cash-on-delivery"),
    status: varchar("status", { length: 40 }).notNull().default("received"),
    paymentStatus: varchar("payment_status", { length: 32 })
      .notNull()
      .default("not-required"),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    stripeCancelToken: uuid("stripe_cancel_token"),
    guestTrackingTokenHash: varchar("guest_tracking_token_hash", {
      length: 64,
    }),
    guestTrackingExpiresAt: timestamp("guest_tracking_expires_at", {
      withTimezone: true,
    }),
    items: jsonb("items").$type<StoredOrderItem[]>().notNull(),
    total: numeric("total", { precision: 10, scale: 3, mode: "number" }).notNull(),
    originalTotal: numeric("original_total", { precision: 10, scale: 3, mode: "number" }).notNull(),
    discountAmount: numeric("discount_amount", { precision: 10, scale: 3, mode: "number" }).notNull().default(0),
    finalTotal: numeric("final_total", { precision: 10, scale: 3, mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("orders_user_id_idx").on(table.userId),
    uniqueIndex("orders_stripe_checkout_session_id_idx")
      .on(table.stripeCheckoutSessionId)
      .where(sql`${table.stripeCheckoutSessionId} IS NOT NULL`),
    uniqueIndex("orders_stripe_cancel_token_idx")
      .on(table.stripeCancelToken)
      .where(sql`${table.stripeCancelToken} IS NOT NULL`),
    uniqueIndex("orders_guest_tracking_token_hash_idx")
      .on(table.guestTrackingTokenHash)
      .where(sql`${table.guestTrackingTokenHash} IS NOT NULL`),
    uniqueIndex("orders_first_order_discount_per_user_idx")
      .on(table.userId)
      .where(sql`${table.userId} IS NOT NULL AND ${table.discountAmount} > 0 AND ${table.paymentStatus} <> 'failed'`),
    check(
      "orders_discount_values_check",
      sql`${table.originalTotal} >= 0 AND ${table.discountAmount} >= 0 AND ${table.discountAmount} <= ${table.originalTotal} AND ${table.finalTotal} = ${table.originalTotal} - ${table.discountAmount}`,
    ),
    check(
      "orders_total_matches_final_check",
      sql`${table.total} = ${table.finalTotal}`,
    ),
  ],
);

export const insertOrderSchema = createInsertSchema(ordersTable).omit({
  id: true,
  createdAt: true,
});
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type Order = typeof ordersTable.$inferSelect;

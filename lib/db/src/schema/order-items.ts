import {
  index,
  integer,
  numeric,
  pgTable,
  bigserial,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { ordersTable } from "./orders";

export const orderItemsTable = pgTable(
  "order_items",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => ordersTable.id, { onDelete: "cascade" }),
    // The cross-schema auth.users foreign key is managed by the Supabase SQL migration.
    userId: uuid("user_id"),
    itemIndex: integer("item_index").notNull(),
    productId: text("product_id"),
    productName: text("product_name").notNull(),
    image: text("image"),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 10, scale: 3, mode: "number" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("order_items_user_id_idx").on(table.userId),
    index("order_items_order_id_idx").on(table.orderId),
    unique("order_items_order_item_index_unique").on(table.orderId, table.itemIndex),
  ],
);

export const insertOrderItemSchema = createInsertSchema(orderItemsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertOrderItem = z.infer<typeof insertOrderItemSchema>;
export type OrderItem = typeof orderItemsTable.$inferSelect;

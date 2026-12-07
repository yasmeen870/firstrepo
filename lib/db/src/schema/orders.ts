import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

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
    userId: varchar("user_id", { length: 255 }).references(() => usersTable.id, {
      onDelete: "set null",
    }),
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
    items: jsonb("items").$type<StoredOrderItem[]>().notNull(),
    total: numeric("total", { precision: 10, scale: 3, mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("orders_user_id_idx").on(table.userId)],
);

export const insertOrderSchema = createInsertSchema(ordersTable).omit({
  id: true,
  createdAt: true,
});
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type Order = typeof ordersTable.$inferSelect;

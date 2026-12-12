import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { categoriesTable } from "./categories";

export const productsTable = pgTable(
  "products",
  {
    id: varchar("id", { length: 120 }).primaryKey(),
    name: varchar("name", { length: 200 }).notNull(),
    categoryId: varchar("category_id", { length: 64 })
      .notNull()
      .references(() => categoriesTable.id, { onDelete: "restrict" }),
    price: numeric("price", { precision: 10, scale: 3, mode: "number" }).notNull(),
    oldPrice: numeric("old_price", {
      precision: 10,
      scale: 3,
      mode: "number",
    }),
    image: text("image").notNull(),
    images: text("images").array().notNull().default([]),
    description: text("description").notNull(),
    tag: varchar("tag", { length: 120 }),
    rating: numeric("rating", { precision: 3, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    reviews: integer("reviews").notNull().default(0),
    level: varchar("level", { length: 40 }).notNull(),
    stock: integer("stock").notNull().default(0),
    featured: boolean("featured").notNull().default(false),
    stripeProductId: text("stripe_product_id"),
    stripePriceId: text("stripe_price_id"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("products_category_id_idx").on(table.categoryId),
    index("products_featured_idx").on(table.featured),
  ],
);

export type ProductRecord = typeof productsTable.$inferSelect;

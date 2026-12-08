import { pgTable, timestamp, varchar } from "drizzle-orm/pg-core";

// Supabase Auth UUIDs are stored as text to preserve the existing user/order schema.
export const usersTable = pgTable("users", {
  id: varchar("id", { length: 255 }).primaryKey(),
  email: varchar("email", { length: 254 }),
  fullName: varchar("full_name", { length: 120 }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type UserProfile = typeof usersTable.$inferSelect;

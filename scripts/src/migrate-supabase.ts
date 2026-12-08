import { readFile } from "node:fs/promises";
import { Pool } from "pg";

type SeedCategory = {
  id: string;
  name: string;
  image: string;
};

type SeedProduct = {
  id: string;
  name: string;
  category: string;
  price: number;
  oldPrice: number | null;
  image: string;
  images: string[];
  description: string;
  tag: string | null;
  rating: number;
  reviews: number;
  level: string;
  stock: number;
  featured: boolean;
};

type LegacyOrder = {
  id: number;
  user_id: string | null;
  customer_name: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  notes: string | null;
  payment_method: string;
  status: string;
  items: unknown;
  total: string | number;
  created_at: Date;
};

type CatalogSeed = {
  categories: SeedCategory[];
  products: SeedProduct[];
};

const catalogUrl = new URL("../../supabase/seed/catalog.json", import.meta.url);
const rlsUrl = new URL(
  "../../supabase/migrations/20261207_rls_policies.sql",
  import.meta.url,
);
const realtimeUrl = new URL(
  "../../supabase/migrations/20261208_realtime_catalog.sql",
  import.meta.url,
);
const authRlsUrl = new URL(
  "../../supabase/migrations/20261208_auth_favorites_orders.sql",
  import.meta.url,
);
const accountDataUrl = new URL(
  "../../supabase/migrations/20261208_account_profiles_order_items.sql",
  import.meta.url,
);
const accountFunctionAccessUrl = new URL(
  "../../supabase/migrations/20261208_account_profile_function_access.sql",
  import.meta.url,
);
const firstOrderDiscountUrl = new URL(
  "../../supabase/migrations/20261208_first_order_discount.sql",
  import.meta.url,
);

function requireConnectionString(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} must be configured.`);
  }
  return value;
}

async function main(): Promise<void> {
  const supabasePool = new Pool({
    connectionString: requireConnectionString("SUPABASE_POSTGRES_URL"),
    max: 2,
  });
  const legacyPool = new Pool({
    connectionString: requireConnectionString("DATABASE_URL"),
    max: 1,
  });

  try {
    const catalog = JSON.parse(
      await readFile(catalogUrl, "utf8"),
    ) as CatalogSeed;
    const rlsSql = await readFile(rlsUrl, "utf8");
    const realtimeSql = await readFile(realtimeUrl, "utf8");
    const authRlsSql = await readFile(authRlsUrl, "utf8");
    const accountDataSql = await readFile(accountDataUrl, "utf8");
    const accountFunctionAccessSql = await readFile(accountFunctionAccessUrl, "utf8");
    const firstOrderDiscountSql = await readFile(firstOrderDiscountUrl, "utf8");
    const { rows: legacyOrders } = await legacyPool.query<LegacyOrder>(
      `SELECT id, user_id, customer_name, email, phone, city, address, notes,
              payment_method, status, items, total, created_at
       FROM ghiras_orders
       ORDER BY id`,
    );

    await supabasePool.query("BEGIN");
    let seededCategories = 0;
    let seededProducts = 0;
    let copiedOrders = 0;

    try {
      for (const [sortOrder, category] of catalog.categories.entries()) {
        const result = await supabasePool.query(
          `INSERT INTO public.categories (id, name, image, sort_order)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (id) DO NOTHING`,
          [category.id, category.name, category.image, sortOrder],
        );
        seededCategories += result.rowCount ?? 0;
      }

      for (const [sortOrder, product] of catalog.products.entries()) {
        const result = await supabasePool.query(
          `INSERT INTO public.products (
             id, name, category_id, price, old_price, image, images, description,
             tag, rating, reviews, level, stock, featured, sort_order
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7::text[], $8, $9, $10, $11, $12, $13, $14, $15)
           ON CONFLICT (id) DO NOTHING`,
          [
            product.id,
            product.name,
            product.category,
            product.price,
            product.oldPrice,
            product.image,
            product.images,
            product.description,
            product.tag,
            product.rating,
            product.reviews,
            product.level,
            product.stock,
            product.featured,
            sortOrder,
          ],
        );
        seededProducts += result.rowCount ?? 0;
      }

      await supabasePool.query(rlsSql);
      await supabasePool.query(realtimeSql);
      await supabasePool.query(authRlsSql);
      await supabasePool.query(accountDataSql);
      await supabasePool.query(accountFunctionAccessSql);
      await supabasePool.query(firstOrderDiscountSql);

      for (const userId of new Set(
        legacyOrders
          .map((order) => order.user_id)
          .filter((value): value is string => Boolean(value)),
      )) {
        await supabasePool.query(
          `INSERT INTO public.users (id)
           VALUES ($1)
           ON CONFLICT (id) DO NOTHING`,
          [userId],
        );
      }

      for (const order of legacyOrders) {
        const result = await supabasePool.query(
          `INSERT INTO public.orders (
             id, user_id, customer_name, email, phone, city, address, notes,
             payment_method, status, items, total, original_total, discount_amount,
             final_total, created_at
           )
           VALUES (
             $1,
             CASE
               WHEN $2::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                 AND EXISTS (
                   SELECT 1 FROM auth.users WHERE id = ($2::text)::uuid
                 )
               THEN ($2::text)::uuid
               ELSE NULL
             END,
             $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $12, 0, $12, $13
           )
           ON CONFLICT (id) DO NOTHING`,
          [
            order.id,
            order.user_id,
            order.customer_name,
            order.email,
            order.phone,
            order.city,
            order.address,
            order.notes,
            order.payment_method,
            order.status,
            JSON.stringify(order.items),
            order.total,
            order.created_at,
          ],
        );
        copiedOrders += result.rowCount ?? 0;
      }

      await supabasePool.query(
        `INSERT INTO public.order_items (
           order_id, user_id, item_index, product_id, product_name, image, quantity, unit_price
         )
         SELECT
           o.id,
           o.user_id,
           (entry.ordinality - 1)::integer,
           NULLIF(entry.item ->> 'productId', ''),
           COALESCE(NULLIF(entry.item ->> 'name', ''), 'منتج'),
           NULLIF(entry.item ->> 'image', ''),
           (entry.item ->> 'quantity')::integer,
           (entry.item ->> 'unitPrice')::numeric(10, 3)
         FROM public.orders AS o
         CROSS JOIN LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END
         ) WITH ORDINALITY AS entry(item, ordinality)
         ON CONFLICT (order_id, item_index) DO NOTHING`,
      );

      await supabasePool.query(
        `SELECT setval(
           pg_get_serial_sequence('public.orders', 'id'),
           GREATEST(COALESCE(MAX(id), 1), 1),
           MAX(id) IS NOT NULL
         )
         FROM public.orders`,
      );
      await supabasePool.query("COMMIT");
    } catch (error) {
      await supabasePool.query("ROLLBACK");
      throw error;
    }

    console.info(
      JSON.stringify({
        success: true,
        catalogCategoriesAdded: seededCategories,
        catalogProductsAdded: seededProducts,
        legacyOrdersFound: legacyOrders.length,
        legacyOrdersCopied: copiedOrders,
        rlsConfigured: true,
        authFavoritesConfigured: true,
        profilesAndOrderItemsConfigured: true,
        realtimeCatalogEnabled: true,
      }),
    );
  } finally {
    await Promise.all([supabasePool.end(), legacyPool.end()]);
  }
}

main().catch((error: unknown) => {
  const databaseError =
    typeof error === "object" && error !== null
      ? (error as { code?: string }).code
      : undefined;
  console.error(
    JSON.stringify({
      success: false,
      errorCode: databaseError ?? "migration_failed",
    }),
  );
  process.exitCode = 1;
});

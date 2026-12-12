# غراس — متجر المستلزمات الزراعية

متجر عربي متجاوب للنباتات والبذور والتربة وأدوات الزراعة، مع تجربة شراء مناسبة للمبتدئين والهواة والمحترفين في الكويت.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/ghiras-store run dev` — run the Ghiras storefront
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — apply the Drizzle schema to the configured Supabase database
- `pnpm --filter @workspace/scripts run migrate-supabase` — seed the initial catalog, preserve existing orders, and apply Supabase RLS policies
- `pnpm --filter @workspace/scripts run apply-stripe-migration` — apply the targeted, additive Stripe checkout schema migration
- Required server env: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_POSTGRES_URL`
- `DATABASE_URL` is retained for the one-time migration source; the live API uses `SUPABASE_POSTGRES_URL`
- Review Drizzle push plans carefully: this Supabase database contains `profiles` and `favorites` tables not modeled in the Drizzle schema, so a generic push can propose deleting their data.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: Supabase PostgreSQL + Drizzle ORM; Supabase JS client reads public catalog data
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/ghiras-store` — Arabic RTL storefront, shopping cart, account, and checkout
- `artifacts/api-server/src/lib/catalog-store.ts` — Supabase-backed product and storefront reads
- `supabase/seed/catalog.json` — initial catalog snapshot
- `artifacts/api-server/src/routes` — catalog and order API routes
- `lib/db/src/schema` — Supabase categories, products, user profiles, and orders
- `supabase/migrations` — Supabase Row Level Security policies
- `lib/api-spec/openapi.yaml` — source of truth for API contracts

## Architecture decisions

- Supabase Auth handles customer accounts; guests can also place orders.
- Supabase Auth IDs own profiles, favorites, orders, and order items. RLS limits profile/favorite/order reads and permitted profile edits to the authenticated owner; order totals, line prices, and statuses remain server-managed.
- A database trigger creates and synchronizes profiles from Supabase Auth. Authenticated customers read their order history directly through Supabase; the API verifies tokens and calculates authoritative order prices before writing orders and line items.
- The 30% first-order discount is for signed-in accounts only. The API checks the customer's Supabase order history inside a per-user transaction lock and stores original, discount, and final totals; guest orders are not eligible.
- The shop page listens for Supabase changes to products and categories, then refreshes its existing filtered queries; polling provides a fallback if the live connection drops.
- The browser receives only the Supabase URL and publishable key. The PostgreSQL connection string stays server-side.
- Checkout supports cash on delivery and Stripe-hosted card sessions. Stripe products/prices are created or reused automatically from server-priced catalog items during checkout.
- Stripe test checkout displays store prices in KWD and converts the hosted payment total to AED at the editable `KWD_TO_AED_RATE` in `stripe-pricing.ts` (currently 12). Automatic tax stays disabled until the live tax setup is confirmed.
- The catalog and its prices/stock are starter content; replace them with the shop's confirmed inventory before launch.

## Product

- Browse and filter products by category, price, and experience level; save favorites to Supabase for signed-in users and locally for guests.
- Submit orders in Kuwaiti dinars, then edit account details, manage favorites, and view authenticated order history and delivery details.
- Read short Arabic growing guides and use the store on desktop, tablet, or mobile.

## User preferences

- واجهة عربية كاملة باتجاه RTL، بألوان غراس المحددة: أخضر `#52765B`، مرجاني `#E68A6B`، كريمي `#F6F0DC`، أصفر `#F2B84B`، وليموني `#D5DF79`.
- خلفية المتجر فاتحة جداً مع مساحات واسعة وصور نباتية كبيرة.

## Gotchas

- عنوان التواصل `hello@ghiras.store` تجريبي؛ استبدله ببريد المتجر الرسمي قبل الإطلاق.
- رسوم التوصيل تُؤكد بعد إرسال الطلب. روابط الاختبار تعرض الدفع بالدرهم الإماراتي؛ لا تُحصّل أموالاً حقيقية في وضع الاختبار. يلزم تأكيد التسجيل الضريبي قبل تفعيل Stripe Tax.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

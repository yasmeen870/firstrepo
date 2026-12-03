# غراس — متجر المستلزمات الزراعية

متجر عربي متجاوب للنباتات والبذور والتربة وأدوات الزراعة، مع تجربة شراء مناسبة للمبتدئين والهواة والمحترفين في الكويت.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/ghiras-store run dev` — run the Ghiras storefront
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/ghiras-store` — Arabic RTL storefront, shopping cart, account, and checkout
- `artifacts/api-server/src/lib/catalog.ts` — starter product catalog and storefront highlights
- `artifacts/api-server/src/routes` — catalog and order API routes
- `lib/db/src/schema/orders.ts` — persisted customer orders
- `lib/api-spec/openapi.yaml` — source of truth for API contracts

## Architecture decisions

- Clerk handles customer accounts; guests can also place orders.
- Checkout currently supports cash on delivery. Delivery charges are confirmed after submission.
- The catalog and its prices/stock are starter content; replace them with the shop's confirmed inventory before launch.

## Product

- Browse and filter products by category, price, and experience level; save favorites and cart items locally.
- Submit orders in Kuwaiti dinars, then view authenticated order history and details.
- Read short Arabic growing guides and use the store on desktop, tablet, or mobile.

## User preferences

- واجهة عربية كاملة باتجاه RTL، بألوان غراس المحددة: أخضر `#52765B`، مرجاني `#E68A6B`، كريمي `#F6F0DC`، أصفر `#F2B84B`، وليموني `#D5DF79`.
- خلفية المتجر فاتحة جداً مع مساحات واسعة وصور نباتية كبيرة.

## Gotchas

- عنوان التواصل `hello@ghiras.store` تجريبي؛ استبدله ببريد المتجر الرسمي قبل الإطلاق.
- الدفع الإلكتروني غير مهيأ؛ واجهة الطلب توضح الدفع عند الاستلام ورسوم التوصيل بعد إرسال الطلب.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

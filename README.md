# BoxNCase WMS

A multi-tenant **Warehouse Management System** for ecommerce fulfillment. It syncs
products and orders from Shopify, tracks inventory down to the batch level, and buys
shipping labels through ShipStation — all from a single dashboard.

## Features

- **Shopify sync** — import products and orders, with progress tracking and webhook support.
- **Shipping** — real-time rate shopping and label generation via the ShipStation V2 API,
  plus cancel-label and reship flows.
- **Inventory management** — receiving, stock adjustments, and per-product transaction history.
- **Batch tracking** — inventory batches with FEFO (first-expired-first-out) depletion,
  expiration alerts, and dead-stock detection.
- **Multi-tenant** — subdirectory-based tenant routing so multiple warehouses run on one deployment.
- **Auth & roles** — NextAuth (v5) with `ADMIN` / `EMPLOYEE` roles and user management.

## Tech stack

| Layer     | Choice                                                                  |
| --------- | ----------------------------------------------------------------------- |
| Framework | [Next.js 16](https://nextjs.org) (App Router)                           |
| UI        | React 19, Tailwind CSS 4, lucide-react                                  |
| Auth      | NextAuth v5 (`@auth/prisma-adapter`)                                    |
| Database  | PostgreSQL via [Prisma 7](https://www.prisma.io) (`@prisma/adapter-pg`) |
| Hosting   | Vercel                                                                  |

## Getting started

### Prerequisites

- Node.js 20+
- A PostgreSQL database
- Shopify and ShipStation API credentials

### Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (see below) in .env.local
#    Never commit real credentials — .env* is gitignored.

# 3. Apply the database schema and seed demo data
npx prisma migrate deploy
npm run db:seed            # optional

# 4. Run the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the app.

The seed creates demo `ADMIN` and `EMPLOYEE` users — see `prisma/seed.ts` for the
credentials and change them before deploying anywhere real.

## Environment variables

Set these in `.env.local` (none are committed):

- `DATABASE_URL` — PostgreSQL connection string
- `NEXTAUTH_SECRET`, `NEXTAUTH_URL` — auth session config
- `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_ACCESS_TOKEN`, `SHOPIFY_WEBHOOK_SECRET` — Shopify integration
- `SHIPSTATION_API_KEY` — ShipStation V2 API key
- `WAREHOUSE_CITY`, `WAREHOUSE_STATE`, `WAREHOUSE_ZIP`, `WAREHOUSE_COUNTRY` — ship-from address

## Scripts

| Command                     | Description                          |
| --------------------------- | ------------------------------------ |
| `npm run dev`               | Start the development server         |
| `npm run build`             | Generate the Prisma client and build |
| `npm run start`             | Start the production server          |
| `npm run lint`              | Run ESLint                           |
| `npm run db:migrate:deploy` | Apply pending Prisma migrations      |
| `npm run db:seed`           | Seed the database                    |

## Data model

The core Prisma models are `Tenant`, `User`, `Product`, `InventoryBatch`,
`InventoryTransaction`, `Order`, `OrderItem`, and `Shipment`. See
[`prisma/schema.prisma`](./prisma/schema.prisma) for the full schema.

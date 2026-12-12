# Market-Driven Crop Monitoring and E-Marketplace System for the Mayon Vegetable Farmers Agriculture Cooperative

A web-based system for the Mayon Vegetable Farmers Agriculture Cooperative (MaVeFaCo) in Buang, Tabaco City, Albay. Member farmers record their plantings and harvests and sell their produce online; customers order it for pickup or delivery; and cooperative staff manage members, listings and orders. Market figures from the Philippine Statistics Authority (PSA) and the system's own sales help farmers decide what to plant.

**Live:** https://mavefaco-sys.vercel.app

Capstone project for the degree of Bachelor of Science in Information Technology, Polytechnic Institute of Tabaco, by Ferdinand B. Mampo, John Laurence M. Meneses and John Samuel B. Ortega (2026).

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Security](#security)
- [Deployment](#deployment)

## Features

The system has four roles: **Admin**, **Manager**, **Farmer** and **Customer**.

| Role | What they can do |
|---|---|
| **Customer** | Browse the shop and the farmers' store pages; see this week's harvest and produce coming soon; keep a separate cart for each farmer; check out with cash or GCash paid straight to the farmer (with the reference number and an optional receipt screenshot), for pickup or delivery to a spot pinned on a map within Tabaco City, Malinao, Malilipot, Ligao City and Oas; track and cancel orders; review products; message farmers |
| **Farmer** | Verify their identity with a government ID; list products (reviewed by staff before going live) and manage stock, prices and a delivery minimum; fulfil orders and refund cancelled GCash orders; record plantings, harvests, expenses, pests and weather damage on the Crop Monitor, with each crop's harvest window and income estimate; an Overview of everything that needs attention; Reports of their own sales, product sales, profit, crop demand and the cooperative's supply; the Market page (below); a seven-day weather forecast for Tabaco City and crop advisories |
| **Manager** | Approve, suspend and restore listings; manage orders, categories, crop types and announcements; review farmers' IDs; see upcoming supply by crop and week; reports of sales, transactions, revenue and profit; the Market page, with crops to recommend planting and alerts that can be turned into an advisory; an AI-drafted crop report |
| **Admin** | Everything a manager can do, plus managing accounts, resetting passwords and two-factor authentication, overriding order status, the audit log, homepage banners, FAQs and site content |

**Market page.** For each crop: sales against members' planned harvests, PSA farmgate prices and production for Albay and Bicol, a monthly demand estimate (PSA food consumption per person times the census population), and twelve-month forecasts of demand, price and production with the Holt-Winters method, each with its tested error. **Demand Prediction** ranks every crop by its forecast demand in Albay, for the next twelve months or any one month, and **What to plant now** ranks the crops a farmer could plant today by how the market should look at harvest.

Admin and manager accounts sign in with an authenticator app (two-factor authentication). Only customers buy: staff and farmers have no cart.

## Tech stack

| Layer | Technology |
|---|---|
| Framework | [Next.js 16](https://nextjs.org) (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Database | PostgreSQL via [Prisma 7](https://www.prisma.io) |
| Hosting | Vercel (app and scheduled jobs), Supabase (PostgreSQL and file storage) |
| Outside data | PSA OpenSTAT (prices, production, food consumption), Open-Meteo (weather), OpenStreetMap and Esri (maps), Google Gemini (AI crop report) |
| Email | Brevo |
| Validation | Zod, shared between forms and API routes |
| Testing | Vitest (unit and integration tests), Playwright (end-to-end tests) |

## Getting started

### Prerequisites

- **Node.js 24**
- **PostgreSQL** 16 or newer, running locally

### 1. Install

```bash
cd client
npm ci
```

### 2. Configure

Create `client/.env` (it is git-ignored). For local development both database URLs can point at the same local database:

```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/capstone_db"
DIRECT_URL="postgresql://USER:PASSWORD@localhost:5432/capstone_db"
JWT_SECRET="<at least 32 random characters>"
TOTP_ENCRYPTION_KEY="<at least 32 random characters>"
ID_NUMBER_HASH_KEY="<at least 32 random characters>"  # optional locally; derived from JWT_SECRET if unset

# Optional locally: the related features fail gracefully without them
BREVO_API_KEY=""              # emails (verification, password reset)
SUPABASE_URL=""               # image uploads and ID verification
SUPABASE_SERVICE_ROLE_KEY=""
SUPABASE_ANON_KEY=""          # instant page updates (otherwise a 15-second poll)
GEMINI_API_KEY=""             # AI crop report for staff
CRON_SECRET=""                # the scheduled jobs
```

Generate random secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

### 3. Set up the database

```bash
npx prisma migrate deploy
```

The generated Prisma client is committed in `client/generated/`; run `npx prisma generate` after changing `prisma/schema.prisma`.

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000. Staff can load the PSA figures from the Market page with **Update PSA figures now**; a weekly job does it on the live site.

### Creating the first admin

Sign-up offers only the customer and farmer roles, so the first admin is promoted in the database:

1. Register at `/register`.
2. Without `BREVO_API_KEY` no verification email is sent, so mark the email verified yourself.
3. Promote the account:

```sql
UPDATE "User"
SET role = 'admin', "emailVerifiedAt" = NOW()
WHERE email = 'you@example.com';
```

On the next login you set up two-factor authentication with an authenticator app and receive one-time backup codes.

## Testing

All commands run from `client/`.

| Command | What it runs |
|---|---|
| `npm test` | Unit tests of the rules on their own, such as harvest windows, market signals, forecasts and input validation |
| `npm run test:integration` | Integration tests that call every API route against a real PostgreSQL database, including what each role may do |
| `npm run test:e2e` | End-to-end tests of key tasks in a real browser, on a production build |
| `npx eslint .` | Lint |
| `npx tsc --noEmit` | Type check |

Integration and end-to-end tests use their own databases, named after your development database with a `_test` or `_e2e_test` suffix, created and migrated automatically. They refuse to run against any database that isn't local or doesn't carry that suffix.

GitHub Actions runs the unit and integration tests on every push and pull request, alongside a dependency audit.

## Project structure

```
.
├── .github/              CI workflows and Dependabot configuration
└── client/               The Next.js application
    ├── prisma/           Database schema and migrations
    ├── generated/        Generated Prisma client (committed)
    ├── scripts/          Build and demo-data helpers
    ├── public/           Logo and images
    ├── e2e/              End-to-end tests
    └── src/
        ├── app/          Pages and API routes (App Router)
        │   ├── api/          REST endpoints, grouped by area, and the scheduled jobs
        │   ├── dashboard/    Admin and manager console
        │   ├── farmer/       Farmer portal
        │   └── customer/     Customer orders, messages and profile
        ├── components/   Shared UI components
        ├── contexts/     Authentication, cart, dialogs and live updates
        ├── lib/          Server code: authentication, PSA data, forecasts, payments, email, storage
        ├── validators/   Zod schemas shared by forms and API routes
        ├── proxy.ts      Per-request security headers and the staff route guard
        └── test-utils/   Integration-test helpers
```

## Security

- Sessions live in an `httpOnly`, `SameSite=Lax` cookie and can be revoked at once (logout, password or email change, admin reset).
- Two-factor authentication is required for admins and managers; authenticator secrets are encrypted at rest and a code can't be used twice.
- Login, registration and password-reset responses don't reveal whether an account exists.
- A Content Security Policy only runs scripts that carry a per-request nonce, so injected scripts are blocked.
- Uploaded images are checked by their contents; government IDs are kept in a private bucket, shown only through five-minute links, and deleted 30 days after verification (Data Privacy Act of 2012, RA 10173).
- Stock and order-status changes are safe under concurrent requests; products with sales are archived rather than deleted; important staff actions are recorded in an audit log.

## Deployment

The system deploys to Vercel from `master`, in the Tokyo region near the Supabase database. The build (`npm run build`) applies pending database migrations on production deploys, then builds the app. Scheduled jobs (`client/vercel.json`) delete verified ID photos and expired suspended listings daily and update the PSA figures and forecasts weekly.

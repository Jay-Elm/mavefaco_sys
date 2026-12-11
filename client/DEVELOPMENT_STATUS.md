# Development Status — MaVeFaCo Marketplace

_Last updated: 2026-11-03_

---

## Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16.3.5 (App Router) |
| UI | React 19.3.0, Tailwind CSS v4 |
| Forms | React Hook Form + Zod v4 |
| Database | PostgreSQL via Prisma 7.10.0 (`@prisma/client` + `@prisma/adapter-pg`, kept version-locked) |
| Auth | JWT (jsonwebtoken) + bcrypt, in an `httpOnly` cookie — **not** localStorage; mandatory TOTP MFA for admin/manager |
| File storage | Supabase Storage (private bucket, signed URLs) for ID verification images |
| Email | Brevo transactional API (account, security, listing-suspension and ID-review emails), every one inside the logo letterhead (`emailLayout`) |
| Testing | Vitest — `npm test` (validators + security-critical `lib/` helpers, no DB) and `npm run test:integration` (route handlers against a real Postgres test DB); both run in CI (`.github/workflows/test.yml`) |
| Icons | lucide-react |
| Weather | Open-Meteo API (free, no key required) |
| Fonts and brand | Big Shoulders (+ Stencil) and Hanken Grotesk via `next/font`; palette tokens in `globals.css`; the cooperative's logo in `public/logo.svg` (`Logo` component) and a square icon in `src/app/icon.svg` |

---

## Architecture

Single Next.js app (`/proj/client/`) — API routes and frontend pages colocated under `src/app/`.

**Roles:** `admin` → `manager` → `farmer` → `customer`

**Auth flow:**
- Login → JWT signed and set as an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production) → the root layout reads the session cookie on the server (`getSessionUser()` in `src/lib/serverSession.ts`, same checks as `getActiveAuthUser`) and hands the user to `AuthContext`, so the first paint already shows the right navbar; pages that only serve some roles redirect on the server with `redirectRoles()` (home, storefront, cart, `/customer/*`, login/register). `AuthContext` never reads the token itself — it can't, it's httpOnly.
- Every API route resolves the caller via `getActiveAuthUser()`, which verifies the JWT, then checks the DB that the account isn't `suspended` and that `tokenVersion` still matches (revokes all outstanding sessions the moment it's bumped — on logout, password change, or email change).
- `src/proxy.ts` (Next 16 renamed Middleware → **Proxy**, runs on the Node.js runtime) guards every `/api/admin/*` request as a structural backstop — optimistic JWT+role check only, no DB call — in front of each route's own full `getActiveAuthUser` + `authorize()` check.
- **Admin/manager accounts require TOTP.** A correct password alone doesn't issue the real session cookie for those roles — `POST /api/auth/login` instead sets a short-lived, purpose-scoped "MFA pending" cookie and returns `mfaRequired` (has TOTP already) or `mfaSetupRequired` (first login, must enroll). `POST /api/auth/mfa/setup` issues a QR/secret, `POST /api/auth/mfa/confirm` verifies the first code and turns MFA on, `POST /api/auth/mfa/verify` completes login on subsequent visits. Ten single-use bcrypt-hashed backup codes are issued at enrollment. The TOTP secret itself is stored AES-256-GCM encrypted (`totpSecret`), keyed off `JWT_SECRET` — never in the clear.
- **Lost authenticator recovery:** an admin can reset any other admin's or manager's TOTP (`PATCH /api/admin/users/[id]` with `resetMfa`) — clears the secret and backup codes, revokes sessions, emails the target, and forces re-enrollment at next login. It never touches the password; one admin can't reset another admin's password, suspend, verify or delete them (they use forgot-password), since password + MFA reset together would be a full takeover.
- Registration requires clicking an emailed verification link (`EmailVerificationToken`, Brevo) before login is allowed; existing pre-feature accounts were backfilled so nobody already-registered got locked out.
- Password reset (`PasswordResetToken`) follows the same anti-enumeration pattern as registration: identical response whether or not the email is registered.
- ID verification (`POST /api/users/me/id-submission`): ID type, number (stored only as an HMAC fingerprint keyed by `ID_NUMBER_HASH_KEY` plus the last 4 characters), front, back and a selfie holding the ID, taken with the in-app camera, into a **private** Supabase bucket. Staff view them only via 5-minute signed URLs (`GET /api/admin/users/[id]/id-submission`) and approve or reject with reasons. The same ID number can't be pending/approved on two accounts (checked under a per-number advisory lock).
- `GET /api/cron/purge-id-images` (Vercel Cron, daily, `CRON_SECRET`-gated) deletes the photos of submissions approved or rejected over 30 days ago, and of replaced submissions at once; pending submissions are never touched.

**Cart:** Scoped per user via `cart_${user.id}` in localStorage (cart contents themselves are fine client-side — only the auth token isn't). Guests see an empty cart. Switching users loads the correct cart automatically. Multi-farmer carts blocked at both client (conflict dialog) and server (400 on checkout).

**Post-login redirects:** admin/manager → `/dashboard`, farmer → `/farmer`, customer → `/products`.

**Validation:** shared Zod schemas in `src/validators/` for auth, profile, admin-user, order, banner, site-content, product, review, message, faq, category, crop, and MFA input — used by both the client form (`zodResolver`) and the server route so the two can't drift. The remaining simpler CRUD routes (announcements, some product/category edge cases) still use inline checks; not worth the mechanical sweep unless their validation grows more complex.

---

## Database Schema (Prisma)

26 models. `generated/prisma` is a custom client output path — **always run `npx prisma generate` after `npx prisma migrate dev`**, it does not auto-update. Use the Bash tool (not PowerShell) for Prisma CLI commands.

- `User` — id, name, email, password, role, suspended, `verified`, `verifiedAt`, `verifiedInPersonAt`, `emailVerifiedAt`, `tokenVersion`, `totpSecret` (encrypted), `totpEnabled`, createdAt, updatedAt
- `EmailVerificationToken` / `PasswordResetToken` — id, `tokenHash` (SHA-256, never the raw token), expiresAt, usedAt, userId
- `EmailChangeToken` — id, `tokenHash`, newEmail, expiresAt, usedAt, userId (a pending email change, confirmed from the new address)
- `TotpBackupCode` — id, `codeHash` (bcrypt — low-entropy human-typed codes need the slow hash), usedAt, userId
- `Category` — id, name (unique), createdAt
- `Product` — id, name, description, **price (`Decimal(10,2)`)**, stock (Float), unit, imageUrl, farmerId, categoryId, approved, archivedAt, suspendedAt, suspensionReasons (text[]), suspensionNote, suspendedById (plain id, for audit attribution)
- `Order` — id, **totalAmount (`Decimal(10,2)`)**, status, paymentMethod, deliveryMethod, createdAt, updatedAt (so open pages notice status changes), customerId
- `OrderItem` — id, quantity (Float), **price (`Decimal(10,2)`)**, orderId, productId
- `AuditLog` — id, action, entityType, entityId, timestamp, userId
- `Announcement` — id, title, body, type (info/alert/advisory), audience (everyone/farmers/customers, default everyone), createdAt, authorId
- `Banner` — id, title, subtitle, ctaText, ctaLink, color, active, displayOrder, createdAt
- `Faq` — id, question, answer, displayOrder, createdAt
- `SiteContent` — key (PK), value (key-value store for cooperative info)
- `Review` — id, rating (1–5), comment, createdAt, customerId, productId — `@@unique([customerId, productId])`
- `CropType` — id, name (unique), daysToHarvestMin/Max (approximate days from planting to harvest; staff-managed; seeded with 14 common crops)
- `Planting` — id, plantedOn/harvestStart/harvestEnd (`@db.Date`, Philippine calendar dates), areaSqm?, expectedYield? (kg), status (growing/harvested/failed), harvestedOn?, actualYield?, farmerId, cropTypeId, productId? (SetNull when the listing is deleted)
- `CropLog` — id, type (weather_impact/pest_disease/damage/note), note, observedOn (date), createdAt, plantingId (cascade)
- `AiReport` — id, content (JSON: overview, items, actions, draft, translations; schema in `src/lib/aiReport.ts`), model, reportCount, lastLogId, createdAt, createdById (set null)
- `Message` — id, content, read, createdAt, senderId, receiverId
- `ConversationHide` — userId + otherId (composite key), hiddenAt: a conversation the user removed from their own list; their messages up to hiddenAt stay hidden for them only
- `Notice` — id, title, body, read, createdAt, recipientId, productId (set null if the listing is deleted), resolvedAt, resolution (`resubmitted` | `removed`) — one-way system notices, e.g. a listing suspension

**Migrations applied (58, in order):** `init` → `update_user_model` → `cooperative_marketplace_models` → `add_user_suspended` → `add_user_id_verification` → `add_order_payment_delivery` → `add_product_approval` → `add_announcements` → `add_site_content` → `add_reviews` → `add_crop_monitoring` → `add_messages` → `add_unit_float_stock_quantity` → `add_token_version` → `rename_id_image_url_to_path` → `add_password_reset_token` → `add_email_verification` → `price_and_total_amount_to_decimal` → `add_totp_mfa` → `add_id_image_verified_at` → `add_totp_last_step` → `add_product_archived_at` → `add_user_deleted_at` → `add_email_change_token` → `add_indexes` → `add_product_suspension` → `add_notice_resolution` → `add_plantings` (moves crop fields and logs off `Product` into `Planting`, seeds `CropType`) → `add_id_submissions` (moves `User.idImagePath` into `IdSubmission`) → `normalize_order_audit_names` → `close_id_submissions_verified_in_person` → `announcement_audience` → `renumber_faq_banner_order` → `order_updated_at` → `conversation_hide` → `simplify_crop_monitoring` → `ai_report` → `gcash_and_delivery` → `crop_type_sources` (DA growing times + `CropType.source`) → `rate_limit` → `product_crop_type` (`Product.cropTypeId`, filled in by listing name, then by linked planting) → `psa_market` (`MarketPrice`, `MarketProduction`) → `crop_catalogue` (143 Bicol crops; `CropType.category/aliases/psa*`, optional growing times; `Product.notACrop`) → `link_listings_by_name` → `add_garlic` (Garlic joins the catalogue) → `order_updates` (`Message.kind/orderId`; `Order.customerNotifiedAt/customerSeenAt`) → `images_and_refunds` (`Message.imagePath`, `User.gcashQrPath`, `Order.refundReference`) → `terms_accepted` (`User.termsAcceptedAt`) → `more_growing_times` (13 crops' DA/PhilRice growing times) → `announcement_pin` (`Announcement.pinnedAt`) → `farm_profile` (`User.farmLocation`, `User.farmAbout`) → `product_details_expected_date` (`Product.seasonal/storageNote/minOrder`, `Order.expectedOn`) → `refund_due_at` (`Order.refundDueAt`, backfilled from `updatedAt` for refunds already due) → `delivery_minimum` (`User.deliveryMinimum` in pesos, for delivery orders only; drops `Product.minOrder`) → `harvest_date_planting_months` (`Product.harvestedOn` replaces `storageNote` and `seasonal`; `CropType.plantingMonths`) → `demand_forecast` (`CropType.psaConsumptionTable/psaConsumption` for 51 catalogue crops, `MarketConsumption`, `CropForecast`) → `gcash_receipt` (`Order.gcashReceiptPath`, the customer's optional receipt screenshot) → `planting_expenses` (`PlantingExpense`, for profit in Reports).

**Infra note:** `DIRECT_URL` cannot use Supabase's true direct-connection endpoint (`db.<ref>.supabase.co:5432`) — neither locally nor from Vercel's build infra can reach it (`P1001`), almost certainly Supabase's IPv6-only requirement for that endpoint. Fixed by pointing `DIRECT_URL` at the **Session pooler** instead (distinct from the Transaction pooler `DATABASE_URL` uses) — still holds `prisma migrate deploy`'s advisory lock, and is IPv4-compatible.

---

## Completed Features

### Public Pages
- `/` — Hero with a temporary photo of Mayon (credited, CC BY-SA 4.0) and the "This week's harvest" board over its sky on wide screens; active Banners; Announcements for everyone/customers; one horizontal shelf per category (newest 10, "See all" → `/products?categoryId=…`); How It Works; real 4–5 star reviews
- `/products` — Product listing with category/search/price filters (Server Component, URL-based); approved only; titled with the category when one is chosen; 24 at a time (`src/lib/storeProducts.ts`), "Load more" fetches the next 24 with the same filters (`GET /api/products/browse`); farmers and staff are redirected to their dashboards (also from `/products/[id]` and `/sellers`)
- `/products/[id]` — Product detail; 404 if not approved; Add to Cart; farmer name links to seller page; Reviews section; the farmer's optional harvest date as "Harvested Dec 3" (also on cards), and the farmer's delivery minimum when set ("Delivers orders of ₱300.00 or more")
- `/orders/[id]/receipt` — printable receipt for the order's customer, its farmer and staff (anyone else: 404); prices as paid; the delivery address only for the customer and farmer; "not an official receipt for tax purposes". Linked from customer, farmer and staff Orders. The navbar is `print:hidden`, and print pages are plain white (`globals.css`)
- `/sellers` — Farmers page: every farmer not deleted (`farmerDirectory()` in `src/lib/farmers.ts`), verified and busiest first, as cards (location, note, up to 5 crops, products, member since); GET-form search over name, farm location, listing names and crop names (`?q=`); linked in the navbar between All Products and About
- `/sellers/[id]` — Public farmer page: name, verified badge, farm location, "About the farm", crops (linked listings + growing plantings), member since, avg rating, all approved products; "Message Farmer" button
- `/about` — Cooperative info page: name, about, mission/vision, FAQ accordion, contact details (all editable by admin)
- `/login` — role-based redirect after login; suspension error on 403; branches into MFA setup/verify for admin/manager
- `/register` — role selector (Customer / Farmer); registration blocked until email is verified
- `/verify-email`, `/forgot-password`, `/reset-password`, `/confirm-email-change` — self-service email verification, password reset, and email-change confirmation flows

### Product Purchase Flow (Customer)
- Add to Cart → quantity modal → cart badge count in navbar
- Multi-farmer conflict dialog (clear or keep cart)
- `/cart` — item list, qty controls, payment/delivery method, Place Order
- `/customer/orders` — order history, expandable items; **Cancel** (pending → cancelled, stock restored); **Order Received** on every shipped order without opening it (shipped → delivered, after a confirm dialog); the farmer's expected date; a Receipt link; GCash orders show where to pay (farmer's name, number, optional QR) and take the 13-digit reference (`GcashPayPanel`), then the farmer's answer or a refund due
- `/customer/profile` — edit name/email (email change requires re-entering current password, kills the session); GCash name/number (prefills payments); delivery location on a Leaflet + OpenStreetMap map with the delivery area drawn (`LocationPicker`); change password; self-service account deletion (password-gated, blocked while an active order exists)
- `/customer/messages` — two panes like a chat app (`src/components/MessagesShell.tsx` in `messages/layout.tsx`): the conversations (`ConversationList`, same search and delete as the farmer's) on the left, the open thread on the right filling the screen; on phones the list and the thread take turns with a back link; `/customer/messages/[farmerId]` — the thread (polls every 8s)

### Ratings & Reviews
- Customers with a **delivered** order containing the product can leave one review (rating 1–5 + optional comment)
- `ReviewsSection` on product detail: star summary, submit form, review cards with delete
- Farmers and admins can delete any review; customers can delete their own
- Average rating shown on seller profile page

### Admin Dashboard (`/dashboard/`) — admin + manager roles
- `layout.tsx` — dark sidebar (184px), auth guard, isolated scroll; red count badges on Products (listings to review), Users (IDs to verify) and Orders (GCash refunds farmers still owe) from `GET /api/nav-badges`
- `page.tsx` — stat cards: Users, Products, Transactions (delivered orders), Revenue; Farmer Performance table (admin + manager)
- `users/` — Review ID (photos side by side, approve / reject with reasons), mark verified in person / revoke, suspend, reset password, delete; inline modals
- `categories/` — list with product count; inline add/delete
- `products/` — all products; Approve (pending) / View / Suspend with reasons / Delete (suspended only) / Restore (archived); Suspended status filter; sorting + filtering + CSV export
- `products/[id]` — read-only listing view, with suspension reasons and deadline
- `orders/` — all orders; expandable (with the order's farmer); status management; search (customer, farmer, #ID), status (plus "Refund due (GCash)") and month/year filters (Philippine time); CSV export; a heads-up above the list for every GCash refund due, oldest first, with the farmer, amount and days waited, red once a refund has waited `REFUND_OVERDUE_DAYS` (3) days (`refundDueAt`, set when an order becomes `refund_due`)
- `audit-logs/` — last 100 entries; search + action/entity type filters; CSV export
- `announcements/` — post/delete announcements (info/alert/advisory types) for everyone, farmers only or customers only; pin/unpin (pinned shown first, newest pin first)
- `crop-types/` — add/edit/delete crop types and their approximate growing times (delete refused while plantings use one); audit logged
- `supply/` — Upcoming Supply: expected kg per crop per week for 8 weeks (heat grid, hover details, expandable planting lists), 3+ farms in a week flagged as possible oversupply, overdue plantings listed separately; CSV export
- `advisory/` — Crop Advisory: the 7-day forecast for Tabaco City, then the same grouped community advisory farmers see (last 30 days, by crop and kind of problem, farms counted not named), with a link to post an announcement; **AI crop report** panel on top (`AiReportPanel`): Google Gemini writes an overview, per-problem reading, suggested actions, a draft advisory ("Edit and post it" hands it to Announcements through sessionStorage) and English versions of non-English notes, shown under each note
- `reports/` — Sales, Crop Demand, Users, Farmers tabs; CSS bar charts; per-section CSV + full report export; print button; a Period dropdown (all time, each year, each month with orders) or a date box (one day) limits the order figures, and "Purchases, <period>" downloads every item bought in it (the yearly purchase record; nothing is ever deleted). Sales: revenue, transactions (delivered orders), orders placed, average per transaction, completion rate, Profit (revenue minus farmers' recorded expenses), and a daily (month or day chosen) or monthly breakdown; Farmers: revenue, expenses and profit per farmer
- `site/` — **Admin only**: 3-tab CMS:
  - **Banners** — add/toggle/delete homepage banners (5 color themes, CTA link); move up/down to order them
  - **Cooperative Info** — edit name, about, mission, vision, contact email/phone/address, Facebook URL
  - **FAQs** — add/delete FAQ entries; move up/down to order them (new ones go to the end)

### Farmer Dashboard (`/farmer/`) — farmer role only
- `layout.tsx` — green-accent sidebar (184px), auth guard, isolated scroll; red count badges on Messages (unread messages + notices), Orders (new), My Products (suspended), Crop Monitor (plantings whose harvest window has opened), Profile (no ID submitted)
- `page.tsx` — the farmer's Overview, from one request (`GET /api/farmer/overview`): quick buttons (Add product, Record a planting, Reports); **Needs your attention** (only what applies, each linked: ID to verify, GCash refunds owed, overdue plantings, suspended listings, new orders, GCash payments to check, accepted orders to ship or ready for pickup, plantings ready to harvest, out of stock / low stock, unread messages and notices, listings in review, ID in review); this month's Revenue (vs last month), Transactions, Profit (minus recorded expenses) and Expected Income, each with today's figure; Active orders (5 newest); Crops (harvests due now or within 2 weeks, problems reported in 2 weeks, listings on sale, best seller this month); then the **weather widget** and **7-day forecast** (`src/components/weather/WeatherForecast.tsx`), the Market card, announcements and the **community advisory** (top 5 groups of members' pest/weather/damage reports by crop and kind of problem, last 30 days; "See all" → `advisory/`)
- `products/` — search, status/stock/category filters and sort; stock changed in place from the table (`StockQuickEdit`; unit rules apply, no re-review); table with stock badges (Out of Stock / Low / normal) and status (Approved / Pending / Suspended with its deletion date and reasons); alert banners for stock problems and suspended listings; Edit ("Fix & resubmit" when suspended)/Delete; CSV export
- `products/new/` — create product form; requires `verified: true`
- `products/[id]/edit/` — pre-filled edit form; content edits reset `approved: false`; on a suspended listing shows the reasons and deadline, saving a content change resubmits it; Delete button
- `orders/` — orders with farmer's products; a Message button beside each customer opens the conversation; search (customer, product, #ID), status filter, sort by date or total; an opened order and its items share one tinted block; Accept/Reject/Ship/Deliver state machine (Ship waits for a confirmed GCash payment); GCash chips and Payment received / Not received / Refund sent; the customer's GCash receipt screenshot when they sent one; an optional photo with the note for the customer (sent in Messages after the next update); the delivery town, address and a map link; CSV export
- `crops/` — Crop Monitor (search, filters by state and crop, sort): "Needs attention" (harvest window open, overdue, pest/weather/damage report in 14 days), growing plantings with a Growing / Ready to harvest / Overdue badge and progress to harvest, past seasons with expected vs actual yield; expected income from growing crops (estimate), per planting and in a summary card; the planting page has an Expected income card (own price and PSA farmgate price)
- `crops/new/` — record a planting (crop type, date, optional area, expected yield, linked listing); previews the harvest window
- `crops/[id]/` — planting detail: season bar (growing, then the harvest window, with today marked), record harvest (optionally adding to the linked listing's stock) or mark failed, Expenses (kind, amount, date spent, note; `PlantingExpense`), edit details/harvest window, crop log (type, date seen, note), delete
- `reports/` — the farmer's own Reports: My Sales (all time, year, month or a day; revenue, transactions, orders placed, completion rate, daily/monthly breakdown, own order record), Product Sales (per product and every sale line, CSV), Profit (sales minus recorded expenses, per crop and by kind), Crop Demand (`ForecastPanel` + `PlantNowList`), Market & Supply (what customers buy across the cooperative by crop, and the expected-harvest grid, both without names); print
- `messages/` — conversation inbox (`src/components/ConversationList.tsx`, shared with customers) with unread counts, a search over names and message text, and a delete button per conversation, plus a "MaVeFaCo notices" entry pinned first (can't be deleted); `/farmer/messages/notices` — one-way system notices (no reply); an open suspension notice links to the listing's edit page, and once resolved (`Notice.resolvedAt`/`resolution`: resubmitted, or removed by a delete or the 7-day cleanup) it shows that outcome instead; `/farmer/messages/[userId]` — message thread. Same two-pane `MessagesShell` as customers (list and notices left, thread or notices right)
- `profile/` — edit name/email; ID verification status and the camera capture flow (`components/idVerification/`); change password

### Customer Pages
- `/customer/orders` — full order lifecycle (cancel pending, confirm received)
- `/customer/profile` — edit name/email; change password; self-delete
- `/customer/messages` — inbox (search, delete); `/customer/messages/[userId]` — thread with farmer

### Product Approval System
- All products created with `approved: false`; must be verified farmer to list
- Unapproved products hidden from public pages
- Farmer content edits reset `approved: false`; stock-only changes do not
- Staff don't edit listings: they approve a pending one, or **suspend** one with reasons (`POST /api/admin/products/[id]/suspend`). Suspension hides it from customers (orders already placed continue), sends the farmer a `Notice` and an email linking to the edit page, and starts a 7-day clock. A content edit by the farmer resubmits it (back to pending; the notice is resolved). Staff can delete a suspended listing early; otherwise `/api/cron/purge-suspended-products` removes it after 7 days (archives it if it has history, waits if an order is in progress). Removal goes through `removeListing()` in `src/lib/productRemoval.ts`
- Only customers can place orders (`POST /api/orders` returns 403 for farmers and staff); staff don't see the storefront or a cart, farmers have no cart

### User Verification System
- `IdSubmission` — idType (one of `ID_TYPES` in `src/lib/idVerification.ts`, or `unspecified` for pre-2026-10-26 uploads), numberHash, numberLast4, front/back/selfie paths, captureMethod (camera/upload/legacy), status (pending/approved/rejected/replaced), rejectionReasons, rejectionNote, reviewedById, reviewedAt, imagesPurgedAt
- Farmer profile → "Verify my ID": choose the ID type, then front, back (not for a passport) and a selfie holding the ID through `IdCamera` (getUserMedia, ID-shaped frame, crop + resize + JPEG re-encode on the phone; blur and brightness checks in `src/lib/photoQuality.ts`). File upload appears only when no camera can be used, and is tagged for staff. `Permissions-Policy` allows `camera=(self)`.
- Staff → Users → Review: the three photos side by side, capture method, last 4 digits, other accounts with the same number, earlier rejections; Approve (verifies) or Reject with reasons — the farmer gets a notice and an email. "Mark verified in person" (`verifiedInPerson: true`) for IDs checked at the cooperative office; `verified: false` revokes.
- Verified status required before a farmer can list products

---

## API Routes

| Method | Route | Auth | Notes |
|--------|-------|------|-------|
| POST | `/api/auth/register` | public | role: farmer or customer only; `acceptTerms: true` required (18 or older, agrees to the Terms of Service and Privacy Policy), recorded as `User.termsAcceptedAt`; identical response for a duplicate email (anti-enumeration), sends verification email to that address |
| POST | `/api/auth/login` | public | checks suspended + email-verified; admin/manager branches into MFA (sets pending cookie, returns `mfaRequired`/`mfaSetupRequired`) instead of issuing the session cookie |
| POST | `/api/auth/logout` | authenticated | clears the session cookie, bumps `tokenVersion` |
| POST | `/api/auth/mfa/setup` | pending-MFA cookie | issues a TOTP secret + QR for first-time enrollment |
| POST | `/api/auth/mfa/confirm` | pending-MFA cookie | verifies the first code, enables TOTP, issues backup codes, completes login |
| POST | `/api/auth/mfa/verify` | pending-MFA cookie | verifies a TOTP code or backup code on subsequent logins, completes login |
| POST | `/api/auth/forgot-password` | public | rate-limited; identical generic response regardless of whether the email exists |
| POST | `/api/auth/reset-password` | public | validates hashed single-use token, bumps `tokenVersion` |
| GET | `/api/auth/verify-email` | public (token) | confirms `emailVerifiedAt` |
| POST | `/api/auth/resend-verification` | public | anti-enumeration, same pattern as forgot-password |
| GET | `/api/products` | public | `?categoryId=` `?farmerId=` `?search=` `?minPrice=` `?maxPrice=`; approved:true unless farmerId |
| POST | `/api/products` | farmer/admin/manager | farmer must be verified; optional `harvestedOn` (YYYY-MM-DD, not in the future; also set when a recorded harvest is added to the stock). It never sends a listing back for review. GET responses carry the farmer's email for staff only |
| GET | `/api/products/browse` | public | `?skip=` + the All Products filters; `{ products, total }`, 24 per page, newest first (id breaks ties); no farmer emails |
| GET | `/api/products/[id]` | public | unapproved: owner + admin/manager only |
| PATCH | `/api/products/[id]` | farmer(own) | content edits reset approval; on a suspended listing they resubmit it (suspension cleared, back to pending, audit `RESUBMIT_PRODUCT`) |
| DELETE | `/api/products/[id]` | farmer(own)/admin/manager | staff: suspended listings only (409 otherwise); blocked if active orders; archives when the product has history |
| GET | `/api/products/[id]/reviews` | public | all reviews for product |
| POST | `/api/products/[id]/reviews` | customer | must have delivered order with product; one per customer |
| DELETE | `/api/products/[id]/reviews/[reviewId]` | customer(own)/admin/manager | |
| GET | `/api/categories` | public | includes `_count.products` |
| POST | `/api/categories` | admin/manager | |
| DELETE | `/api/categories/[id]` | admin/manager | blocked if products exist |
| GET | `/api/admin/stats` | admin/manager | |
| GET | `/api/admin/users` | admin/manager | |
| PATCH | `/api/admin/users/[id]` | admin/manager | suspend, `verifiedInPerson: true`, `verified: false` (revoke), reset password/MFA |
| DELETE | `/api/admin/users/[id]` | admin only | blocked if active orders; also deletes their ID photos |
| GET | `/api/admin/users/[id]/id-submission` | admin/manager | a farmer's pending (else latest) ID submission with 5-minute signed photo URLs, same-number accounts, earlier rejections |
| POST | `/api/admin/id-submissions/[id]/review` | admin/manager | `{ decision: approve }` or `{ decision: reject, reasons[], note }`; pending only; notice + email; audit `APPROVE_ID` / `REJECT_ID` |
| GET | `/api/admin/orders` | admin/manager | all orders, each with its `farmer` (id, name, email) and `refundDueAt` |
| PATCH | `/api/admin/orders/[id]` | admin/manager | manager: state machine; admin: free override; the customer gets an "Order update" message (from the order's farmer, naming the cooperative) |
| GET | `/api/admin/products` | admin/manager | all products, no approval filter |
| PATCH | `/api/admin/products/[id]` | admin/manager | `{ approved: true }` only: approves a pending listing; 409 while suspended; audit logged |
| POST | `/api/admin/products/[id]/suspend` | admin/manager | `{ reasons[], note }`; hides the listing, sends the farmer a notice + email, audit `SUSPEND_PRODUCT` |
| GET | `/api/admin/farmer-stats` | admin/manager | per-farmer metrics |
| GET | `/api/admin/audit-logs` | admin | |
| GET | `/api/admin/reports` | admin/manager | aggregated sales/crop/user/farmer data; `?period=2026`, `2026-11` or `2026-11-05` limits order figures to that year/month/day (Philippine time, `src/lib/period.ts`); summary has transactions (delivered), orders placed, farmers' recorded expenses and profit; `salesByDay` when a month or day is chosen; returns `period` and `orderMonths` |
| GET | `/api/admin/reports/purchases` | admin/manager | `?period=` (required): every item bought in that year/month/day, one row each, names only (Reports → "Purchases, <period>" CSV) |
| GET | `/api/admin/site-content` | admin | all key-value site content |
| PUT | `/api/admin/site-content` | admin | upsert multiple keys |
| GET | `/api/admin/faqs` | admin | all FAQs |
| PUT | `/api/admin/faqs/order` | admin | `{ ids }` — every FAQ id in the new order; 409 if the set changed meanwhile; audit `REORDER_FAQS` |
| PUT | `/api/admin/banners/order` | admin | same for banners; audit `REORDER_BANNERS` |
| POST | `/api/admin/faqs` | admin | create FAQ |
| DELETE | `/api/admin/faqs/[id]` | admin | |
| GET | `/api/admin/banners` | admin | all banners (active + inactive) |
| GET | `/api/banners` | public | active banners only, ordered by displayOrder |
| POST | `/api/banners` | admin | create banner |
| PUT | `/api/banners/[id]` | admin | toggle active, edit |
| DELETE | `/api/banners/[id]` | admin | |
| GET | `/api/site-content` | public | all SiteContent + FAQs |
| GET | `/api/announcements` | public | announcements with author, filtered by audience: staff see all, farmers everyone + farmers, everyone else everyone + customers |
| POST | `/api/announcements` | admin/manager | create announcement (`audience` defaults to everyone) |
| PATCH | `/api/announcements/[id]` | admin/manager | `{ pinned }`: pin (shown first to its audience) or unpin; audited PIN_/UNPIN_ANNOUNCEMENT |
| DELETE | `/api/announcements/[id]` | admin/manager | |
| POST | `/api/orders` | customer | validates stock, approved, same-farmer, and for delivery the farmer's `deliveryMinimum` in pesos ("Mario Santos delivers orders of ₱300.00 or more. Add ₱140.00 more, or choose Pickup.", `src/lib/deliveryMinimum.ts`); pickup has no minimum; `$transaction`; 403 for farmers and staff |
| GET | `/api/notices` | authenticated | own system notices, newest first |
| POST | `/api/notices/read` | authenticated | marks own notices read |
| GET | `/api/nav-badges` | authenticated | badge counts by path: farmer (unread messages + notices, new orders, suspended listings, plantings to harvest, ID not submitted), staff (listings to review, IDs to verify, GCash refunds due), customer (orders updated since last seen, unread messages; shown in the navbar account menu) |
| GET | `/api/customer/orders` | authenticated | caller's own orders, each with `updated` (changed by the farmer or staff since last seen) |
| POST | `/api/customer/orders/seen` | customer | marks updated orders seen (clears the My Orders badge) |
| PATCH | `/api/customer/orders/[id]` | authenticated | pending→cancelled (stock restore; a GCash payment entered becomes refund_due); shipped→delivered |
| POST | `/api/customer/orders/[id]/payment` | order's customer | GCash reference (13 digits, unique) + payer name/number → submitted; JSON, or form data with an optional `receipt` screenshot (PNG/JPEG/WEBP ≤ 4 MB, private bucket; returns `receiptUrl`) |
| GET | `/api/farmer/orders` | farmer | orders with farmer's products; `receiptUrl` (signed link to the customer's GCash receipt screenshot, if any); `refundTo` (customer's GCash name/number and private QR link) only while a refund is due |
| GET | `/api/farmer/overview` | farmer | the Overview page's figures: what needs attention (counts), this month's / last month's / today's sales, this month's expenses and profit, expected income, 5 newest active orders, growing plantings due within 14 days, own problem reports in 14 days, listings on sale and this month's best seller |
| GET | `/api/farmer/reports` | farmer | `?period=` year, month or day: own revenue, transactions, orders placed, expenses, profit; by month/day; orders by status; per product; every sale line; profit per crop; expenses by kind |
| GET | `/api/farmer/reports/market` | farmer | `?period=`: quantity bought per crop across the cooperative (delivered orders) and the expected-harvest grid, with no farmer, customer, listing or revenue |
| PATCH | `/api/farmer/orders/[id]` | farmer | state machine + stock restore on cancel; GCash orders ship only once paid; optional `note` (≤300); sends the customer an "Order update" message (`src/lib/orderUpdates.ts`) |
| PUT | `/api/farmer/orders/[id]/expected` | order's farmer | `{ date: "YYYY-MM-DD" \| null, note? }`: the day the farmer expects the order ready for pickup or delivered; pending or confirmed only; today to 60 days ahead (Philippine date); sends the customer an "Order update" (none if unchanged); audit `SET_ORDER_EXPECTED_DATE` |
| POST | `/api/farmer/orders/[id]/payment` | order's farmer | confirm / reject / refunded (`src/lib/payment.ts`); optional `note`; sends the customer an "Order update" message |
| GET | `/api/orders/options?farmerId=` | authenticated | `{ gcash }`: whether checkout can offer GCash |
| GET | `/api/market/reference?cropTypeId=` | admin, manager, farmer | latest PSA farmgate price for a crop in Albay and Bicol (Add/Edit Product) |
| GET | `/api/market/history?cropTypeId=` | admin, manager, farmer | a crop's last 60 months of PSA farmgate prices and 24 quarters of production, in the areas its forecasts use (Market forecast graph) |
| PATCH | `/api/admin/products/[id]/crop` | admin, manager | link a listing to a crop or mark it not a farm crop; no re-review; audit `LINK_PRODUCT_CROP` |
| POST | `/api/admin/market/psa` | admin, manager | fetch PSA figures now and recompute the forecasts (3 an hour; audit `SYNC_PSA_MARKET`) |
| GET | `/api/cron/psa-market` | Vercel Cron (CRON_SECRET) | weekly, Monday 04:00 UTC: copy PSA farmgate prices, production (Albay, Bicol, Philippines, from 2016) and national consumption (`src/lib/psa.ts`), then recompute the crop forecasts (`src/lib/forecastJob.ts`) |
| GET | `/api/market` | admin, manager, farmer | market signals per crop (`src/lib/market.ts`, `src/lib/marketQuery.ts`): last-8-week demand vs next-8-week planned supply, signal, rising demand, selling price by month, alerts, suggested crops; totals only |
| PUT/DELETE | `/api/users/me/gcash` | farmer, customer | GCash name/number (+ QR for farmers) |
| PUT | `/api/users/me/farm` | farmer | `{ location, about }` (≤100 / ≤500, empty clears): shown on `/sellers` |
| PUT/DELETE | `/api/users/me/location` | customer | delivery pin + address; server works out the delivery-area town (`src/lib/deliveryArea.ts`) |
| GET | `/api/farmer/plantings` | farmer | own plantings with computed attention/progress, the latest pest/weather/damage report and an income estimate (`income`; every planting response carries it) |
| POST | `/api/farmer/plantings` | farmer | record a planting; harvest window from the crop type |
| GET | `/api/farmer/plantings/[id]` | farmer | one planting + its log and expenses |
| PATCH | `/api/farmer/plantings/[id]` | farmer | details, harvest window (a new planting date shifts it), linked listing, status failed/growing; conditional on `updatedAt` |
| DELETE | `/api/farmer/plantings/[id]` | farmer | with its log |
| POST | `/api/farmer/plantings/[id]/harvest` | farmer | growing → harvested once (conditional update), optional `addToStock` to the linked listing in the same transaction |
| POST | `/api/farmer/plantings/[id]/logs` | farmer | entry: type, note, observedOn |
| DELETE | `/api/farmer/plantings/[id]/logs/[logId]` | farmer | |
| POST | `/api/farmer/plantings/[id]/expenses` | farmer | expense: category, amount (₱, ≤ 2 decimals), spentOn (not in the future), note? |
| DELETE | `/api/farmer/plantings/[id]/expenses/[expenseId]` | farmer | own expenses only |
| GET | `/api/farmer/advisory` | farmer | last 30 days of pest/weather/damage reports from all farmers, grouped by crop and kind of problem (farm counts, no names) |
| GET | `/api/crop-types` | farmer/manager/admin | crop list |
| POST | `/api/crop-types` · PUT/DELETE `/api/crop-types/[id]` | admin/manager | manage crop types; audit `CREATE/UPDATE/DELETE_CROP_TYPE` |
| GET | `/api/admin/supply` | admin/manager | expected kg per crop per week (8 weeks), possible-oversupply flags, overdue plantings |
| GET | `/api/admin/advisory` | admin/manager | the community advisory (same data as `/api/farmer/advisory`, via `recentAdvisory()` in `src/lib/advisoryQuery.ts`) |
| GET | `/api/admin/advisory/report` | admin/manager | the latest AI crop report (with how many reports came in since) and whether the AI is set up |
| POST | `/api/admin/advisory/report` | admin/manager | ask Gemini for a new report from the last 30 days of crop logs; 1 per minute; saved and audited (`GENERATE_AI_REPORT`) |
| GET | `/api/messages` | authenticated | conversation list with unread counts, newest first; leaves out messages from before the caller removed a conversation; `?q=` matches names and any message text (each result says which message matched) |
| GET | `/api/messages/[userId]` | authenticated | message thread (photos as 1-hour signed `imageUrl`); marks received as read |
| POST | `/api/messages/[userId]` | customer/farmer | send message; only between a customer and a farmer (403 otherwise; `src/lib/messaging.ts`); 120/hour per sender |
| POST | `/api/messages/[userId]/image` | customer/farmer | send a photo (form `file` PNG/JPEG/WEBP ≤4 MB, optional `caption`), stored in the private `private-images` bucket (`src/lib/privateImages.ts`, bucket created on first use); 30/hour |
| POST/DELETE | `/api/users/me/gcash-qr` | customer | a customer's own GCash QR (private), shown only to a farmer owing them a refund; 10 uploads/hour |
| DELETE | `/api/messages/[userId]` | authenticated | remove the conversation from the caller's list only (the other side keeps it; a newer message brings it back); marks its unread messages read |
| GET | `/api/live` | public | short hash of counts and latest ids/times of what the caller can see; open pages poll it to know when to re-load |
| GET | `/api/users/me` | authenticated | |
| PATCH | `/api/users/me` | authenticated | name/email/password change. Email change requires the current password and only starts a request: a link goes to the new address, a notice to the current one |
| POST | `/api/auth/confirm-email-change` | public (token) | applies a requested email change, logs out every session, notifies the previous address |
| POST | `/api/csp-report` | public (browsers) | receives Content-Security-Policy violation reports and logs a one-line summary; rate-limited, stores nothing |
| DELETE | `/api/users/me` | authenticated (customer/farmer only) | self-service account deletion, password-gated, blocked while an active order exists |
| POST | `/api/users/me/id-submission` | farmer (unverified) | multipart: idType, idNumber, captureMethod, front, back, selfie (≤1.5 MB each, ≥480 px); replaces a pending one |
| DELETE | `/api/users/me/id-submission` | farmer | withdraws a pending submission once its photos are deleted |
| POST | `/api/upload` | authenticated | shared image-upload endpoint (magic-byte sniffed, rate-limited) |
| GET | `/api/cron/purge-id-images` | `CRON_SECRET` header | daily Vercel Cron job; deletes ID photos 30 days after review (replaced ones at once) |
| GET | `/api/cron/purge-suspended-products` | `CRON_SECRET` header | daily Vercel Cron job; removes listings suspended over 7 days ago and not resubmitted (archives if they have history, skips if an order is in progress) |

---

## Key Implementation Details

### `getActiveAuthUser` (async, `/lib/getActiveAuthUser.ts`)
Verifies the JWT (from the `httpOnly` cookie, via `getAuthUser`) then checks the DB for `suspended: true` and a stale `tokenVersion`. Returns `null` if suspended, revoked, or not found. Used in essentially every authenticated API route.

### Expected income and the forecast
Every planting response carries `income` (`withIncome()` in `src/lib/incomeQuery.ts`, pure logic in `src/lib/income.ts`): the expected yield (or the actual yield once harvested) in kg times (a) the farmer's own price per kilo — the linked listing if it is for the same crop or has none, else their most recently updated live kilo listing of that crop — and (b) the latest PSA farmgate price for Albay, else Bicol. Listings sold by other units are ignored. Failed plantings and plantings without a yield get `null`. Totals use the own price when known, else PSA's, and count growing plantings only. It is an estimate and says so on screen.

Weather: `src/lib/weather.ts` builds the Open-Meteo request (current conditions + 7 daily days, Asia/Manila), parses it and names rainy days (chance ≥ 60% or ≥ 20 mm; heavy ≥ 20 mm). `useWeather()` shares one browser request between the widget and the forecast for 10 minutes.

### Revenue counting
Only `status: 'delivered'` orders count as revenue — in stats API, farmer-stats API, and farmer overview page. The same delivered orders are the **transactions**; "orders placed" counts every order, cancelled included. Profit = revenue minus `PlantingExpense` amounts (by `spentOn` date, matched to the period by Philippine day).

### Money as Decimal
`Product.price`, `Order.totalAmount`, and `OrderItem.price` are all `Decimal(10,2)` in Postgres (migrated from `Float` on 2026-09-14) — no floating-point rounding risk on money math.

### Stock management
- Decremented atomically in `POST /api/orders` transaction
- Restored in `$transaction` when any order is cancelled (customer, farmer, or admin)

### Prisma client regeneration
After every `prisma migrate dev`, run `prisma generate` separately. The generated client at `generated/prisma` is what the app imports — it does NOT auto-update from migrations alone.

### Messaging (polling, not WebSocket)
`MessageThread` component polls `/api/messages/[userId]` every 8 seconds via `setInterval`. Not real-time but functional for a capstone. A thread opens at the earliest message that was unread (under a "New messages" line), or at the latest; new messages scroll into view only while the reader is at the bottom. Fetching a thread marks its incoming messages read, so nothing else should fetch it before `MessageThread` does (the conversation pages take the other person's name from it via `onOtherName`).

### Live updates
`LiveUpdatesProvider` (`src/contexts/LiveUpdatesContext.tsx`, in `Providers`) checks `GET /api/live` when the server signals a change, on returning to the tab, and on a backup timer. Signals: every Prisma write (a client extension in `src/lib/prisma.ts`) calls `signalChange()` (`src/lib/liveSignal.ts`), which after the response sends one empty `change` broadcast on the Supabase Realtime channel `live`; writes close together share one. Pages subscribe with `@supabase/realtime-js` using `SUPABASE_ANON_KEY`, which `/api/live` hands out as `realtime`. The broadcast carries no data and anyone could send one, so it only triggers the normal permission-checked check, at most one per 2 s. Backup timer: 60 s while subscribed, 15 s without Realtime. When the hash changes it calls `router.refresh()` (server-rendered pages re-render in place), bumps `useLiveVersion()` (client pages list it in the dependencies of the effect that loads their data, so they re-fetch) and re-counts sidebar badges. Leave it out of pages built around an edit form, or a refresh could overwrite what's being typed. A new kind of data a page should follow needs a term in the hash in `src/app/api/live/route.ts`.

### Units and quantities
`src/lib/units.ts` holds the selling units (`UNITS`, the farmer form's list) and the rules: kg and liter sell in steps of 0.25, everything else in whole numbers (`unitStep`). `POST /api/orders` refuses other amounts; counted units need whole-number stock on create, edit and harvest-to-stock (`stockError`). The product page and cart snap to steps and cap at `maxBuyable(stock)`. `minBuyable` (one step) is the floor the dialog and cart use (`snapQuantity(value, stock, unit)`). The minimum for delivery is in pesos, per farmer (Farm profile), not per listing.

### Weather widget
`WeatherWidget` calls Open-Meteo API client-side for Tabaco City (lat=13.3594, lon=123.7331). No API key required. Shown on farmer overview page.

### Community advisory
`/api/farmer/advisory` groups crop logs of type `pest_disease`, `weather_impact`, or `damage` observed in the last 30 days (all farmers) by crop type and log type (`groupAdvisory()` in `src/lib/advisory.ts`): distinct farms, reports, latest date and the 5 newest notes — never the farmer or their listing. Top 5 groups on the farmer overview; all on `/farmer/advisory`.

### Coming soon
`withComingSoon()` (`src/lib/comingSoon.ts`) adds `comingSoon: { harvestStart, harvestEnd } | null` to storefront products: an out-of-stock listing gets the window of its earliest growing linked planting whose window hasn't closed. Used by the home page, `/products`, `/products/[id]` and `/sellers/[id]`; `ProductCard` shows a "Coming Soon" badge and the expected dates instead of "Out of Stock".

### Crop monitoring
A `Planting` is one season of one crop. Its harvest window is copied from the `CropType` when recorded and is then the farmer's to adjust; the "needs attention" flag and progress are computed per request in `src/lib/planting.ts` (`serializePlanting`), not stored. All planting dates are calendar dates in Philippine time (`todayPH()`), passed as `YYYY-MM-DD`. `expectedSupply()` spreads each growing planting's expected yield evenly over the remaining days of its window and sums by crop and Monday-to-Sunday week; `CLASH_FARMS` (3) farms in one week flags possible oversupply. Crop growing times are approximate seed values staff can correct on Dashboard → Crop Types.

### Cart isolation
`CartContext` uses `cart_${user.id}` as localStorage key. Waits for `authLoading` before loading cart to avoid guest-cart flash.

### Server-rendered session
The root layout calls `getSessionUser()` (`src/lib/serverSession.ts`: session cookie → same checks as `getActiveAuthUser`, memoized per request) and passes the user to `AuthContext` as `initialUser`, so the first paint already shows the right navbar. Role-only pages redirect on the server with `redirectRoles()` (home for farmers/staff, storefront for staff, cart and `/customer/*` for farmers/staff, login/register for anyone signed in). Don't add client-side role redirects; they show the wrong page first.

### Dialogs
Use `useDialog()` (`src/contexts/DialogContext.tsx`) — `confirm({ title, message, confirmLabel, tone: 'danger' })` resolves true/false, `alert({...})` shows one OK button. Never the browser's `confirm()`/`alert()`.

### Sidebar badges
`GET /api/nav-badges` returns counts keyed by sidebar path for the caller's role; `useNavBadges()`/`NavBadge` (`src/components/NavBadge.tsx`) poll it every 30s and on navigation. Call `refreshNavBadges()` after an action that clears a badge.

### Display order (FAQs, banners)
The admin moves an item up or down; the page swaps it optimistically and sends every id in the new order to `PUT /api/admin/{faqs,banners}/order`. `saveOrder()` (`src/lib/reorder.ts`) renumbers them 1…n in one transaction and throws `ReorderConflict` (409) if the ids don't match the table, so a concurrent add or delete can't be lost. New items get `nextDisplayOrder()`. Lists sort by `displayOrder`, then `id`.

### In-person verification
`PATCH /api/admin/users/[id]` with `verifiedInPerson: true` also approves the farmer's pending `IdSubmission` in the same transaction, so the ID-review badge clears.

### Home page shelves and harvest board
`getShelves()` in `src/app/page.tsx` returns each category with approved, unarchived products (fullest first) and its 10 newest. `ProductShelf` is a scroll-snap row: phones swipe, wider screens get arrow buttons that hide when nothing scrolls, and a "+N" tile links to the category. `HarvestBoard` has a `look="glass"` variant used over the hero photo from the `xl` breakpoint (33% soil tint, blur, compact rows) and `rows` to cap the crops listed.

### Layout / scroll architecture
- Navbar: `sticky top-0 z-50 h-14`; gains `shadow-xl` on scroll
- Root layout: `body` is `h-full flex flex-col`; `main` is `flex-1 min-h-0 overflow-y-auto`
- Dashboard + Farmer layouts: `flex h-full overflow-hidden` — sidebar and content scroll independently

### Automated tests

**End-to-end:** `npm run test:e2e` builds the site and runs Playwright (`e2e/*.e2e.ts`, `playwright.config.ts`) against `next start` on port 3200 with its own database `<name>_e2e_test`, created, migrated, emptied and seeded by `e2e/globalSetup.ts` (two farmers, one with GCash; a customer; a manager; two products). Staff pages are reached with `signInStaff()` (`e2e/helpers.ts`), which sets a session cookie signed with `JWT_SECRET` instead of going through the authenticator code. It uses the installed Chrome (`channel: "chrome"`) and blanks the email, Supabase and Gemini keys so nothing leaves the machine.

**Admin parity:** `src/app/api/adminParity.int.test.ts` calls every staff route (stats, orders, products, suspension, crop links, supply, advisory, AI report, reports, users, Market, PSA update, crop types, categories, announcements, badges) as a manager and as an admin and fails if an admin is ever refused something a manager may do; it also checks audit logs stay admin-only. Keep new staff routes in it.

**Demand forecast (Plan A, SOP 4):** `src/lib/forecast.ts` is pure (Holt-Winters with damped trend, grid-searched weights; seasonal naive; MAPE on the last season held back; `recentRun()` fills gaps of up to 2 periods). `src/lib/forecastJob.ts` reads every `MarketPrice`/`MarketProduction` row, picks the area per crop (Albay, Bicol, Philippines) and replaces all `CropForecast` rows in one transaction; series `price`, `production` and `demand` (estimated monthly demand from `src/lib/monthlyDemand.ts`, forecast 12 months past the current month in the production forecast's area: a year's demand, PSA consumption per person x census population, spread over its months by that year's share of national production, each PSA quarter spread over its three months along a line between neighbouring quarters keeping its total; years without a full national year borrow the last 5 complete years' pattern). The demand forecast's tested error is against the estimate, not measured demand: no record of local monthly demand exists. Unit tests include a real PSA series (ampalaya, Albay) checked against an independent Python run; `forecastJob.int.test.ts` covers the area fallback, gaps, horizons and replacement. `GET /api/market` (`loadMarket()`) adds per crop `forecast` (stored price and production forecasts; the 5-year seasonal price pattern in the forecast's area, computed in SQL; estimated yearly demand from `src/lib/demandEstimate.ts`: PSA consumption per person x census population, years after PSA's last projected along a 5-year straight line kept within 25% of the last figure; the monthly supply, the production forecast's quarters spread over months, and `gaps`, each forecast month's estimated demand against that supply) and `plantNow` (`src/lib/plantNow.ts`: crops with a growing time and a price forecast reaching their harvest month, scored by the harvest month's seasonal price, or the forecast when there is no pattern, the harvest month's demand-supply gap, the cooperative's own signal, members' plantings already due then and the planting months; each with plain-language reasons). Tests: `demandEstimate.test.ts`, `monthlyDemand.test.ts`, `plantNow.test.ts`, `marketForecast.int.test.ts`. `GET /api/market/history` also returns the monthly demand estimate and the area's monthly production for the last 60 months. Screens (`src/components/market/`): `PlantNowList` (What to plant now, top 6 then all, with a Good / Fair / Better to wait label carrying an icon), `ForecastPanel` (crop picker defaulting to the top pick; Monthly demand tab, the default: `ForecastChart` in tonnes, 5 years of estimated demand solid, forecast dashed with its 80% range, the area's production as a green line (dashed when forecast), a Now line, crosshair tooltip, opens scrolled to the forecast on phones; the months the area is expected to grow less than it eats; accuracy line; month-by-month table of demand, range, production and short/extra; how the estimate is made. Price tab: the same chart in pesos per kg), the farmer overview's Market card (top 3 to plant) and the New Planting hint (If planted today). Chart colours are the Market charts' validated palette.

**Rate limiting:** `src/lib/rateLimit.ts` upserts a fixed-window counter in the `RateLimit` table with raw SQL (so it skips the live-update write hook), shared by every instance; expired rows are cleared now and then; if the database is unreachable it falls back to the old in-memory count. `rateLimit()` is async.

Vitest (`npm test`, or `npm run test:watch`) covers `src/validators/` (auth/order/helpers schemas) and the security-critical parts of `src/lib/` (`getJwtSecret`/`verifyToken`, `authorize`, `isSafeUrl`). `npm run test:integration` (`vitest.integration.config.mts`) calls route handlers directly against a real Postgres database — `<DATABASE_URL db name>_test` on localhost by default, or `TEST_DATABASE_URL`. It refuses any database that isn't on localhost with a name ending in `_test`, creates the database and runs `prisma migrate deploy` on first run, and truncates every table before each test. Test files are `*.int.test.ts` next to the route; helpers (users, products, signed session cookies) are in `src/test-utils/integration/`. Coverage so far: checkout (`POST /api/orders`), the three order-status routes (customer, farmer, admin/manager), admin user management, login/logout plus the full MFA flow (setup, confirm, verify, backup codes, pending-token scoping, rate limits), products (create, listing visibility, edit/re-approval, delete, admin approval), listing suspension (notices, email, resubmission, early delete, the 7-day cron, notice resolution), crop monitoring (plantings, harvest race, logs, crop types, supply), reviews, messages, notices, sidebar badges, and the server-side session check (`serverSession.int.test.ts`).

**MFA secret encryption key:** `src/lib/totpCrypto.ts` encrypts with `TOTP_ENCRYPTION_KEY` and decrypts by trying it, then `TOTP_ENCRYPTION_KEY_PREVIOUS`, then the legacy `JWT_SECRET`-derived key; a secret found under an older key is re-encrypted on the user's next successful TOTP login. `/api/auth/mfa/verify` still accepts backup codes when a secret can't be decrypted. (Before this, rotating `JWT_SECRET` would have locked out every admin and manager.)

**ID-image deletion:** all deletes go through `deleteIdImage()`/`deleteIdImages()` in `src/lib/idImageStorage.ts`, which report success only when Supabase confirms. Callers keep the database paths on failure: the purge cron retries next run (and answers 500), withdrawing returns 502, a replaced submission keeps its paths (status `replaced`) until the cron deletes them, a failed submission deletes what it uploaded, and account deletion is refused until every photo is gone.

**Preview builds don't migrate:** `npm run build` runs `scripts/migrate.mjs`, which skips `prisma migrate deploy` when `VERCEL_ENV=preview`.

**Email changes are confirmed by the new address:** `PATCH /api/users/me` stores an `EmailChangeToken` (hashed, 24h, single-use, latest request only) instead of changing `User.email`, and emails the current address that a change was requested. `/confirm-email-change` → `POST /api/auth/confirm-email-change` switches the email, sets `emailVerifiedAt`, bumps `tokenVersion`, and notifies the previous address.

**Email templates escape their values:** every `sendEmail` body is built with the `emailHtml` tagged template (`src/lib/email.ts`), which HTML-escapes each interpolated value. Use it for any new email. `sendEmail` then wraps the body in `emailLayout()`: the logo (`public/email/logo.png`, a 480×159 PNG of `logo.svg`, loaded from the production URL because email clients block SVG and Preview sits behind Vercel sign-in), the cooperative's name, and a footer; tables and inline styles only.

**Content-Security-Policy (enforced):** `src/proxy.ts` generates a nonce per page request and sends the policy from `src/lib/csp.ts`: scripts only with that nonce (`'strict-dynamic'`), styles `'unsafe-inline'`, images from https/data, `connect-src` self plus `api.open-meteo.com`, framing denied, reports to `/api/csp-report`. Next.js stamps the nonce on its own scripts while rendering, which is why the root layout awaits `connection()` and **every page renders per request** (no static pages or ISR). Adding a third-party script means passing it the nonce (`(await headers()).get('x-nonce')`) and, if it fetches from another origin, extending `connect-src`.

**Input limits:** maximum lengths for every free-text field live in `src/validators/limits.ts`; use `MAX` and `tooLong()` for new fields.

**Audit log:** `logAudit()` (`src/lib/audit.ts`) records staff changes; product, order, user, and content (categories, announcements, banners, FAQs, site content) changes are all audited. `GET /api/admin/audit-logs` returns 100 entries per page, newest first; pass `?before=<id>` for older ones.

**Account deletion anonymizes:** `deleteUserAccount()` (`src/lib/deleteAccount.ts`) no longer deletes the User row. It scrubs name, email (to `deleted-user-<id>@deleted.invalid`, freeing the real address), password, MFA and ID image; deletes the user's own reviews, messages, tokens and backup codes; archives a farmer's products; and sets `User.deletedAt`. Orders, order items, audit-log entries and announcements are kept, shown under "Deleted user". Staff lists, stats, farmer stats, reports, the seller page and messaging skip deleted accounts, and the admin user routes return 404 for them. Still blocked by active orders.

**Product archiving:** `DELETE /api/products/[id]` hard-deletes a product with no history, but once anything references it (order items, reviews) it sets `Product.archivedAt` instead. Archived products are filtered out of every live surface — storefront pages, `/api/products` (public and `?farmerId`), `/api/products/[id]`, checkout, the farmer crop monitor, and the staff product list, approval route and stats — while order history and revenue reports keep them. Any new product query on a live surface needs `archivedAt: null`. Staff can see archived products (`GET /api/admin/products?archived=1`, the "Archived" status filter on the dashboard Products page) and restore them (`POST /api/admin/products/[id]/restore`, audit `RESTORE_PRODUCT`); a restored product keeps the approval status it had when archived. Race tests use `withRowLocked()` to force two requests to genuinely overlap rather than hoping they do.

---

## Known Technical Debt

| Issue | Severity | Notes |
|-------|----------|-------|
| Every page renders per request | Low | Accepted trade-off of the nonce-based CSP: no static pages, ISR or CDN page caching. Fine at current traffic |
| 16 moderate `npm audit` findings in dev tooling | Low | `minimatch` (ReDoS) inside ESLint/typescript-eslint, dev only: `npm audit --omit=dev` reports 0 (2026-10-31). CI blocks only critical. Don't run `npm audit fix --force`; wait for the upstream bumps through Dependabot |
| Temporary hero photo | Low | Third-party CC BY-SA 4.0 image with a required on-page credit; to be replaced by the cooperative's own photos |
| Product images orphaned by edits aren't cleaned up | Low | Replaced product photos stay in the public bucket |
| Messaging is polling, not WebSocket | Low | 8s interval; acceptable for the cooperative's use |
| A resubmitted listing keeps no record of its previous details | Low | The audit log records the suspension and resubmission (who, when) and the notice keeps the reasons, but not the before/after values |
| End-to-end tests cover a few flows | Low | `npm run test:e2e` (Playwright, 30 tests) covers browsing, the Buy Now dialog, a product's harvest date, the farmer's delivery minimum in the cart, the crop planting calendar (Crop Types, Market, recording a planting), the Farmers page and farmers being sent away from store pages, the GCash order from payment to shipping (with the farmer's expected date) and Order Received, with the customer's update messages and badges, the receipt and who may open it, the delivery area, the Add Product crop guess, and staff Crop Types, Products (icons, crop linking) and the Market pages, with What to plant now and a crop's monthly demand and price forecast graphs; photos in Messages need Supabase storage and are covered by integration tests only |

Every finding from `SECURITY_REVIEW.md` (through 2026-09-08), the 10-item gap list, and the 2026-10-03 whole-project review (`PROJECT_REVIEW.md`) is fixed. L4 (per-instance rate limiting) was fixed on 2026-11-07 by counting in Postgres (`RateLimit` table, `src/lib/rateLimit.ts`) instead of adding Upstash.

---

## Not Yet Built / Out of Scope

See [`SCOPE_AND_DELIMITATIONS.md`](SCOPE_AND_DELIMITATIONS.md) for every use-case item marked implemented, partial or not implemented, and the system's delimitations. The largest areas not built: online payments, market intelligence (prices, forecasts, recommendations), manager planning tools, and convenience features such as favorites, invoices, notifications settings and translation.

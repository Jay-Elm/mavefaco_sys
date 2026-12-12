# Scope and Delimitations

**System:** Market-Driven Crop Monitoring and E-Marketplace System for the Mayon Vegetable Farmers Agriculture Cooperative (MaVeFaCo)
**As of:** 2026-10-26 · checked against the code on `master`, including the crop monitoring redesign, grouped advisory and "coming soon" listings of 2026-10-26 and the stronger ID verification of 2026-10-26 · deployed at https://mavefaco-sys.vercel.app

This document states what the system covers (**scope**) and the boundaries it deliberately stays within (**delimitations**). The scope is measured against the four use-case documents written at the start of the project — [`ADMIN_USE_CASE.md`](ADMIN_USE_CASE.md), [`MANAGER_USE_CASE.md`](MANAGER_USE_CASE.md), [`FARMER_USE_CASE.md`](FARMER_USE_CASE.md) and [`CUSTOMER_USE_CASE.md`](CUSTOMER_USE_CASE.md) — which describe the full long-term vision. The implemented system covers the core marketplace workflow end to end; the remaining items are documented below as outside the current scope.

## Contents

1. [Summary](#1-summary)
2. [Scope by role](#2-scope-by-role)
3. [Delimitations](#3-delimitations)
4. [Outside the current scope](#4-outside-the-current-scope)
5. [Thesis text](#5-thesis-text) — sections 1–4 as prose for Chapter 1 of the IMRAD paper

**Status key:** **Implemented** — available in the system. **Partial** — the need is met in a narrower form than the use case describes (the note says how). **Not implemented** — outside the current scope.

---

## 1. Summary

| Role | Use-case items | Implemented | Partial | Not implemented |
|---|---|---|---|---|
| Customer | 32 | 23 | 3 | 6 |
| Farmer | 51 | 38 | 8 | 5 |
| Manager | 17 | 9 | 6 | 2 |
| Administrator | 29 | 21 | 4 | 4 |
| **Total** | **129** | **91** | **21** | **17** |

The system fully supports the cooperative's core workflow: farmers list produce, staff review it, customers buy it, farmers and staff fulfil orders, and staff monitor the cooperative through reports and an audit log. The 17 items outside the scope fall into seven areas (see [section 4](#4-outside-the-current-scope)): payments, market intelligence, planning, customer convenience, farmer convenience, administration and localization.

## 2. Scope by role

The system has four roles, from most to least privileged: Administrator, Manager, Farmer and Customer. Administrators and managers ("staff") must sign in with two-factor authentication.

### 2.1 Customer

| Use-case item | Status | How it is covered |
|---|---|---|
| **Account management** | | |
| Register | Implemented | Self-service sign-up with email verification; the person confirms they are 18 or older and agrees to the Terms of Service and Privacy Policy (`/terms`, `/privacy`) |
| Login | Implemented | |
| Logout | Implemented | Ends every session for the account |
| Reset password | Implemented | Emailed single-use link, valid 30 minutes |
| Update profile | Implemented | Name, password, and email (the current address is shown partly hidden; the new address must confirm the change) |
| **Marketplace** | | |
| Browse products | Implemented | Only staff-approved, non-archived products are shown |
| Search products | Implemented | By product name |
| Filter by crop type | Implemented | By category |
| Filter by price | Implemented | Minimum and maximum price |
| View seller details | Implemented | A Farmers page lists every farmer, searchable by name, farm location or crop; each farmer's page shows where the farm is and a short note about it (both written by the farmer), the crops they list or grow, their products (with the same search, category, price and card-size controls as All Products, a page at a time) and ratings |
| View product photos | Implemented | One photo per product |
| Compare products | Not implemented | |
| **Ordering** | | |
| Add to cart | Implemented | Products from several farmers can wait in the cart at once, one tab per farmer ("Cart 1 · farmer"), each checked out as its own order; kept in that browser |
| Place order | Implemented | Stock is checked and reserved at checkout |
| Reserve products | Not implemented | No pre-orders for products not yet in stock |
| Cancel order | Implemented | While the order is still pending; stock is returned |
| Modify quantity | Implemented | In the cart, before checkout |
| Choose payment method | Implemented | Cash (on delivery or at pickup), or GCash paid straight to the farmer's own GCash; GCash is unavailable when the farmer hasn't set it up. See [delimitations](#32-transactions-and-payments) |
| Choose pickup/delivery | Implemented | Delivery to a spot pinned on a map (or found with the phone's location), only within Tabaco City and its four bordering towns (Malinao, Malilipot, Ligao City and Oas) |
| **Tracking** | | |
| View order history | Implemented | |
| Track order status | Implemented | Pending → confirmed → shipped → delivered (or cancelled), with the day the farmer expects the order to be ready or to arrive, when they give one |
| Confirm received order | Implemented | An Order Received button on every shipped (or, for pickup, ready) order in My Orders marks it delivered (picked up); each order also has a printable receipt |
| **Communication** | | |
| Chat with farmer | Implemented | In-app messages and photos (e.g. a GCash QR code) with unread counts; conversations can be searched by name or message text, and removed from the customer's own list |
| Ask product questions | Implemented | "Message farmer" from the product page |
| Receive notifications | Partial | Every order status or payment change sends an automatic "Order update" message (with the farmer's optional note) in the chat with the order's farmer, and red badges on My Orders and Messages; emails for account and security events; no email, SMS or push for orders, and no settings |
| **Feedback** | | |
| Rate seller | Partial | The seller page shows the average of the farmer's product ratings; sellers aren't rated directly |
| Leave review | Implemented | One review per product, only after a delivered order |
| Report problem | Not implemented | |
| **Minor actions** | | |
| Save favorite sellers | Not implemented | |
| Reorder previous purchase | Not implemented | |
| Download invoice | Not implemented | |
| Share product link | Partial | Every product has a stable URL; no share button |

### 2.2 Farmer

| Use-case item | Status | How it is covered |
|---|---|---|
| **Account management** | | |
| Register account | Implemented | Self-service sign-up as a farmer (18 or older, agreeing to the Terms of Service and Privacy Policy) |
| Login | Implemented | |
| Logout | Implemented | |
| Reset password | Implemented | |
| Update personal profile | Implemented | |
| Upload valid ID | Implemented | Choice of 10 government ID types (RSBSA listed first). Front, back (not for a passport) and a selfie holding the ID, taken with the in-app camera inside an ID-shaped frame, with blur and lighting checks; a photo is uploaded only when no camera is available. Stored privately; staff approve or reject it with reasons |
| **Crop/product management** | | |
| Add crop listing | Implemented | Reviewed by staff before going live |
| Edit crop listing | Implemented | Changing what customers see sends the listing back for review; stock-only changes don't, and stock can be changed in place from the product list. Optional detail: the harvest date, shown as "Harvested Dec 3" (filled in when a recorded harvest is added to the stock) |
| Delete crop listing | Implemented | Listings with order or review history are archived instead, preserving records |
| Upload crop images | Implemented | PNG, JPEG or WEBP, up to 4 MB |
| Set price per kilo/unit | Implemented | Price per chosen unit: piece, kg, gram, bundle, pack, bag, tray, dozen, liter, sack or bottle |
| Set available quantity | Implemented | |
| Set harvest date for "coming soon" products | Implemented | An out-of-stock listing linked to a growing planting shows its expected restock date (the start of the harvest window) on the shop, seller and product pages, with the full window on the product page |
| Set crop category | Implemented | |
| Spoilage alerts | Partial | The farmer can say how long a product keeps (e.g. "3 to 5 days in the fridge"), shown on its page; the system doesn't track freshness or send alerts |
| Low stock alerts | Implemented | Dashboard warning at 5 units or fewer |
| Out of stock alerts | Implemented | Dashboard warning at zero stock |
| **Crop monitoring** | | |
| Update crop growth stage | Partial | Each planting shows how far it is from its expected harvest window (growing, ready to harvest, or overdue), worked out from the planting date; growth stages such as flowering and fruiting are not tracked |
| Input planting date | Implemented | One record per planting, so each season is kept separately, with optional area and expected yield |
| Input expected harvest date | Implemented | Calculated from the crop type as a harvest window; the farmer can adjust it |
| Record weather impact | Implemented | Crop log entry with the date seen and a note |
| Record pest/disease issues | Implemented | Crop log entry with the date seen and a note naming the pest or disease |
| Record damaged crops | Implemented | Crop log entry with the date seen and a note |
| Mark ready for harvest | Implemented | Flagged automatically when the harvest window opens; recording the harvest saves the yield and can add it to the linked listing's stock |
| Local pest/disease advisory, AI-translated from members' records | Partial | A shared advisory groups the last 30 days of members' pest, weather and damage reports by crop and kind of problem (pest or disease, weather, damage), with how many farms reported it and the latest notes, for farmers and staff. Staff can also ask an AI (Google Gemini) for a written report: an overview, a reading of each problem, suggested actions, a draft advisory to edit and post, and English versions of notes written in Filipino or Bikol. Farmers see the grouped reports and any advisory staff post, not the AI's report or translations |
| Weather alerts API (Albay) | Partial | Current temperature, humidity and wind for Tabaco City, and a 7-day forecast (daily highs and lows, chance and amount of rain, rainy days named) from Open-Meteo, for farmers and on the staff Crop Advisory page; no official weather or typhoon alerts |
| **Market features** | | |
| View current market prices (Albay) | Partial | PSA farmgate prices for Albay and the Bicol region (the Bicol price where PSA has none for Albay), monthly and about two months behind; no daily retail prices |
| View price trends (Albay) | Implemented | 12-month chart per crop: this marketplace's selling price beside PSA farmgate prices for Albay and Bicol (Market page) |
| Receive high-demand alerts (Albay) | Implemented | In-site alerts on the farmer overview and Market page when a crop's sales in the last 4 weeks are well above the 4 before |
| Receive low-supply alerts (Albay) | Implemented | In-site alerts when members' planned harvests for the next 8 weeks fall below 75% of the last 8 weeks' sales (crops sold by the kilo) |
| Receive recommended crops to plant (Albay) | Implemented | Crops whose recent sales outrun planned harvests, with the harvest window if planted today; also shown when recording a planting |
| **Orders** | | |
| Receive orders | Implemented | |
| Accept order | Implemented | Pending → confirmed |
| Reject order | Implemented | Cancelling a pending or confirmed order; stock is returned |
| Confirm stock availability | Partial | Stock is checked automatically at checkout; accepting the order is the farmer's confirmation |
| Update order status | Implemented | Forward-only: pending → confirmed → shipped → delivered; before shipping, the farmer can set the day they expect it ready for pickup or delivered, and the customer is told |
| Mark ready for pickup | Partial | No separate "ready for pickup" status; "shipped" is used for both pickup and delivery |
| Mark delivered | Implemented | |
| **Communication** | | |
| Chat with buyer | Implemented | Messages and photos; farmers can start a conversation from an order; conversations can be searched by name or message text, and removed from the farmer's own list |
| Chat with admin | Not implemented | Staff have no message inbox |
| Receive announcements | Partial | Shown on the farmer overview (announcements for everyone or for farmers only); no notifications |
| **Reports** | | |
| View sales history | Implemented | Orders list for the farmer's products, and a record of every sale line on the Reports page |
| View earnings summary | Implemented | Revenue and transactions (delivered orders) on the dashboard; on Reports, revenue, transactions, orders placed and the completion rate for all time, a year, a month or one day, and profit: sales minus the expenses the farmer records on each planting (seeds, fertilizer, labor...); the expected income from growing crops is an estimate (expected yield × the farmer's price per kilo, or the PSA farmgate price) |
| View sold crop reports | Implemented | Reports: quantity, transactions and revenue per product, profit per crop, a daily or monthly breakdown, the monthly demand forecast, what customers buy across the cooperative (by crop, without names) and the cooperative's expected harvests by week (without naming farms); CSV and print |
| **Minor actions** | | |
| Search buyers | Not implemented | |
| Filter order history | Implemented | Search by customer, product or order number; filter by status; sort by date or total |
| Print sales receipt | Implemented | A printable receipt for each order, for its customer, its farmer and staff; a record of the order, not an official receipt for tax purposes |
| Download reports | Implemented | Orders, products and every Reports table as CSV |
| Enable notifications | Not implemented | |
| Disable notifications | Not implemented | |
| Change language | Not implemented | English only |

### 2.3 Manager

| Use-case item | Status | How it is covered |
|---|---|---|
| **Strategic monitoring** | | |
| View farmer performance | Implemented | Products, transactions (delivered orders), revenue, recorded expenses and profit per farmer |
| View crop supply forecast | Implemented | Upcoming Supply: expected harvest per crop for each of the next 8 weeks, from farmers' plantings and yield estimates |
| View total cooperative sales | Implemented | Reports page |
| View seasonal demand trends | Implemented | Sales by month, by day and by category; each crop's estimated demand per month for the last 5 years and a 12-month forecast (Holt-Winters seasonal smoothing, from PSA consumption and population figures) on the Market page, and Demand Prediction: every crop ranked by its forecast demand in Albay for the next 12 months together or for one month (top 5 on the farmer overview) |
| **Decision making** | | |
| Recommend crops to farmers | Implemented | Suggested by the system from sales and planned harvests; staff send them to farmers as an advisory announcement |
| Set pricing guidance | Partial | Farmers see the latest Albay and Bicol farmgate prices beside the price box when listing a crop; managers don't set prices |
| Plan harvest scheduling | Partial | Upcoming Supply flags weeks when 3 or more farms harvest the same crop; nothing is scheduled |
| Approve farmer membership | Implemented | Managers review ID submissions (front, back and selfie side by side) and approve or reject them with reasons, or mark a farmer verified in person |
| **Reports** | | |
| Print executive reports | Implemented | Print view of the reports page |
| Export annual analytics | Implemented | Full report as CSV for all time, a year, a month or one day, with a monthly or daily breakdown |
| Compare yearly growth | Not implemented | |
| **Communication** | | |
| Broadcast meetings | Partial | Announcements can announce a meeting; no scheduling or RSVP |
| Send urgent notices | Implemented | "Alert" announcements |
| Schedule trainings | Partial | Announcements can announce a training; no scheduling or RSVP |
| **Minor actions** | | |
| Approve promotions | Not implemented | Homepage banners are administrator-managed; no approval workflow |
| View regional statistics | Partial | PSA farmgate prices and quarterly production volumes for Albay and the Bicol region, per crop (Market page) |
| Evaluate inactive members | Partial | Farmer performance shows activity per farmer; inactive members aren't flagged |

Beyond the use cases, managers also approve, view and suspend product listings (and delete suspended ones early), restore archived products, delete product reviews, move orders through their lifecycle (including cancelling), manage categories, crop types and announcements (pinning one shows it first to its audience), link listings to the crops they sell, and suspend customers and farmers. Managers cannot act on admin or other manager accounts, reset passwords, delete accounts, or edit banners, FAQs and site content.

### 2.4 Administrator

| Use-case item | Status | How it is covered |
|---|---|---|
| **User management** | | |
| Approve farmer registrations | Implemented | An approved ID submission, or in-person verification at the cooperative office, gates product listing |
| Approve buyer registrations | Not implemented | Customers are verified by email only |
| Suspend accounts | Implemented | Customers, farmers and managers; not other administrators |
| Delete fake users | Implemented | Accounts are anonymized; their order and audit history is kept |
| Reset user passwords | Implemented | Also resets a staff member's two-factor authentication after a lost device |
| **Product management** | | |
| Approve crop listings | Implemented | |
| Remove prohibited listings | Implemented | Suspend with reasons: hidden from customers at once, the farmer gets a notice in Messages and an email, and it is deleted after 7 days unless resubmitted; staff can delete a suspended listing early. Listings with history are archived instead and can be restored |
| Edit incorrect listings | Partial | Staff don't edit listings; they suspend one with reasons and the farmer edits and resubmits it |
| Verify crop authenticity | Partial | Manual staff review when approving a listing |
| **Order management** | | |
| Monitor transactions | Implemented | All orders, filterable by status |
| Resolve disputes | Not implemented | |
| Cancel fraudulent orders | Implemented | Staff can cancel; stock is returned. Administrators can also override any status change |
| Review complaints | Not implemented | |
| **Content management** | | |
| Post announcements | Implemented | Each is shown to everyone, to farmers only (farmer overview) or to customers only (home page) |
| Send alerts | Implemented | "Alert" announcements |
| Publish advisories | Implemented | "Advisory" announcements |
| Update homepage banners | Implemented | |
| **Reports** | | |
| Generate monthly reports | Implemented | Sales by month (Philippine time); every report can be limited to one year, one month or one day (a month or a day gets a daily breakdown), and that period's purchases (one row per item bought) downloaded as a spreadsheet; staff Orders filter by month |
| Generate user reports | Implemented | Users by role, user list export |
| Generate sales reports | Implemented | Revenue, transactions (delivered orders), orders placed, average per transaction, completion rate, profit (revenue minus farmers' recorded expenses), top products, sales by category and farmer |
| Generate crop demand reports | Implemented | Top products, sales by category, each crop's recent demand against planned harvests, and its estimated monthly demand with a 12-month forecast (Market page) |
| **Security** | | |
| Audit logs | Implemented | Administrators only; product, order, user, review and content changes, searchable, with paging and CSV export |
| Monitor suspicious activity | Partial | Audit log, security emails (MFA and email changes), rate limiting and CSP violation logs; the same ID number can't verify two accounts and is flagged to staff; no automated anomaly detection |
| Backup database | Not implemented | Relies on the database host's (Supabase) backups |
| Restore records | Partial | Archived products can be restored; no general record restore |
| **Minor actions** | | |
| Manage FAQs | Implemented | Added, deleted and arranged with move up/down buttons |
| Manage contact page | Implemented | Contact details in Site Content, shown on the About page |
| Update cooperative info | Implemented | Name, about text, mission, vision |
| Export CSV reports | Implemented | |

## 3. Delimitations

### 3.1 Users and access

- The system serves **one cooperative, MaVeFaCo, and its customers**. It is not a multi-cooperative platform.
- **Four roles** with fixed permissions: Administrator, Manager, Farmer, Customer. Roles are not configurable.
- **Only customers buy.** Farmers, managers and administrators have no cart and cannot place orders; managers and administrators don't see the storefront.
- Sign-up is open to **customers and farmers only**. Staff accounts are created by promoting an existing account in the database (see the README).
- A farmer can list products only after staff **approve the farmer's ID submission** (front, back and a selfie holding the ID) or **verify them in person** at the cooperative office. Customers need only a verified email address.
- **IDs are checked by eye.** Staff compare the photos; the system doesn't check IDs against government records, read them automatically (OCR) or verify the PhilSys QR code, and its ID-number format checks are approximate. A photo is uploaded from the device only when no camera is available, and staff are shown that it was.
- **Two-factor authentication** (authenticator app) is mandatory for staff and not offered to customers or farmers.
- Passwords must be **12 to 128 characters**.

### 3.2 Transactions and payments

- **No online payment processing.** Customers pay in cash (on delivery or at pickup) or by **GCash straight to the farmer's own GCash account** (bank transfer is no longer offered). For GCash, the customer enters the 13-digit reference number and the farmer confirms or rejects it after checking their GCash; a GCash order can't be shipped until the farmer confirms it. The system never holds or moves money and does not check payments with GCash itself: it records what each side reports. When a paid order is cancelled, the system marks a refund as due and the farmer marks it sent with the refund's 13-digit reference number, which is required; the refund itself happens in GCash. The system does not open the GCash app or fill in the payment: it shows the farmer's QR code (which can be saved to the phone and uploaded in GCash), the number and the amount with copy buttons, and the numbered steps.
- Prices are in **Philippine pesos**; there are no taxes, fees, discounts or vouchers.
- **One farmer per order.** The cart keeps a separate tab per farmer, and each is checked out as its own order; there is no single checkout across farmers: GCash is paid straight to each farmer, so one payment for several farmers would need the cooperative to hold money. When a farmer has less than a customer wants, the system does not fill the rest from other farmers; the customer orders from another farmer separately. (Both were suggested by the evaluators on 2026-12-02 and left out on purpose.)
- Order statuses are fixed: pending → confirmed → shipped → delivered, or cancelled.
- **Delivery only within Tabaco City and its four bordering towns (Malinao, Malilipot, Ligao City and Oas).** The customer pins their spot on a map and adds house, street or landmark details; a spot outside the area can be saved, but orders to it are pickup only. Town lines come from NAMRIA and PSA boundary data, simplified, so a spot within a few hundred metres of a town line can be placed on the wrong side of it. The delivery itself is arranged by the farmer, who may give the day to expect it (an estimate): there is no courier integration, delivery fee, fixed schedule or live tracking.
- Customers can cancel only while an order is pending.
- A listing with an expected restock date can't be ordered or reserved until the farmer restocks it; the date and harvest window shown are estimates.
- The cart is **stored in the browser** per account, so it does not follow the customer to another device.

### 3.3 Products and inventory

- Every product needs **staff approval** before it is visible to customers.
- **One photo per product**: PNG, JPEG or WEBP, up to 4 MB.
- Stock is a single quantity per product in its selling unit; there are no variants, batches or expiry tracking. A farmer can give the date a product was harvested, but the system does not track freshness or warn about spoilage. A farmer can set a minimum amount in pesos for delivery orders (pickup has none); there are no per-listing minimums or bulk prices. Best planting months per crop are entered by staff; none are pre-filled, since no official DA planting calendar for the region was found.
- Order receipts are records of the order, **not official receipts** for tax purposes (the system does not issue BIR receipts or invoices).
- Products with any order or review history are **archived, never deleted**, so order records stay complete.
- Staff **don't edit listings**. A listing that needs fixing is **suspended** with one or more reasons: it is hidden from customers at once, orders already placed carry on, and the farmer has **7 days** to edit and resubmit it before it is removed automatically (by a daily job, so up to a day later). A listing with an order still in progress is removed only once those orders finish.

### 3.4 Geography, weather and market data

- The cooperative operates in **Albay, Philippines**. The weather widget shows current conditions and a 7-day forecast for one fixed location, **Tabaco City, Albay** (from Open-Meteo), naming the days rain is likely; it gives no official weather or typhoon alerts.
- **Market signals come from this marketplace only.** Demand is what customers bought here in the last 8 weeks (cancelled orders left out), counted for listings tied to a crop; planned supply is members' expected harvests for the next 8 weeks. A crop is marked "demand above supply" below 75% and "possible oversupply" above 150%. Only crops sold by the kilo are compared with planned kilos; bundle and piece sales are shown but not compared. Alerts and suggested crops are guidance from one cooperative's sales, not forecasts, and mean little until enough real orders build up. Outside figures come from the Philippine Statistics Authority's [PSA OpenSTAT](https://openstat.psa.gov.ph/): monthly farmgate prices (what farmers are paid, not what shoppers pay) and quarterly production volumes for Albay and the whole Bicol region, copied in weekly and about two months behind; the Market table shows the Albay price, or the Bicol price where PSA has none for Albay, and crops and months PSA doesn't price are left blank. They are shown for reference and don't change the signals, which come from this marketplace's own sales and plantings.
- The pest and weather advisory groups members' crop reports from the last 30 days by crop and kind of problem, counting farms without naming them, and shows the farmers' notes as written. The AI crop report is written for staff on request; staff review it, and nothing it writes is posted automatically. It can be wrong, and it is labelled as AI-written.
- **The AI crop report uses Google Gemini's free tier.** Under its terms Google may keep the text sent and use it to improve its products, including review by people. Only the crop, the kind of report, the date and the note are sent, with farms as anonymous labels; phone numbers and email addresses in notes are masked, and farmers are asked not to put names in their notes. The free tier has a daily limit, and the report needs a Gemini API key to work.
- **The crop list is every crop PSA records as grown in the Bicol region.** It holds 144 crops: every vegetable, root crop and fruit with any 2025 production in Region V in PSA's OpenSTAT, garlic, palay and corn, and plantation food crops (coconut, buko, pili, cacao, coffee, sugarcane, cashew, sesame); ornamentals, fibers and fodder are left out. Staff can delete a crop, but the next PSA update puts back any crop from this list that is missing. Each crop carries its other names in English, Filipino or Bikol, which staff can extend, so a listing called by any of them is matched to the crop.
- **Listings are linked to crops by name, by the farmer, or by staff.** A listing's crop is guessed from its name (the most specific name wins; a tie links nothing), and farmers and staff can choose it or mark the listing "not a farm crop". Sales of a listing count toward a crop's market demand only once it is linked. Staff see unlinked listings on their Products page; the crop is not shown to customers and changing it doesn't send a listing back for review.
- **Crop growing times are approximate, and many are unknown.** Days to harvest come from Department of Agriculture production guides where one gives a figure: mainly DA Regional Field Office 5's *Guiya sa Pagtanom nin Gulay* (2021) for the Bicol region, with other DA regional guides and the Philippine Rice Research Institute (PhilRice) for crops it doesn't cover. 31 of the 144 crops have a figure; the rest, mostly fruit trees and plantation crops, have none; for those, the farmer enters the expected harvest dates when recording a planting, and the Market page gives no "ready by" date. The staff Crop Types page names each crop's source, and staff can correct the figures. Which of these crops Tabaco farmers grow still needs confirming with the cooperative. Harvest windows are calculated from these figures, not observed. Growth stages (such as flowering and fruiting) are not tracked.
  - DA Regional Field Office 5 (Bicol), [*Guiya sa Pagtanom nin Gulay* (2021)](https://hvcdp.da.gov.ph/wp-content/uploads/2022/05/Guiya-sa-Gulay-2021.pdf) (in Bikol): pechay, mustasa, sitaw, okra, patola, upo, lettuce, ampalaya, eggplant, garlic
  - ATI Region 7, [Techno Guide on Organic Eggplant Production](https://ati2.da.gov.ph/ati-7/content/sites/default/files/users/user16/eggplant_final.pdf), [Kangkong](https://ati2.da.gov.ph/ati-7/content/sites/default/files/users/user16/kangkong_final%202020.pdf), [Organic Squash Production](https://ati2.da.gov.ph/ati-7/content/sites/default/files/users/user16/Organic%20Squash%20Production_final.pdf) and [Tomato](https://ati2.da.gov.ph/ati-7/content/sites/default/files/users/user16/Techno%20guide%20on%20Tomato_Final.pdf) guides
  - DA Regional Field Office 2, [Pepper Production Guide (2017)](https://cagayanvalley.da.gov.ph/wp-content/uploads/2018/02/Pepper.pdf): siling labuyo, siling haba, bell pepper; [Cabbage](https://cagayanvalley.da.gov.ph/wp-content/uploads/2018/02/Cabbage.pdf), [Sweet Potato](https://cagayanvalley.da.gov.ph/wp-content/uploads/2018/02/sweet_potato.pdf), [White Potato](https://cagayanvalley.da.gov.ph/wp-content/uploads/2018/02/potato.pdf), [Ubi](https://cagayanvalley.da.gov.ph/wp-content/uploads/2018/02/ube_production_guide.pdf) production guides and the [Corn Techno Guide](https://cagayanvalley.da.gov.ph/wp-content/uploads/2018/02/corn_techno_guide_final.pdf)
  - DA Regional Field Office 3, [Cassava](https://rfo3.da.gov.ph/wp-content/uploads/elibrary/km/Cassava.pdf) guide (in Filipino)
  - DA High Value Crops Development Program, [Mga Katutubong Gulay](https://hvcdp.da.gov.ph/wp-content/uploads/2022/05/Indigenous-Vegetables-Guide.pdf) (in Filipino): alugbati, talinum, saluyot
  - PhilRice, [Top popular rice varieties](https://www.philrice.gov.ph/top-5-popular-rice-varieties/) (2018): palay
- **Crop log entries are free text.** A report records its kind (pest or disease, weather, damage, or a note), the date seen and the farmer's note; it has no severity rating or list of named pests, so the advisory groups reports by crop and kind, not by pest.
- **Expected yields are farmers' own estimates**, in kilograms. Expected income is an estimate too: the expected (or harvested) yield times the farmer's own price per kilo, or the latest PSA farmgate price for Albay or Bicol; it assumes the whole harvest sells at that price, and listings sold by other units are not used. Upcoming Supply spreads each planting's expected yield evenly across the rest of its harvest window and looks 8 weeks ahead; plantings without an estimate are counted as farms, not kilograms. It flags possible oversupply but doesn't schedule harvests; the crops worth planting are suggested on the Market page instead.

### 3.5 Communication and notifications

- **Email** (via Brevo) is used only for account and security events (verification, password reset, email change, two-factor changes), to tell a farmer a listing was suspended, and to tell a farmer their ID was approved or rejected.
- **Order updates are in-app only.** When the farmer or staff change an order's status or payment, the customer gets an automatic "Order update" message in their chat with the order's farmer (with the farmer's optional note), and red badges on My Orders and Messages until they look. There are no order emails, SMS or push notifications, and no notification settings.
- Messaging is **one-to-one between customers and farmers**, as text or photos (PNG, JPEG or WEBP up to 4 MB, such as a GCash QR code), stored privately and shown only to the two people in the conversation through links that expire after an hour; staff have no inbox. The system sends farmers one-way **notices** (listing suspensions), shown in Messages without a reply box.
- The interface is **in English only**.

### 3.6 Platform

- A **responsive web application** used through a modern browser on desktop or mobile; there is no native mobile app and no offline mode.
- Hosted on **Vercel** (application) and **Supabase** (database and file storage); availability, capacity and backups depend on those services.
- Rate limits on sign-in, registration, password reset, uploads and similar actions are fixed windows counted in the database, shared by every server instance. If the database can't be reached, each instance falls back to counting on its own.

### 3.7 Data and privacy

- Government ID photos and selfies are kept in private storage, viewable by staff only through links that expire after 5 minutes, and **deleted automatically 30 days after review** (a replaced submission's straight away) (Data Privacy Act of 2012, RA 10173). ID numbers are stored only as a keyed fingerprint and their last 4 characters.
- **Deleting an account anonymizes it**: name, email, password, two-factor setup, ID submissions and photos, reviews, messages, and a farmer's plantings and crop logs are removed; orders and audit-log entries remain, attributed to "Deleted user", and a farmer's products are archived. Deletion is blocked while the account has an active order.
- Text fields have maximum lengths (for example 100 characters for names, 2,000 for messages and product descriptions, and 1,000 for reviews).
- Reports count **delivered orders only** as sales and group months by **Philippine time**.

## 4. Outside the current scope

The following capabilities from the use-case documents are not implemented. They are candidates for future work.

| Area | Items |
|---|---|
| Payments | Online payment processing (a payment gateway that takes and verifies payments itself), invoices and official (tax) receipts |
| Market intelligence | Daily retail market prices, demand forecasting, yearly growth comparison |
| Planning | Pricing guidance, meeting and training scheduling, promotion approval |
| Customer convenience | Product comparison, pre-orders, favorites, reorder, problem reports, order notifications by email, SMS or push |
| Farmer convenience | Buyer search, notification settings, chat with staff |
| Administration | Dispute and complaint handling, buyer approval, automated anomaly detection, automatic ID checks (reading ID details, PhilSys QR verification), in-app database backup and restore |
| Localization | Languages other than English; AI translation of advisories |

## 5. Thesis text

The same scope and delimitations written as prose for Chapter 1 (Introduction) of the IMRAD thesis. Square brackets mark details to fill in or delete. Keep this section in step with sections 1–4 and with the "Thesis text" tab of the shared Claude Doc.

### Scope and Delimitations of the Study

#### Scope

This study covers the design, development, and deployment of the Market-Driven Crop Monitoring and E-Marketplace System, a web-based system that combines crop monitoring with an online marketplace for the Mayon Vegetable Farmers Agriculture Cooperative (MaVeFaCo) in Albay, Philippines. The system lets the cooperative's member farmers sell fresh produce directly to customers. Cooperative staff use it to oversee product listings, orders, membership, and site content. It was developed during [School Year 2026–2027] and is accessible online through a web browser.

The system has four user roles, listed from most to least privileged: Administrator, Manager, Farmer, and Customer. Each role has its own set of functions.

**Customer.** Customers can register with email verification, confirming they are 18 or older and agreeing to the Terms of Service and Privacy Policy, log in, reset their password, and update their profile. They can browse staff-approved products, which the home page arranges on a shelf for each category, search by product name, and filter by category and price range. The product list loads a page of listings at a time. Out-of-stock produce with a harvest on the way shows its expected restock date, and the home page shows which crops member farms expect to harvest that week. They can browse and search the cooperative's farmers by name, farm location or crop, view each farmer's page with where the farm is, a note about it, the crops they grow and their products, with the same search and filters as the product list, and keep a cart stored in their browser, with a separate tab for each farmer's products. At checkout, customers choose cash or GCash, and pickup or delivery. GCash is offered only when the farmer has set it up; the customer pays the farmer's GCash directly, guided by numbered steps, the farmer's QR code and buttons that copy the number and amount, and enters the reference number for the farmer to confirm. Delivery is available only within Tabaco City and its four bordering towns (Malinao, Malilipot, Ligao City and Oas), to a spot the customer pins on a map or finds with their phone's location and saves in their profile with their GCash details. They can track an order through its statuses and cancel it while it is still pending. They can also see the day the farmer expects an order to be ready or to arrive, confirm receipt of a shipped order, or one ready for pickup, with an Order Received button, print a receipt for any order, review products from delivered orders, and message farmers within the system, with text or photos, search their conversations by name or message content, and remove a conversation from their own list.

**Farmer.** Farmers can register and manage their profile, including where their farm is, a short note about it for customers, and the least a delivery order must come to, and verify their identity with one of ten accepted government IDs, such as the RSBSA ID. They take photos of the front and back of the ID and a selfie holding it with the in-app camera, which checks each photo for blur and lighting before it is sent. The ID number is kept only as a fingerprint and its last four characters, so the same ID cannot verify two accounts. Once verified, they can create, edit, and delete product listings, and change a listing's stock directly from their product list without another review. Each listing has a photo, category, price per unit, and available quantity, and optionally the date it was harvested, and must be approved by staff before it goes live; it can also be linked to the crop it sells, so its sales count on the Market page. The farmer dashboard warns when a product has five units or fewer left or is out of stock. Farmers can accept, reject, and update orders, set the day they expect an order to be ready for pickup or delivered, print an order's receipt, see where a delivery order goes, confirm or reject GCash payments sent to their own GCash account, and mark refunds sent for cancelled paid orders with the refund's GCash reference number, seeing the customer's GCash details and, if the customer added one, their QR code. On a pickup order the steps read "Ready for pickup" and "Picked up", and a customer collecting on the spot can be marked picked up directly. They can message customers with text or photos, including starting a conversation from an order, search their conversations by name or message content, and remove a conversation from their own list. They can search, filter, and sort their orders, products, and plantings, view sales history and an earnings summary, and export their orders and products to CSV. Farmers record each planting of a crop as its own season, choosing from every crop grown in the Bicol region by any of its English, Filipino, or Bikol names, seeing the crop's best planting months where staff have set them and a note when the date is outside them, with the planting date and, optionally, the area planted and the expected yield. The system works out each planting's expected harvest window from the crop's typical growing time, flags plantings that are ready to harvest or overdue, and lets the farmer record the harvest and add it directly to a listing's stock. Each planting also shows an estimate of its income: the expected yield multiplied by the farmer's own price per kilo and by the latest PSA farmgate price, and the dashboard adds these up for the crops still growing. A Market page shows, for each crop, how much customers bought in the last eight weeks against what member farms plan to harvest in the next eight, with its average selling price by month beside the Philippine Statistics Authority's farmgate prices for Albay and the Bicol region, and the region's harvest volumes. When a farmer lists a crop, the latest farmgate prices are shown beside the price as a reference. It alerts farmers when a crop's planned supply falls short of demand or when demand rises quickly, and suggests crops worth planting, lists the crops good to plant this month by their planting months, with the harvest window a planting made that day would have; the same reading appears when a farmer records a planting. Farmers also log pest, disease, weather, and damage problems with a short note, and see a community advisory that groups members' reports by crop and kind of problem and shows how many farms reported each. Their dashboard also shows the cooperative's announcements for farmers. Their overview shows the current weather in Tabaco City, Albay, and a seven-day forecast that names the days rain is likely.

**Manager.** Managers review and approve product listings. They can suspend a listing with stated reasons, which notifies the farmer and gives them seven days to correct and resubmit it, and they can restore archived listings. Managers move orders through the order lifecycle, and the Orders page alerts them to every GCash refund a farmer still owes, with the farmer and how long the customer has waited, so they can follow up. They review farmers' ID submissions, comparing the selfie with the ID, and approve them or reject them with stated reasons, which notifies the farmer; they can also mark a farmer as verified after checking the ID in person at the cooperative office. They also manage product categories and announcements, including alerts and advisories, each shown to everyone, to farmers only, or to customers only, and can pin one so it is shown first, remove inappropriate product reviews, and suspend customer and farmer accounts. They maintain the list of crop types (every crop grown in the Bicol region, with its other names) and their typical growing times and best planting months, link farmers' listings to crops, see the same Market page as farmers with the crops to recommend planting and regional PSA prices and production, can turn its alerts into a draft advisory for farmers, and view the expected supply of each crop for the next eight weeks, with weeks flagged when many farms will harvest the same crop. They see the same community advisory as farmers and can ask an AI to write a report on it, with suggested actions, English versions of notes written in Filipino or Bikol, and a draft advisory they can edit and post as an announcement. They can view and print sales reports, farmer-performance summaries, and sales by month and by category, for all time or for a chosen month or year, export the reports to CSV, and download every purchase made in a month or year as a spreadsheet.

**Administrator.** Administrators have all manager functions. They can also delete user accounts, reset users' passwords and two-factor authentication, and override order statuses. They have access to the audit log of product, order, user, review, and content changes. They also manage homepage banners, frequently asked questions, contact details, and the cooperative's profile information.

The system includes several security measures:

- mandatory two-factor authentication for administrators and managers
- email verification and time-limited password-reset links
- role-based access control enforced on the server
- rate limiting on sign-in and similar actions
- private storage of ID photos and selfies, viewable by staff only through short-lived links
- an audit trail of administrative actions

Measured against the use-case requirements gathered at the start of the project, the system covers 129 use-case items. Eighty-seven (87) are fully implemented, twenty-five (25) are partially implemented, and seventeen (17) are outside the scope of the current version.

The study also covers the evaluation of the system's usability by member farmers, the cooperative's officers and staff, and customers, using the System Usability Scale (SUS).

#### Delimitations

The study is limited to the following boundaries.

**Users and access.** The system serves only one cooperative, MaVeFaCo, and its customers. It is not a multi-cooperative or general-purpose marketplace. The four roles have fixed permissions that cannot be reconfigured. Only customers can place orders. Public sign-up is limited to customers and farmers. Staff accounts are created by promoting an existing account. Two-factor authentication is required for staff only; customers and farmers are not offered it. Passwords must be 12 to 128 characters. Farmers' IDs are checked by staff from the photos; the system does not confirm them against government records, read them automatically, or verify the PhilSys QR code. A photo is uploaded from the device only when no camera is available, and staff are told when this happens.

**Transactions and payments.** The system does not process online payments. Customers pay in cash, on delivery or at pickup, or by GCash straight to the farmer's own GCash account; bank transfer is not offered. For GCash, the customer enters the payment's reference number and the farmer confirms it after checking their own GCash. The system does not hold money or verify payments with GCash: it records what the customer and the farmer report, including refunds owed on cancelled orders. It does not open the GCash app or fill in the payment for the customer. Prices are in Philippine pesos only. The system does not handle taxes, service fees, discounts, or vouchers. Each order can contain products from only one farmer, so a customer buying from several farmers checks out each farmer's cart tab separately, and an order larger than one farmer's stock is not filled from other farmers. The cart is stored in the customer's browser, so it does not carry over to another device. Delivery is limited to Tabaco City and its four bordering towns (Malinao, Malilipot, Ligao City and Oas), based on simplified NAMRIA and PSA municipal boundaries; customers outside the area can choose pickup only. The farmer arranges the delivery itself. The farmer may give the day an order should be ready or arrive, as an estimate; there is no courier integration, delivery fee, delivery scheduling, or live tracking. Order receipts are records of the order, not official receipts for tax purposes. Order statuses are fixed: pending, confirmed, shipped, delivered, and cancelled. Customers can cancel an order only while it is pending. A product shown with an expected restock date cannot be ordered or reserved until the farmer restocks it.

**Products and inventory.** Each product has one photo (PNG, JPEG, or WEBP, up to 4 MB) and one stock quantity in its selling unit. The system does not track product variants, batches, or expiry dates; a farmer can note how long a product keeps, but the system does not track freshness or warn about spoilage. Staff do not edit farmers' listings directly. A listing that needs correcting is suspended with reasons and must be fixed by the farmer within seven days, or it is removed automatically. Products with existing order or review history are archived rather than deleted so that transaction records stay complete.

**Geographic, weather, and market data.** The study is limited to the cooperative's area of operation in Albay. The weather widget shows current conditions and a seven-day forecast for one fixed location, Tabaco City, from the Open-Meteo service, and names the days rain is likely. It gives no official weather or typhoon alerts. Market signals (demand, planned supply, selling prices, alerts, and suggested crops) are computed only from the marketplace's own orders and members' recorded plantings, as guidance rather than forecasts; they compare kilos only and become meaningful only as real orders build up. For reference, the Market page also shows monthly farmgate prices and quarterly production volumes for Albay and the Bicol region from the Philippine Statistics Authority's OpenSTAT database; these are farmgate rather than retail prices, published about two months behind (the Bicol price is shown where PSA has none for Albay), and do not change the signals. The community advisory groups members' reports from the last 30 days by crop and problem, without naming farms, and shows the farmers' notes as they were written. Staff can ask an AI (Google Gemini) for a report that summarizes the advisory and gives English versions of notes written in Filipino or Bikol; staff review it, nothing it writes is posted automatically, and farmers see only the advisories staff post.

**Crop monitoring.** Harvest windows are estimated from each crop's typical growing time, taken from Department of Agriculture production guides (mainly DA Regional Field Office 5's guide for the Bicol region) and the Philippine Rice Research Institute, not observed in the field, and staff can correct those times; 31 of the 144 crops have such a figure, and the rest, mostly fruit trees and plantation crops, have none, so for those the farmer enters the expected harvest dates. The system does not track growth stages such as flowering or fruiting, and crop problems are recorded as short notes without a severity rating. Expected yields are the farmers' own estimates in kilograms, and the expected harvest dates and weekly harvest totals shown to customers are estimates. Expected income is likewise an estimate, the yield multiplied by the farmer's own price per kilo or the latest PSA farmgate price, and assumes the whole harvest sells at that price. The supply outlook covers only the next eight weeks and only the plantings farmers have recorded. It flags possible oversupply but does not schedule harvests. The crops worth planting on the Market page are suggestions drawn from this marketplace's own sales and recorded plantings, not agronomic advice. The AI crop report summarizes only what farmers wrote in their crop logs; it is not expert agronomic advice and does not recommend pesticides or doses.

**Communication and notifications.** Email is used only for account and security events (account verification, password reset, email change, and two-factor authentication changes) and for notifying farmers of suspended listings and of the outcome of their ID review. When the farmer or staff change an order's status or payment, the customer receives an automatic order-update message in the chat with the order's farmer, with any note the farmer adds, and a badge on My Orders and Messages; order updates are not sent by email, SMS or push, and there are no notification settings. In-system messaging is limited to one-to-one conversations between customers and farmers, and staff have no messaging inbox. Open pages update by themselves within about a second of a change (every 15 seconds if the live connection is unavailable), but this is not a notification: nothing is shown on a page that is not open. The interface is in English only.

**Platform.** The system is a responsive web application used through a modern web browser on desktop or mobile devices. It has no native mobile application and no offline mode. It is hosted on Vercel (application) and Supabase (database and file storage), so its availability, capacity, and data backups depend on those providers. Rate limits on sign-in, registration, password reset, and uploads are counted in fixed time windows.

**Data privacy.** Following the Data Privacy Act of 2012 (Republic Act No. 10173), farmers' ID photos and selfies are visible to staff only through links that expire after five minutes, and are deleted automatically 30 days after they are reviewed. ID numbers are stored only as a keyed fingerprint and their last four characters. Deleting an account anonymizes the user's personal information, while order and audit records are kept for accountability. When a farmer's account is deleted, their products are archived and their plantings, crop logs, and ID submissions are deleted. A customer's delivery spot and address are shown only to the farmer of that order, and staff see only the town. Photos sent in messages and a customer's GCash QR code are stored privately and shown only through links that expire after an hour: photos to the two people in the conversation, and the QR code only to a farmer who owes that customer a refund. Deleting an account also removes the user's GCash details and QR code, the photos in their conversations, and saved and past delivery addresses. An account cannot be deleted while it has an active order, or, for a farmer, while a customer is owed a GCash refund. Sales reports count only delivered orders and group monthly figures by Philippine Standard Time.

**Features outside the current scope.** The following features appeared in the initial use-case requirements but are not part of this study. They are recommended for future development:

- online payment processing and invoice generation
- daily retail market prices and demand forecasting
- managerial planning tools, such as pricing guidance, automated harvest scheduling, and meeting and training scheduling
- customer and farmer conveniences, such as product comparison, pre-orders, favorite sellers, reordering, and notification settings
- dispute and complaint handling
- automated detection of suspicious activity
- automatic reading of ID details and checking IDs against government records, such as the PhilSys QR code
- in-system database backup and restore
- languages other than English

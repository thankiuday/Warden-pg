# Warden PG — Complete Application Documentation

> **Version:** `1.0.0` · **Timezone Standard:** `Asia/Kolkata` (IST, UTC+05:30) · **Currency Standard:** INR stored as integer paise (`1 INR = 100 paise`)
>
> This document is an exhaustive, source-verified reference covering what **Warden PG** is about, its architecture, every feature across all three portals, every business rule and formula, every database collection, every API endpoint, every background job, security controls, deployment configuration, and observed implementation notes.

---

## Table of Contents

1. [What Warden PG Is About](#1-what-warden-pg-is-about)
2. [Codebase Footprint & Tech Stack](#2-codebase-footprint--tech-stack)
3. [Architecture Overview](#3-architecture-overview)
4. [User Roles, RBAC & Data Isolation](#4-user-roles-rbac--data-isolation)
5. [Shared Platform Features (Auth, Shell, PWA & Notifications)](#5-shared-platform-features-auth-shell-pwa--notifications)
6. [Tenant Portal Features (`/tenant/*`)](#6-tenant-portal-features-tenant)
7. [Warden Portal Features (`/warden/*`)](#7-warden-portal-features-warden)
8. [Owner Portal Features (`/owner/*`)](#8-owner-portal-features-owner)
9. [Multi-Building Property Hierarchy & Management](#9-multi-building-property-hierarchy--management)
10. [Financial Engine, Billing Rules & Formulas](#10-financial-engine-billing-rules--formulas)
11. [Account Lifecycle & 48-Hour Soft-Delete Recovery](#11-account-lifecycle--48-hour-soft-delete-recovery)
12. [Background Worker & Scheduled Cron Jobs](#12-background-worker--scheduled-cron-jobs)
13. [File Uploads, Compression, Emails & Exports](#13-file-uploads-compression-emails--exports)
14. [Database Schema Reference (22 MongoDB Collections)](#14-database-schema-reference-22-mongodb-collections)
15. [API Endpoint Reference (60 Route Files)](#15-api-endpoint-reference-60-route-files)
16. [Security Architecture & Hardening](#16-security-architecture--hardening)
17. [Environment Variables, Scripts & Deployment](#17-environment-variables-scripts--deployment)
18. [Design System & UI Component Library](#18-design-system--ui-component-library)
19. [Automated Test Suite (14 Test Files)](#19-automated-test-suite-14-test-files)
20. [Known Implementation Notes & Edge Cases](#20-known-implementation-notes--edge-cases)

---

## 1. What Warden PG Is About

**Warden PG** is a production-grade, India-first **Paying Guest (PG) Accommodation Management Progressive Web App (PWA)**. It digitizes the complete daily, monthly, and lifecycle operations of single-building and multi-building PG properties across three dedicated role-based portals:

- **Tenants (Residents):** Pay rent via Owner or Warden UPI QR codes (with one-tap GPay/PhonePe/Paytm/Any UPI deep links), upload payment proofs, download verified HTML rent receipts and CSV/HTML financial statements, view security deposit status separately from rent, raise tracked maintenance/mess/billing/leave-notice tickets (including confidential **Direct-to-Owner** escalations), view pinned notices, access Wi-Fi credentials & house rules, call/WhatsApp staff, and manage profile/KYC/PIN.
- **Wardens (On-site Operations Staff):** Verify **Warden QR** rent payments only, manage room/bed occupancy (reservations, onboarding, shifting, checkout, maintenance toggles, in-person tenant PIN resets), handle non-confidential complaints, log petty-cash expenses with bill photos, record monthly electricity meter readings (locked to DB previous reading), track their verified cash position, and toggle staff availability (`AVAILABLE` / `ON_LEAVE`). Optional building-level scoping restricts a Warden to specific buildings.
- **Owners (Property Administrators):** Manage multiple PG buildings, floor-wise AC/Non-AC rooms & beds (with bulk generation), complete financial overview with real-time charts, full UPI receiver/QR lifecycle management, manual & automated rent invoice emails with delivery logs & retry, a dedicated Security Deposit hold ledger & refund queue, suspicious electricity spike review & billing approval, expense approvals & idempotent Warden cash settlements, confidential `DIRECT_OWNER` ticket handling, pinned announcements, monthly management analytics & 4-sheet Excel exports, centralized PG settings, Warden login management & building assignments, audit logs, Cloudinary archives, AES-256-GCM encrypted database backups, and a 48-hour soft-delete recovery console.

### Core Design Principles

- **Zero Floating-Point Financial Drift:** Every monetary value in MongoDB and server calculations is stored as **integer paise** (`1 INR = 100 paise`) and formatted via `Intl.NumberFormat("en-IN")`.
- **Deterministic IST Calendar:** All billing cycles, due dates, overdue evaluations, reminders, timestamps, and cron jobs operate deterministically in **`Asia/Kolkata` (UTC+05:30)** via fixed `+330 min` offset math in `src/lib/ist.js` (independent of server/browser timezone).
- **Immutable Double-Guard Financial Ledger:** `LedgerEntry` blocks all mutations (`save` on existing docs, `updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`, `findOneAndReplace`, `deleteOne`, `deleteMany`, `findOneAndDelete`). Corrections require offsetting `REVERSAL` entries.
- **Strict Separation of Financial Facts vs. Claims:** Submitting a UPI payment claim **never** reduces a tenant's due balance or closes a billing cycle until an authorized staff member verifies and approves it.
- **Mobile-First Installable PWA:** Consumer-app-style mobile bottom tab navigation (`4` or `5` tabs, zero hamburger drawer), safe-area insets, collapsible desktop sidebar, `⌘K` Quick Jump, offline banner, and smart service worker caching that **never** caches private APIs or authenticated HTML.
- **Self-Hosted Single-VPS Architecture:** Designed to run on a single Ubuntu Linux VPS with local MongoDB, local filesystem uploads outside the repo (`UPLOAD_ROOT`), PM2 (`warden-pg-web` + `warden-pg-worker`), Nginx TLS reverse proxy, Gmail/SMTP email delivery via an outbox queue, and offsite Cloudinary archives + encrypted DB backups.

---

## 2. Codebase Footprint & Tech Stack

| Metric | Count |
| --- | --- |
| Next.js App Router Pages (`page.js`) | **32** (`/` + `/login` + 7 Tenant + 8 Warden + 15 Owner incl. dev-only showcase) |
| REST API Route Files (`route.js`) | **60** |
| Mongoose Data Models | **22** (plus `src/models/index.js`) |
| Business Service Modules (`src/lib/services/`) | **10** |
| Worker Job Modules (`worker/jobs/`) | **6** (`jobLock.js` + 5 scheduled jobs) |
| Feature UI Components (`src/components/features/`) | **9** |
| Keyframery Top-Level UI Components | **53** |
| Automated Vitest Test Files | **14** |

### Dependencies (`package.json`)

| Layer | Packages |
| --- | --- |
| Framework & Runtime | `next` `^15.3.2` (App Router, `serverExternalPackages: ["sharp", "mongoose", "exceljs", "cloudinary", "nodemailer"]`), `react` `^19.1.0`, `react-dom` `^19.1.0`, Node.js 22+ LTS (`"type": "module"`) |
| Styling & UI | `tailwindcss` `^4.3.5`, `@tailwindcss/postcss` `^4.3.5`, `autoprefixer` `^10.4.21`, `@ui-sdk/core` `^0.1.0-beta.26`, `@ui-sdk/react` `^0.1.0-beta.26`, `lucide-react` `^0.511.0`, `clsx` `^2.1.1`, `cn` `^0.5.2`, `tailwind-merge` `^3.7.3` |
| Database | `mongoose` `^8.14.1` (local MongoDB 7+, pooling `minPoolSize: 2`, `maxPoolSize: 20`) |
| Auth & Validation | `jose` `^6.0.10` (HS256 Edge-compatible JWT), `zod` `^3.24.4`, Node `crypto` (`scrypt`, `aes-256-gcm`, `timingSafeEqual`, `randomInt`) |
| Media & Documents | `sharp` `^0.34.1` (WebP compression & EXIF auto-rotate), `exceljs` `^4.4.0` (multi-sheet `.xlsx` generation), `cloudinary` `^2.6.0` (offsite archive & raw backup storage) |
| Email & Scheduling | `nodemailer` `^6.10.1` (SMTP outbox), `node-cron` `^3.0.3` (IST background worker) |
| Testing & Linting | `vitest` `^3.1.3`, `mongodb-memory-server` `^10.1.4`, `eslint` `^9.26.0`, `eslint-config-next` `^15.3.2` |

---

## 3. Architecture Overview

```mermaid
flowchart LR
  subgraph Client["Client Devices (PWA)"]
    UI["Mobile / Desktop Browser\n(Service Worker + Offline Shell)"]
  end

  subgraph VPS["Single Linux VPS (PM2 + Nginx TLS)"]
    Nginx["Nginx Reverse Proxy\nTLS 1.2/1.3, 12MB Max Body"]
    Web["warden-pg-web\nNext.js 15 App Router (:3000)"]
    Worker["warden-pg-worker\nnode-cron (Asia/Kolkata)"]
    DB[("Local MongoDB\npg_manager (22 collections)")]
    Disk[("Local Disk Outside Repo\nUPLOAD_ROOT / BACKUP_TMP_DIR")]
  end

  subgraph External["External Services"]
    SMTP["SMTP Server\n(Nodemailer / Gmail App Password)"]
    Cloud["Cloudinary\nOffsite Archives, Excel & Encrypted DB Backups"]
  end

  UI -->|HTTPS + HTTP-only Cookie| Nginx --> Web
  Web <--> DB
  Web <--> Disk
  Worker <--> DB
  Worker <--> Disk
  Worker -->|Outbox Batch / Min| SMTP
  Web -->|SMTP Test Only| SMTP
  Worker -->|Month-End Archive + Weekly Backup| Cloud
  Web -->|Fallback Redirect for Archived Files| Cloud
```

---

## 4. User Roles, RBAC & Data Isolation

Roles are defined in `src/models/User.js`: `OWNER`, `WARDEN`, `TENANT`.

### Server-Side Enforcement Layers

1. **Edge Route Gate (`src/middleware.js`):** Verifies the `warden_pg_session` JWT cookie on page navigation, redirects unauthenticated users to `/login?next=<path>`, routes `/` and `/login` to the role home (`/owner`, `/warden`, `/tenant`), and strictly prevents cross-role page access.
2. **API Auth Guard (`requireAuth` / `requireRole` in `src/lib/rbac.js`):** Checks CSRF same-origin on mutating methods, verifies HS256 JWT signature, checks active non-revoked `Session` doc in MongoDB, checks `user.isDeleted === false` and `user.status === "ACTIVE"`, verifies `user.role === payload.role`, and verifies `user.tokenVersion === payload.tokenVersion`.
3. **Database-Level Scoping Helpers (`src/lib/rbac.js`):**
   - `assertTenantSelfOrStaff(actor, targetTenantId)` — prevents horizontal tenant-to-tenant data access.
   - `buildTicketScopeFilter(actor)` — `OWNER` sees all; `WARDEN` strictly excludes `isPrivateToOwner: true` and `category: "DIRECT_OWNER"`; `TENANT` sees only own tickets.
   - `buildClaimScopeFilter(actor)` — `OWNER` sees all; `WARDEN` sees only `{ paidTo: "WARDEN" }`; `TENANT` sees only own claims.
   - `buildBuildingScopeFilter(actor, field, requestedBuildingId, { asObjectId })` & `assertCanAccessBuilding(actor, buildingId)`:
     - `OWNER`: access to all buildings (optional filter).
     - `WARDEN`: if `assignedBuildingIds` is **empty**, access to **all** buildings (backward-compatible); if **non-empty**, strictly restricted to listed building IDs.
     - `TENANT`: strictly locked to `actor.currentBuildingId`.
   - `assertCanAccessFile(actor, recordType, record)` — guards `/api/files/[...slug]` for `KYC`, `PAYMENT_CLAIM`, `TICKET`, `EXPENSE`, `PAYMENT_QR`.
   - `sanitizeUserForActor(targetUser, actor)` — strips `pinHash`, `kycIdEncrypted`, `kycLocalPath`, lockout/recovery secrets; shows `guardianName`, `guardianPhone`, `permanentAddress`, `kycIdMasked`, `kycDocUrl` only to `OWNER` or self; shows soft-delete fields only to `OWNER`.

### Capability Matrix

| Capability | OWNER | WARDEN | TENANT |
| --- | :---: | :---: | :---: |
| Create / Edit / Delete Buildings & Rooms & Beds | Yes | Status toggle only (`MAINTENANCE`/`ACTIVE`) | No |
| Bulk Generate Rooms | Yes | No | No |
| View Occupied Bed Tenant Phone | Yes | No (stripped) | Own only |
| Reserve / Cancel Reservation | Yes | Assigned buildings | No |
| Onboard Tenant | Yes | Assigned buildings (initial rent only if `WARDEN`) | No |
| Shift Tenant Room | Yes (can override rent) | Assigned buildings (no rent override) | No |
| Checkout Tenant | Yes (can apply advance adj.) | Assigned buildings (no manual advance adj.) | No |
| Reset Tenant 4-Digit PIN | Yes (any user) | Tenants in assigned buildings only | Self PIN change only |
| View / Verify `OWNER` UPI QR Claims | Yes | **Blocked (403)** | Own claims only (read) |
| View / Verify `WARDEN` UPI QR Claims | Yes | Assigned buildings | Own claims only (read) |
| Submit Payment Claim | No | No | Yes (own open cycles) |
| View / Download Printable Rent Receipt | Yes (all approved) | `WARDEN` QR in assigned buildings | Own approved only |
| Record Security Deposit Collection | Yes (`OWNER` or `WARDEN`) | Assigned buildings (forced `WARDEN`) | No |
| Refund Pending Security Deposit | **Yes (Owner only)** | **Blocked (403)** | No |
| View Deposits Ledger / Exports | Yes | No | Own deposit summary only |
| Record Room Meter Reading | Yes (can edit `previousReading`) | Assigned buildings (`previousReading` locked) | No |
| Approve & Bill Electricity Shares | **Yes (Owner only)** | No | No |
| Log Expenses | Yes (auto-`APPROVED`, any `paidFrom`) | Yes (`PENDING`, forced `WARDEN_CASH`) | No |
| Approve / Reject Expenses & Settle Warden Cash | **Yes (Owner only)** | View own cash position only | No |
| View/Act on `DIRECT_OWNER` Tickets | Yes | **Blocked at DB level** | Own only (create/reopen/escalate) |
| Create / Manage Announcements | Yes | Read active | Read active (building-scoped) |
| Create / Manage Staff Contacts | Yes | Toggle `status` only | Read visible |
| Create / Assign / Deactivate Warden Logins | Yes | No | No |
| Edit PG Settings, UPI Receivers, Email Logs | Yes | Read subset of settings / active receivers | Read safe subset / active receivers |
| Reports, 4-Sheet Excel, Audit Logs, Backups | Yes | No | Own statement only |
| Soft-Delete / Recover / Purge Accounts | Yes (Tenant & Warden only, not self/Owner) | No | No |
| Access KYC Documents & Masked ID | Yes | **Blocked (403)** | Own only |

---

## 5. Shared Platform Features (Auth, Shell, PWA & Notifications)

### Authentication (`/login` & `/`)

- **Root Redirect (`/`):** Server-side cookie verification redirects authenticated users to `/owner`, `/warden`, or `/tenant`, else `/login`.
- **Desktop Split Layout + Mobile Centered Card:** Brand/value overview panel on desktop (`lg:`), streamlined login card on mobile.
- **Credentials:** 10-digit Indian mobile number (`^[6-9]\d{9}$`) + 4-digit numeric PIN (`^\d{4}$`).
- **30-Day Persistent Sessions:** `SESSION_TTL_DAYS = 30` (`2,592,000s`). Cookie `warden_pg_session` is `httpOnly`, `sameSite: "lax"`, `secure: isProd`, `path: "/"`. Backed by a MongoDB `Session` doc with TTL expiry and `revokedAt` support.
- **Progressive Account Lockout (`computeLockoutMs`):**
  - 1–2 failures: no lock
  - 3 failures: **30 seconds** cooldown
  - 4 failures: **2 minutes** cooldown
  - 5+ failures: **15 minutes** lockout
  - Plus in-memory sliding-window rate limits: `login-ip` (25/min), `login-phone` (10/min).
- **2-Step Email PIN Recovery Bottom Sheet:**
  1. Enter registered 10-digit mobile number → `POST /api/auth/recovery/request` (rate-limited: 5/15m per IP, 3/15m per phone). Queues a 6-digit OTP email valid for **15 minutes** (generic response prevents account enumeration). 60-second UI resend cooldown.
  2. Enter 6-digit OTP (paste-friendly `OtpField`) + new 4-digit PIN → `POST /api/auth/recovery/confirm` (rate-limited: 10/15m per IP, 5/15m per phone). Atomically increments `recoveryCodeAttempts` (max **5** attempts before invalidating the code), updates `pinHash`, resets lockout, increments `tokenVersion`, and revokes all active sessions.
- **Self-Service PIN Change (`/tenant/profile#security-pin` / `POST /api/auth/pin-change`):** Verifies current PIN (increments failed attempts/lockout on wrong PIN), ensures new PIN differs from current PIN, updates hash, and **revokes all other active sessions while keeping the current session signed in**. Rate limits: 10/15m per IP, 5/15m per user.
- **Staff In-Person PIN Reset (`POST /api/auth/pin-reset`):** Owner can reset any non-deleted user; Warden can reset Tenants in assigned buildings only. Resets lockout, increments `tokenVersion`, and revokes all active sessions.
- **Safe Logout:** Calls `POST /api/auth/logout` (revokes `Session` and clears cookie), clears `sessionStorage`, clears `localStorage` (preserving only `warden-pg-density` and `warden-pg-install-dismissed`), sends `CLEAR_USER_CACHES` to Service Worker, deletes all non-shell Cache API entries, and redirects to `/login`.
- **Automatic Session Expiry Cleanup:** On `401` / `ACCOUNT_INACTIVE`, `GET /api/auth/me` clears the cookie, and `apiFetch` redirects to `/login?next=<currentPath>`.

### Unified App Shell (`src/components/layout/AppShell.jsx` & `src/config/navigation.js`)

- **Mobile Navigation (Consumer-App Style):**
  - Fixed bottom tab bar with safe-area padding (`env(safe-area-inset-bottom)`):
    - **Tenant (4 tabs):** Home · Pay · Help (ticket badge) · Account
    - **Warden (5 tabs):** Home · Verify (pending claims badge) · Rooms · Tickets (open tickets badge) · More
    - **Owner (5 tabs):** Home · Property · Money (pending claims badge) · Help (open tickets badge) · More (red dot when `flaggedMeters > 0`)
  - Contextual mobile top header: room/AC info on Tenant Home, brand/console label on staff Home, crisp page title on tab roots, back arrow on sub-pages.
- **Desktop Navigation (`lg:`):**
  - Collapsible icon sidebar (`Sidebar collapsible="icon"`) with grouped collapsible sections, live numeric badges, and footer account menu (`Profile/Settings`, `Quick Jump ⌘K`, `Compact Density` toggle, `Log out`).
  - Dynamic breadcrumb bar matching `NAV_CONFIG` + custom dynamic page titles (e.g., building name on `/owner/buildings/[id]`).
- **Quick Jump Command Palette (`Ctrl/⌘ + K`):** Searches all routes accessible to the active role via `Command` dialog (also accessible from header search button and More hub).
- **Live Notification Center Drawer:**
  - Right-side drawer with unread badge count on header bell icon.
  - Background polling every **45 seconds** + on window `focus`; pops a live toast when new unread notifications arrive.
  - Filters: category segmented control (`All`, `Payments`, `Reminders`, `Tickets`, `Notices`) and `Unread only` toggle.
  - One-tap **Mark all read** button, per-notification deep links (`actionUrl`), and mark-read on click.
- **Hub Menu View (`HubMenuView.jsx`):** Shared mobile hub page for `/tenant/account`, `/warden/more`, `/owner/more` featuring user identity card, grouped tinted action rows with live badges, Quick Search, Display Density toggle (Owner), and Log Out.

### Progressive Web App (`public/manifest.webmanifest`, `public/sw.js`, `public/offline.html`, `UIProvider.jsx`)

- **Manifest:** `name: "Warden PG — Smart PG Manager"`, `display: "standalone"`, `orientation: "portrait-primary"`, `background_color: "#F6F7F9"`, `theme_color: "#4F46E5"`, 192px & 512px icons (`any` + `maskable`), and 3 app shortcuts:
  - Payments → `/tenant/payments`
  - Verify Rent → `/warden/verify`
  - Owner Dashboard → `/owner`
- **Service Worker (`warden-pg-shell-v3` / `warden-pg-static-v3`):**
  - Pre-caches `/offline.html`, `/manifest.webmanifest`, `/icons/icon-192.png`, `/icons/icon-512.png`.
  - **NEVER** caches `/api/*` or authenticated HTML pages.
  - Dev-mode guard: skips `/_next/` interception on `localhost`/`127.0.0.1`, and `UIProvider` unregisters stale SWs in non-production.
  - `/_next/static/*`: **cache-first**.
  - `/icons/*` & `/manifest.webmanifest`: **stale-while-revalidate**.
  - Navigation requests (`mode === "navigate"`): **network-first** with `/offline.html` fallback.
  - Update detection: prompts persistent toast `"New version available — Refresh"` that posts `SKIP_WAITING` and reloads cleanly on `controllerchange`.
  - Offline banner: sticky warning bar when `!navigator.onLine`, plus `"Back online"` toast on reconnect.
  - Install banner: captures `beforeinstallprompt` (dismissible via `localStorage`), and detects iOS non-standalone Safari.
- **Resilient API Client (`ApiClient.js`):** 20-second request timeout, `AbortController` cancellation support, plain-object JSON auto-serialization, `FormData` passthrough, and user-friendly status-specific fallback messages.

---

## 6. Tenant Portal Features (`/tenant/*`)

1. **Tenant Home (`/tenant`)**
   - **Rent Wallet Hero Card:** Displays total outstanding rent + electricity balance, subscription status pill (`ACTIVE` / `EXPIRING_SOON` / `OVERDUE` / `CLOSED` / `PAID`), billing cycle range (`DD MMM YYYY – DD MMM YYYY`), due date, pro-rata breakdown note, and CTAs (`Pay Rent Now` / `View Payments` & `Statement`).
   - **Security Deposit Card** (shown when agreed, collected, or refunded deposit > 0): Links to `/tenant/statement#deposit`. Shows status (`PENDING_COLLECTION`, `HELD`, `REFUND_PENDING`, `REFUNDED`), amount, payment mode, and collected date as a **separate refundable fund**.
   - **Pinned PG Notice Alert:** Shows top active announcement (destructive styling if `URGENT`).
   - **Quick-Action Shortcuts:** `Upload Proof` (`/tenant/payments?upload=1`), `Statement` (`/tenant/statement`), `Wi-Fi & Info` (`/tenant/contacts#house`).
   - **Active Complaints List:** Latest open/in-progress/reopened tickets with code, category, subject, and status pill.
   - **Recent Payment Claims:** Latest 5 submitted payment proofs with amount, UTR, receiver (`OWNER`/`WARDEN` QR), date, and status.

2. **Payments & UPI (`/tenant/payments`)**
   - Total outstanding summary card + **Submit Payment Proof** button (also auto-opens on `?upload=1`).
   - **3 Tabs:**
     - **Pay via UPI QR:** Displays active Owner and Warden UPI receivers with receiver name, UPI ID, QR image, **Copy UPI ID** button, **I Paid OWNER/WARDEN** shortcut, and **direct UPI app launch buttons** when `totalDue > 0`:
       - GPay: `tez://upi/pay?...`
       - PhonePe: `phonepe://pay?...`
       - Paytm: `paytmmp://pay?...`
       - Any UPI: `upi://pay?...`
       - Includes `pa` (UPI ID), `pn` (receiver name), `am` (exact amount), `cu=INR`, `tn` (`PG Rent YYYY-MM`).
       - **Return-from-UPI Detection:** Stores intent in `sessionStorage` (`warden_pending_upi_intent`, 30-min TTL). When the app regains focus/visibility, it pre-fills the subscription, receiver, and amount and reminds the tenant to upload their screenshot.
     - **Billing Cycles:** Expandable accordion showing every cycle with base rent, electricity share, paid amount, remaining balance, dates, and pro-rata breakdown.
     - **Submitted Proofs (paginated, 6/page):** Shows amount, UTR or `"Screenshot proof"`, receiver, billing month, rejection reason (if rejected), receipt number, **View Screenshot**, and printable **Receipt** link (`/api/claims/:id/receipt`) for `APPROVED` claims.
   - **Submit Payment Proof Bottom Sheet:** Choose open billing period, receiver (`OWNER` / `WARDEN`), amount in INR, screenshot upload (JPG/PNG/WebP), and 12-digit UTR (optional if screenshot attached; required if no screenshot or policy requires screenshot).
   - **How It Works Popover:** Explains verification flow inline.

3. **Financial Statement (`/tenant/statement`)**
   - Summary KPI cards: `Rent + Elec Billed`, `Approved Payments`, `Pending Verification`, `Net Outstanding`.
   - **Security Deposit Summary (`#deposit`):** Separate fund card showing Agreed Deposit, Currently Held, Refunded, Deductions Retained, collected date, mode, receiver, payment ref, agreed refund terms, and pending payout banner if `REFUND_PENDING`.
   - **Ledger Timeline (paginated, 10/page):** Filterable by `All`, `Rent Paid`, `Deposits`, `Adjustments` with `txRef`, type badge, date, description, and signed `+/-` amount.
   - **Exports:** One-tap **CSV** (`?format=csv`) and **Download Statement** printable HTML (`?format=html`).

4. **Helpdesk (`/tenant/helpdesk`)**
   - **Quick Category Listbox:** `Maintenance`, `Food / Mess`, `Billing Query`, `Leave Notice`, `Private to Owner` (with lock icon).
   - **Raise Complaint Sheet:** Category selector (shows live `noticePeriodDays` reminder when `LEAVE_NOTICE` is selected), priority (`NORMAL` / `URGENT`), subject (3–140 chars), description (5–2000 chars), optional auto-compressed photo upload.
   - **Ticket Cards:** Shows `ticketCode`, urgency pill, `Owner Only` badge when private, attached photo link, staff reply callout, full `history` timeline.
   - **Reopen (48h):** Available for `RESOLVED` tickets within 48 hours of `resolvedAt`.
   - **Escalate to Owner:** Available for non-private, non-resolved tickets (confirmation dialog); flips `isPrivateToOwner = true` and `urgency = "URGENT"`.

5. **Staff Directory & House Info (`/tenant/contacts`)**
   - Lists tenant-visible, non-inactive staff contacts (global + tenant's building) with avatar, role/custom title, duty hours, availability badge, **Call (`tel:`)** button, and **WhatsApp (`https://wa.me/91...?text=...`)** button with pre-filled resident name, room, bed, and PG name.
   - **House Information (`#house`):** Building name/address card, Wi-Fi SSID & password (with show/hide toggle & copy buttons), and expandable **PG Rules & Notice Policy** accordion.

6. **Profile & KYC (`/tenant/profile`)**
   - Identity & stay card showing avatar, phone, room/bed/AC type, `KYC` status badge, monthly rent, security deposit + deposit status badge, and joining date.
   - Editable fields: Email (for rent alerts & PIN recovery), Occupation/College/Company, Guardian Name, Guardian Mobile, Permanent Address.
   - **KYC Section (encrypted, Owner-only access):** Displays masked ID (`XXXX-1234`), link to view uploaded document, optional replacement Govt ID number, and optional PDF/JPG/PNG upload (`preserveOriginal: true`). Updating KYC sets `policeVerificationStatus` to `SUBMITTED`.
   - **Change 4-Digit Login PIN (`#security-pin`):** Current PIN + New PIN + Confirm New PIN; logs out all other devices on success.
   - **Stay History Timeline:** All `TenantStay` records with room/bed, date range, rent, and status.

7. **Account Hub (`/tenant/account`)** — Mobile-friendly grouped navigation menu (`HubMenuView`) linking to Staff Directory, House Info & Wi-Fi, Financial Statement, Profile & KYC, Change Login PIN, Quick Search, and Log Out.

---

## 7. Warden Portal Features (`/warden/*`)

All Warden views honor `assignedBuildingIds` scoping (if non-empty, strictly restricted to assigned buildings; if empty, access to all buildings).

1. **Warden Home (`/warden`)**
   - Quick actions: `Record Expense`, `Meter Reading`.
   - 3 KPI Cards: `Warden Cash Position`, `Warden QR Claims Pending`, `Open Complaints`.
   - Top 5 pending **Warden QR** claims awaiting verification.
   - Top 5 active non-confidential operational complaints.
   - Floor-wise occupancy meter snapshot.

2. **Verify Rent (`/warden/verify`)** — Shared `ClaimsVerifier` (`role="WARDEN"`):
   - Strictly shows **only `paidTo === "WARDEN"`** claims.
   - Filter: `PENDING`, `APPROVED`, `REJECTED`, `ALL`. Paginated (8/page).
   - One-tap copy UTR, **Preview Screenshot** bottom sheet (with full-size link), **Receipt** link for approved claims.
   - Approve with confirmation dialog (records immutable `WARDEN_CASH` ledger entry) or Reject with quick-reason chips (`UTR not found in bank statement`, `Amount mismatch`, `Blurry or incomplete screenshot`, `Duplicate UTR / already claimed`) + custom reason input.

3. **Rooms & Beds (`/warden/rooms`)** — Shared `OccupancyManager` (`role="WARDEN"`):
   - Card grid view and hierarchical `Tree` view (`Floor → Room → Bed`).
   - Building filter, status filter (`ALL`, `VACANT`, `OCCUPIED`, `RESERVED`, `MAINT`), and live autocomplete search (room, bed, tenant, reserved name).
   - Desktop hover card on beds, per-bed action menus, bed inspector sheet.
   - Actions: Reserve bed, cancel reservation, toggle `VACANT`/`MAINTENANCE`, onboard tenant (3-step stepper), shift room (without rent override), checkout tenant (without manual advance adj.), in-person tenant PIN reset.
   - Warden cannot view occupied tenants' phone numbers, cannot delete beds/rooms/accounts, and cannot modify base rent/sharing/AC type.

4. **Complaints (`/warden/complaints`)** — Shared `TicketsManager` (`role="WARDEN"`):
   - Strictly excludes `DIRECT_OWNER` / `isPrivateToOwner: true` tickets at DB query level.
   - Filter: `ALL`, `OPEN`, `IN PROGRESS`, `REOPENED`, `RESOLVED`. Paginated (8/page).
   - Inline photo preview sheet, ticket history timeline, one-tap **Resolve** button, and **Update / Reply** bottom sheet.

5. **Expenses & Petty Cash (`/warden/expenses`)** — Shared `ExpensesManager` (`role="WARDEN"`):
   - Displays Verified Warden Cash Position card (`Warden QR In`, `Approved Out`, `Settled`).
   - Log expenses (forced to `paidFrom: "WARDEN_CASH"` and `approvalStatus: "PENDING"` until Owner approves) with category, description, and optional bill photo.

6. **Meter Readings (`/warden/electricity`)** — Shared `ElectricityManager` (`role="WARDEN"`):
   - Filter by billing month, building, and floor; shows `recorded / total rooms` progress badge.
   - Combobox room search displaying last reading and `"Recorded"` indicator.
   - `previousReading` is **locked** to last verified DB reading for Wardens.
   - Live consumption & bill estimate preview, meter reset/rollover handling, spike/negative warning confirmation dialog (saves as `FLAGGED`), **Save Reading** and **Save & Next Room** batch workflow.
   - Cannot approve/bill readings (Owner-only).

7. **Staff Availability (`/warden/staff`)** — View staff directory, one-tap `tel:` call, and confirm-dialog toggle between `AVAILABLE` and `ON_LEAVE`.

8. **More Hub (`/warden/more`)** — Mobile hub linking to Expenses & Cash, Meter Readings, Staff Availability, Quick Search, and Log Out.

---

## 8. Owner Portal Features (`/owner/*`)

1. **Owner Financial Overview (`/owner`)**
   - Building filter dropdown (shown when >1 building exists) + link to Reports & Excel.
   - 4 KPI Stat cards: `Total Collected` (split Owner vs Warden), `Outstanding Rent` (+ overdue cycles count), `Bed Occupancy` (with utilization meter + Vacant/Reserved breakdown), `Warden Cash Position` (+ approved expenses).
   - 2 real-data Keyframery charts:
     - **Monthly Financial Breakdown (Bar Chart):** Owner QR vs Warden QR vs Outstanding vs Expenses.
     - **Bed Inventory Status (Donut Chart):** Occupied vs Vacant vs Reserved.
   - **Priority Action Queue** (with total pending badge): deep links to Pending Payment Claims (total & Owner count), Private Escalations (`DIRECT_OWNER`), Flagged Meter Readings, and Urgent Complaints.
   - Quick Operations Grid (desktop/tablet): Tenants & Beds, Verify & QR, Electricity, Warden Cash, Audit & Backups, PG Settings.

2. **Buildings & Floor Setup (`/owner/buildings`)**
   - `PropertySwitch` toggle between **Buildings & Floors** and **Tenants & Beds**.
   - Portfolio KPI strip: Total Buildings (rooms & AC count), Total Beds (occupied), Vacant Beds, Occupancy Rate.
   - Building cards with code badge, gender policy (`Boys PG` / `Girls PG` / `Co-Living`), status pill, address, occupancy meter, floors/rooms/vacant counts, AC vs Non-AC badges, monthly rent potential, quick menu (`Edit Building`, `Bulk Add Rooms`, `Delete Building`), and `Manage Floors` CTA.
   - `BuildingFormSheet`: name, auto-suggested uppercase short code, total floors (1–30), gender policy, address, city, landmark, plus optional collapsible **Building Overrides** (Wi-Fi SSID/password, electricity ₹/unit, free units/room, sharing policy, custom house rules, internal notes).
   - `BulkRoomsSheet`: live preview of generated room numbers & bed totals (up to 50 rooms per batch), prefix, start number, count, floor auto-numbering (`G-01..` on Ground Floor, `101..` on Floor 1, etc.), AC/Non-AC toggle, sharing type (`SINGLE`/`DOUBLE`/`TRIPLE`/`QUAD`/`DORM` with custom 2–16 dorm beds), optional suggested rent/bed, attached bathroom & balcony toggles. Automatically skips duplicate room numbers.

3. **Building Detail & Floor Manager (`/owner/buildings/[id]`)**
   - Dynamic breadcrumb title set to building name.
   - Building KPI strip: Occupancy meter, Rooms (AC/Non-AC), Vacant Beds, Rent Potential/mo.
   - Filter bar: `All Rooms`, `AC Only`, `Non-AC`, `Has Vacant Bed`.
   - Floor-wise tabs showing every configured floor (even empty) with room count, AC/Non-AC breakdown, vacant count, and floor-scoped bulk generator link.
   - Room cards with AC/Non-AC badge, sharing badge, rent/bed, occupancy ratio, bath/balcony tags, and room menu (`Edit Room (AC / Rent)`, `Add Extra Bed`, `Manage / Delete Beds`, `Mark Maintenance / Active`, `Delete Room`).
   - Interactive Bed Chips color-coded by status:
     - `VACANT`: tap to open 3-step onboarding stepper directly on that bed.
     - `RESERVED`: tap to onboard.
     - `OCCUPIED`: tap to view tenant summary & shortcuts (also link to Tenants & Beds or Delete Tenant).
     - `MAINTENANCE`: tap to manage/delete bed.
   - Edit Room supports optional `"Update current tenants' monthly rent too"` toggle (OFF by default so signed tenant rents stay untouched).

4. **Tenants, Rooms & Bed Allocation (`/owner/rooms`)**
   - `PropertySwitch` toggle + full `OccupancyManager` (`role="OWNER"`): Card & Tree views, Add Room/Bed, Reserve, Onboard (3-step stepper), Shift Room (with optional rent override & cross-building support), Checkout & Deposit Settlement (with live calculation preview, `Paid Refund Now` vs `Pay Later (Queue)`), In-Person PIN Reset, Delete Tenant (soft-delete sheet with deposit warning), Delete Bed, Delete Room.
   - **Tenant Directory & Statements Table (desktop) / Card Grid (mobile), paginated 10/page:** Avatar, phone, building, room/bed, joining date, security deposit, live outstanding due, status pill, downloadable HTML Statement, View KYC Doc link, and Delete Account action (`View Deleted` shortcut).

5. **Billing, UPI Receivers & Email Logs (`/owner/billing`)**
   - Header actions: **Run Cycle Renewals** (manual catch-up trigger) & **Add UPI QR**.
   - Mobile horizontal quick-link chips to Deposits, Expenses & Cash, Meter Readings, Reports & Excel.
   - **4 Tabs:**
     - **Payment Claims Queue:** Full `ClaimsVerifier` (`role="OWNER"`) showing both `OWNER` and `WARDEN` QR claims.
     - **Rent Cycles:** Lists up to 200 subscriptions (desktop table / mobile cards) with tenant, building/room/bed, period, due date, due amount, status pill, `"No email saved"` badge warning, and one-tap **Send Email Now** button (queues `RENT_INVOICE` email).
     - **Email Log:** KPI summary (`Sent`, `Pending`, `Retrying`, `Dead / Stopped`), status filter segmented control, Refresh button, error messages, and **Retry** button on `FAILED`/`DEAD` non-OTP emails.
     - **UPI Receivers:** Grid of all receivers (active & disabled) with QR preview, active/disabled switch, **Edit UPI / QR** (preserves existing QR if left blank), and **Delete** (blocked if referenced by historical claims).

6. **Security Deposits & Hold Fund (`/owner/deposits`)**
   - Header exports: **CSV** & **Export Excel** (2-sheet `.xlsx`: `Deposit Holders` + `Deposit Transactions`).
   - 4 KPI Cards: `On Hold`, `To Collect`, `Refund Queue` (highlighted if >0), `Refunded` (+ retained total).
   - Search (tenant, phone, room, building) + building filter + refresh.
   - **3 Tabs:**
     - **On Hold:** All tenants with active held deposits, terms, payment mode/ref/receiver, and statement links.
     - **Action Needed:** `PENDING_COLLECTION` rows (**Record Collected** bottom sheet) and `REFUND_PENDING` rows (**Mark Refund Paid** Owner-only bottom sheet).
     - **Ledger:** Complete immutable `SECURITY_DEPOSIT` timeline (`DEPOSIT_RECEIPT`, `ADJUSTMENT`, `DEPOSIT_REFUND`) plus settled account summary.

7. **Electricity & Meter Readings (`/owner/electricity`)** — Full `ElectricityManager` (`role="OWNER"`): can edit `previousReading`, save/flag readings, and **Approve & Attach to Tenant Bills** (updates `Room`/`RoomBed.lastMeterReading`, adds `electricityShare` to each occupant's subscription, re-evaluates status, sends in-app notification).

8. **Expenses & Warden Petty Cash (`/owner/expenses`)** — Full `ExpensesManager` (`role="OWNER"`): can log expenses from `WARDEN_CASH`, `OWNER_DIRECT`, or `PG_BANK` (auto-approved with ledger entry), approve/reject Warden-logged pending expenses, and trigger idempotent **Mark Settled** handover for Warden cash.

9. **Helpdesk & Announcements (`/owner/helpdesk`)**
   - **2 Tabs:**
     - **Resident Tickets:** Full `TicketsManager` (`role="OWNER"`) including confidential `DIRECT_OWNER` tickets.
     - **Announcements (`?tab=notices`):** Publish PG notices (title, message, `INFO`/`URGENT` priority, optional expiry date, pin toggle) and toggle live tenant visibility.

10. **Reports & Excel Export (`/owner/reports`)**
    - Building filter + month picker + **Export 4-Sheet Excel** (`/api/reports?billingMonth=YYYY-MM&format=xlsx&buildingId=...`).
    - 4 KPI Stat cards: `Verified Collections`, `Outstanding Rent`, `Approved Expenses`, `Security Deposit Liability`.
    - Bar chart (`Owner UPI`, `Warden Cash`, `Outstanding`, `Expenses`).
    - Occupancy & Helpdesk Statistics card (bed meter, vacant/reserved, tickets raised/resolved, checkouts this month, urgent tickets).
    - Outstanding Dues table / mobile list (paginated, 8/page).

11. **PG Settings, Warden Logins & Staff Directory (`/owner/settings`)**
    - **3 Tabs (`?tab=policy|wardens|staff`):**
      - **PG Policy:** Accordion sections for Property Info & Wi-Fi; Billing, Payments & Notice Policy (default cycle type, fixed billing day 1–28, grace days 0–15, overdue repeat days 1–14, notice period days, default deposit months 0–12, default collect-deposit switch, allow partial payments, require screenshot, email reminders, + **Test SMTP Email Delivery** button); Electricity Rates & Reminder Schedule (₹/unit, free units/room, split policy, reminder days before due); House Rules (one per line).
      - **Warden Logins:** Create Warden login (name, mobile, optional email, 4-digit PIN), manage **Building Access** (toggle assigned buildings; none checked = all buildings), toggle `ACTIVE`/`INACTIVE` (revokes sessions on deactivate), soft-delete Warden, link to Deleted Accounts.
      - **Staff Directory:** Add tenant-visible contacts (name, role from 8 roles, phone, duty start/end time pickers via `TimeInput`).

12. **Audit History, Archives & Encrypted Backups (`/owner/audit`)**
    - Manual triggers: **Run Month-End Archive** & **Trigger Encrypted Backup** (both confirmation-guarded).
    - Resizable desktop split pane (`Resizable` / mobile stacked):
      - **Offsite Backups & Exports** list (`DB_BACKUP`, `MONTHLY_EXCEL`, `MONTH_END_ARCHIVE`, status, errors).
      - **Scheduled Worker Job Timing (Waterfall)** chart displaying last 8 `JobRun` records with duration bars & status pills.
    - **Activity & Security Audit Timeline** (150 latest logs, client-side filter by action/user/summary, paginated 12/page).

13. **Deleted Accounts & 48h Recovery (`/owner/deleted-accounts`)**
    - KPI strip: `Pending Deletion` (Tenants vs Wardens), `Expiring in < 12h`, `Recovery Window` (48h).
    - Filter by role (`All`, `Tenants`, `Wardens`) + search (name, phone, room).
    - Shows previous status, room/bed, unpaid dues, deleted timestamp/actor/reason, live countdown progress bar, `"Ledger kept"` indicator.
    - Actions: **Recover** (re-attaches previous bed if still vacant, else warns about conflict) and **Delete Forever** (requires typing `"DELETE"` in all caps).

14. **More Hub (`/owner/more`)** — Mobile hub including Display Density toggle (`Standard` / `Compact`).

15. **Dev-Only UI Kit Showcase (`/owner/ui-showcase`)** — Returns `notFound()` in production (`NODE_ENV === "production"`). Showcases advanced `@ui-sdk` widgets (`ColorPicker`, `ImageCropper`, `Menubar`, `Slider`, `TokenInput`, `TriggerMenu`).

---

## 9. Multi-Building Property Hierarchy & Management

Hierarchy: **`Building` → `Room` → `RoomBed`**

- Each `Building` has a unique uppercase `code` (`^[A-Z0-9-]+$`, max 12 chars), `totalFloors` (1–30), `genderPolicy` (`BOYS`, `GIRLS`, `CO_LIVING`), `status` (`ACTIVE`, `MAINTENANCE`, `ARCHIVED`), `isDefault`, and optional per-building setting overrides (`wifiSsid`, `wifiPassword`, `electricityRatePerUnitPaise`, `electricityFreeUnitsPerRoom`, `electricitySharingPolicy`, `houseRules`). Empty/null fields fall back to global `PgSettings` via `getEffectiveSettingsForBuilding()`.
- Room numbers are unique **within a building** (`{ buildingId: 1, roomNumber: 1 }`), so multiple buildings can share `101`, `102`, etc.
- Meter readings are unique **per room per month** (`{ roomId: 1, billingMonth: 1 }` partial unique index).
- Bed numbers are unique **within a room** (`{ roomId: 1, bedNumber: 1 }` partial unique index) and auto-labeled `A..Z`, then `B27`, `B28`, etc.
- Default bed counts per sharing type: `SINGLE: 1`, `DOUBLE: 2`, `TRIPLE: 3`, `QUAD: 4`, `DORM: 6` (customizable 2–16).
- **Bulk Room Creation (`POST /api/buildings/:id/rooms/bulk`):** Up to 50 rooms per request; automatically skips existing room numbers and expands `building.totalFloors` if a higher floor is used.
- **Rent Override Protection:** Beds have `hasRentOverride: Boolean`. Updating a `Room`'s `baseRent` propagates **only** to `VACANT` beds with `hasRentOverride !== true`, and **never** silently alters occupied tenants' negotiated `monthlyRent` unless the Owner explicitly toggles `applyRentToCurrentTenants: true`.
- **Safe Delete Guards:** Buildings, Rooms, and Beds cannot be deleted (and Buildings/Rooms cannot be marked `MAINTENANCE`/`INACTIVE`) while any child bed is `OCCUPIED` or `RESERVED`.
- **Legacy Migration (`npm run migrate:buildings`):** Idempotent script (`scripts/migrate-buildings.js`) that drops legacy global unique indexes (`roomNumber_1_bedNumber_1`, `roomNumber_1_billingMonth_1`), creates a default `PG1` building, groups legacy `RoomBed` docs into `Room` docs, backfills `buildingId`/`buildingName`/`roomId` on `MeterReading`, `User`, `TenantStay`, `Subscription`, `PaymentClaim`, and `Ticket`, and syncs new partial unique indexes.

---

## 10. Financial Engine, Billing Rules & Formulas

### 10.1 Billing Cycles (`src/lib/billing.js`)

Two supported cycle modes (configurable globally as default and per tenant):

- **`ROLLING_ANNIVERSARY` (Default):**
  - Starts on `joiningDate`, ends the day before the next monthly anniversary (clamped to month length via `addMonthsClampedIst`, e.g., Jan 31 → Feb 28).
  - Always charges full `monthlyRentPaise` (`isProRata: false`).
  - `dueDate = cycleStart + paymentGraceDays` (end of IST day, `graceDays` clamped 0–15).
- **`FIXED_FIRST` (Configurable `fixedBillingDay` 1–28):**
  - If `joiningDate.day === fixedBillingDay`: full `monthlyRentPaise`.
  - If `joiningDate.day !== fixedBillingDay`: pro-rated over the actual days in the reference period using half-up integer-paise rounding:
    ```
    baseRent = Math.round((monthlyRentPaise * occupiedDays) / totalCycleDays)
    ```
  - Subsequent renewal cycles start the day after `previousCycleEnd` for full monthly rent.

### 10.2 Subscription Status Evaluation (`evaluateSubscriptionStatus`)

```
totalAmount = max(0, baseRent + electricityShare + previousArrears + adjustments)
outstanding = max(0, totalAmount - paidAmount)
```
- `outstanding <= 0` → **`CLOSED`**
- Current IST day start > `dueDate` end of day → **`OVERDUE`**
- `0 <= daysUntilCycleEnd <= reminderDaysBeforeDue` (default `3`) → **`EXPIRING_SOON`**
- Otherwise → **`ACTIVE`**

### 10.3 Automatic Catch-Up Renewals (`src/lib/services/renewalService.js`)

- Runs daily at 9:00 AM IST and manually via `POST /api/subscriptions`.
- Loops up to `MAX_CATCHUP_CYCLES_PER_TENANT = 24` cycles per active, non-deleted tenant so downtime never skips a billing month.
- Preserves `buildingId`, `buildingName`, `roomId`, `roomNumber`, `bedNumber` snapshots.
- Strictly idempotent via unique index `{ tenantId: 1, cycleStart: 1 }`.

### 10.4 Mid-Cycle Room Shift Rent Adjustment

```
monthlyDiff   = newMonthlyRentPaise - oldMonthlyRentPaise
remainingDays = diffIstDaysInclusive(effectiveDate, cycleEnd)
rentDiffPaise = Math.round((monthlyDiff * remainingDays) / totalCycleDays)
```
If non-zero, updates `openSub.adjustments`, re-evaluates status, and emits an `ADJUSTMENT` ledger entry (`CREDIT` if increase, `DEBIT` if decrease).

### 10.5 Manual UPI Payment Claims (`src/lib/services/billingService.js`)

- Minimum claim: `₹1` (`100` paise). Cannot exceed remaining `outstanding` (`OVERPAYMENT_NOT_ALLOWED`).
- Honors `allowPartialPayments` and `requirePaymentScreenshot` from `PgSettings`.
- Requires an **active** `PaymentReceiver` matching `paidTo` (`OWNER` or `WARDEN`).
- Requires **either** a proof screenshot **or** a valid 12-digit UTR (if UTR is provided, must match `^\d{12}$` and be unique across `PENDING`/`APPROVED` claims).
- Approval is atomic (`findOneAndUpdate` requiring `status: "PENDING"`), increments `Subscription.paidAmount`, generates `RCP-YYYYMMDD-XXXXXX` receipt number, creates an immutable `RENT_COLLECTION` ledger entry (`OWNER_UPI` or `WARDEN_CASH`), re-evaluates subscription status, notifies the tenant in-app, and queues a `PAYMENT_APPROVED` email.
- Rejection requires a reason (min 3 chars), notifies the tenant in-app, and queues `PAYMENT_REJECTED`.

### 10.6 Per-Tenant Security Deposit System (`src/lib/services/depositService.js`)

- The global `securityDepositEnabled` setting only pre-fills the onboarding UI toggle—**each tenant independently chooses whether to hold a deposit**.
- Deposit statuses: `NOT_APPLICABLE`, `PENDING_COLLECTION`, `HELD`, `REFUND_PENDING`, `REFUNDED`, `FORFEITED`.
- Reconciled strictly from `LedgerEntry` rows with `accountBucket: "SECURITY_DEPOSIT"`:
  - `collected`: sum of `DEPOSIT_RECEIPT` (`CREDIT`)
  - `refunded`: sum of `DEPOSIT_REFUND` (`DEBIT`)
  - `retained`: sum of `ADJUSTMENT` (`DEBIT`)
  - `netHeld = max(0, collected - refunded - retained)`
- **Collect Later:** Tenants onboarded with `depositCollectedNow: false` start as `PENDING_COLLECTION`. Later, Owner or Warden can record receipt (`POST /api/deposits/:tenantId/collect`); Warden receipts are forced to `receivedBy: "WARDEN"`.
- Once a `DEPOSIT_RECEIPT` ledger entry exists, direct editing of `User.securityDeposit` via `PATCH /api/tenants/:id` is **blocked** (`409 DEPOSIT_LEDGER_LOCKED`).
- **Refund Pending Payout (`POST /api/deposits/:tenantId/refund`):** Strictly **Owner-only**; atomically flips `REFUND_PENDING` → `REFUNDED` before writing the `DEPOSIT_REFUND` debit ledger entry to prevent double payouts.

### 10.7 Electricity Billing & Roommate Split (`src/lib/electricityCalc.js` & `src/lib/electricity.js`)

- **Consumption:**
  - Normal: `unitsConsumed = currentReading - previousReading`.
  - If `isMeterReset: true`: `unitsConsumed = (resetBaseReading - previousReading) + currentReading` (flagged suspicious if `resetBaseReading < previousReading`).
  - If `currentReading < previousReading` without meter reset: **flagged suspicious**, `unitsConsumed = 0` (never negative).
  - If `unitsConsumed > 2500` (`SPIKE_HIGH_UNITS_THRESHOLD`): **flagged suspicious**.
- **Bill Calculation:**
  - `freeUnitsApplied = min(unitsConsumed, freeUnits)`
  - `billableUnits = max(0, unitsConsumed - freeUnitsApplied)`
  - `totalBillPaise = Math.round(billableUnits * ratePerUnitPaise)` (returns `rateMissing: true` and `null` bill if rate is absent).
- **Roommate Allocation (`allocateElectricityToOccupants`):**
  - Supports `EQUAL_ROOMMATES` (weight = `1`) or `PRORATA_DAYS` (weight = `daysOccupied` overlapping the billing month).
  - Uses **largest-remainder distribution** so the sum of all roommate shares equals `totalBillPaise` to the exact paisa.

### 10.8 Checkout Settlement (`src/lib/checkoutCalc.js` & `tenantLifecycleService.js`)

- Atomically transitions `User.status` from `ACTIVE` → `CHECKED_OUT` **before** emitting any financial entries (prevents concurrent double-checkout duplicate refunds).
- Splits open (non-`CLOSED`) subscriptions into `electricityDuesPaise` and `outstandingRentPaise`.
- Settlement formula:
  ```
  netRefund = securityDeposit + advanceAdjustment - outstandingRent - electricityDues - damages - noticePenalty
  retainedDeductions = min(heldDepositPaise, outstandingRent + electricityDues + damages + noticePenalty)
  ```
- Outcomes:
  - `netRefund > 0` & `refundPaidNow: true` → `refundStatus: "PAID"`, `depositStatus: "REFUNDED"`, emits `ADJUSTMENT` (for retained deductions) + `DEPOSIT_REFUND` ledger debits.
  - `netRefund > 0` & `refundPaidNow: false` → `refundStatus: "PENDING"`, `depositStatus: "REFUND_PENDING"`, emits `ADJUSTMENT` (for retained deductions), queues in **Deposits → Action Needed** for Owner payout.
  - `netRefund === 0` → `refundStatus: "NOT_REQUIRED"`, `depositStatus: "FORFEITED"` (if deposit was held), closes open subscriptions.
  - `netRefund < 0` → `refundStatus: "RECEIVABLE"`, **keeps open subscriptions unclosed** so arrears are preserved!
- Releases bed to `VACANT`, revokes all active sessions, increments `tokenVersion`, records `CHK-YYYYMMDD-XXXXXX` receipt number.

### 10.9 Warden Petty Cash Position & Settlement (`src/lib/services/wardenCashService.js`)

```
cashPosition =
    approvedWardenCollections   (WARDEN_CASH CREDIT: RENT_COLLECTION | ELECTRICITY_COLLECTION)
  - approvedWardenExpenses      (Expense paidFrom=WARDEN_CASH & approvalStatus=APPROVED)
  - recordedSettlements         (WardenSettlement sum)
  + netAdjustments              (WARDEN_CASH ADJUSTMENT | REVERSAL credits minus debits)
```
- **Settlement (`POST /api/warden-cash/settle`, Owner-only):**
  - Requires `idempotencyKey` (8–128 chars, unique index prevents duplicate submission).
  - Enforces `amountPaise <= cashPosition` (`EXCEEDS_CASH_POSITION`).
  - Only marks unsettled `WARDEN_CASH` expenses as `isSettledWithOwner: true` on a **full handover** (`amountPaise === cashPosition`); partial handovers leave expenses unsettled cleanly.
  - Emits immutable `WARDEN_SETTLEMENT` `DEBIT` ledger entry (`WARDEN_CASH`).

---

## 11. Account Lifecycle & 48-Hour Soft-Delete Recovery

Implemented in `src/lib/services/accountDeletionService.js` (Owner-only; cannot delete `OWNER` or self):

1. **Soft Delete (`DELETE /api/accounts/:id`):**
   - Immediately blocks login, sets `status: "DELETED"`, `isDeleted: true`, `deletedAt: now`, `scheduledPurgeAt: now + 48h`, `previousStatus`, `deletedBy`, `deleteReason`.
   - Increments `tokenVersion` and revokes all active `Session` records.
   - If Tenant has an occupied bed, saves `previousBedId` and releases bed to `VACANT`.
   - Records `ACCOUNT_SOFT_DELETED` audit log.
2. **Recover (`POST /api/accounts/:id/restore`):**
   - Allowed only before `scheduledPurgeAt` (returns `410 RECOVERY_EXPIRED` if elapsed).
   - If Tenant's `previousStatus === "ACTIVE"` and `previousBedId` is still `VACANT`, atomically re-attaches bed (`bedReattached: true`). Otherwise restores tenant as `CHECKED_OUT` with `bedConflict: true`.
3. **Permanent Delete (`DELETE /api/accounts/:id/permanent`):**
   - Requires explicit body `{ confirm: "DELETE" }`.
   - Deletes stored KYC file from disk (`kycLocalPath`), detaches any bed pointing to user, deletes `Session`, `Notification`, and `NotificationOutbox` rows for user, deletes `User` document.
   - **Strictly preserves** immutable `LedgerEntry` and `AuditLog` records.
4. **Automatic Purge Worker (`worker/jobs/accountPurge.js`):**
   - Sweeps every **15 minutes** and permanently purges all soft-deleted `TENANT`/`WARDEN` accounts where `scheduledPurgeAt <= now`.

---

## 12. Background Worker & Scheduled Cron Jobs

Standalone PM2 process (`worker/index.js`, `npm run worker`), all scheduled in **`Asia/Kolkata`**. Every job except the outbox processor uses an idempotent MongoDB distributed lease lock (`withJobLock` in `worker/jobs/jobLock.js`, backed by `JobRun`) with stale-lock crash recovery.

| Job | Schedule (IST) | File | Behavior |
| --- | --- | --- | --- |
| **Email Outbox Processor** | Every minute (`* * * * *`) | `worker/jobs/outboxProcessor.js` | Picks up to 25 `PENDING`/`FAILED` emails with `nextRetryAt <= now`, marks `PROCESSING`, sends via SMTP (250ms throttle). Exponential backoff on failure: `min(60, 2^retryCount)` minutes, max `5` retries before marking `DEAD`. Redacts `PIN_RECOVERY` OTP codes after send/dead. |
| **Daily Rent Reminders & Renewals** | Daily 09:00 AM (`0 9 * * *`) | `worker/jobs/dailyReminders.js` | 1) Runs catch-up renewal cycle generation. 2) Auto-expires stale `RESERVED` beds (`reservationExpiresAt < now`). 3) Evaluates open subscriptions and sends 3-stage smart notifications + emails: **`NEW_BILL`** (on `cycleStart`), **`DUE_SOON`** (1 day before `dueDate` when `graceDays >= 2`), **`OVERDUE`** (repeats every `overdueRepeatDays`, capped at `MAX_OVERDUE_EMAILS_PER_CYCLE + 2`). Automatically pauses reminders when a `PENDING` payment claim exists. |
| **Weekly Encrypted DB Backup** | Sunday 02:00 AM (`0 2 * * 0`) | `worker/jobs/weeklyBackup.js` | Runs `mongodump --archive --gzip`, encrypts with AES-256-GCM (`[12B IV][ciphertext][16B Auth Tag]`), uploads as raw Cloudinary resource (`db-backups/`), verifies remote existence, records SHA-256 & `28-day` retention expiry, prunes expired remote backups, removes local temp files. |
| **Month-End Archival & Excel** | Final day of month 11:50 PM (`50 23 28-31 * *` + `isLastDayOfMonthIst`) | `worker/jobs/monthEndArchival.js` | Uploads unarchived `PaymentClaim` proofs, `Ticket` photos, and `Expense` bills to Cloudinary (`archives/YYYY-MM/...`). Verifies remote existence **before** updating DB and pruning local file (never deletes local files on failed upload). Generates & uploads the 4-sheet monthly Excel report (`reports/YYYY-MM/`). |
| **Account Auto-Purge** | Every 15 min (`*/15 * * * *`) | `worker/jobs/accountPurge.js` | Permanently purges soft-deleted `TENANT` and `WARDEN` accounts past their 48-hour recovery window while preserving financial ledgers and audit logs. |

---

## 13. File Uploads, Compression, Emails & Exports

### File Upload Pipeline (`src/lib/upload.js`)

- **Storage Root:** Always outside the app repository (`UPLOAD_ROOT`, default `/var/www/pg-app/uploads` on Linux, `../pg-app-uploads` on Windows). Path structure: `<UPLOAD_ROOT>/YYYY-MM/<category>-<uuid>.<ext>`.
- **Magic-Byte MIME Verification:** Inspects binary headers for JPEG, PNG, WebP, GIF, and PDF (rejects spoofed extensions/headers; allows only JPG, PNG, WebP, and PDF only when `allowPdf: true`).
- **Caps:** 10 MB raw upload cap; 40,000,000 input pixel cap; max 6000×6000 dimensions; single-frame (`pages: 1`).
- **Compression:** Non-PDF images (unless `preserveOriginal: true`, as used for KYC documents) are auto-rotated, resized to max width `1000px`, and compressed to **WebP** stepping qualities `[78, 65, 52, 40, 30]` targeting `<= 80 KB`.
- **Authenticated Delivery (`GET /api/files/[...slug]`):** Serves `kyc`, `claims`, `tickets`, `expenses`, and `qr` with strict RBAC (`assertCanAccessFile`), `Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=300`, `attachment` for PDFs, `inline` for images. Falls back to `https://res.cloudinary.com` redirect if local file was archived/pruned.
- **Path Traversal Protection:** `resolveSafeUploadPath` enforces resolved path stays strictly inside `UPLOAD_ROOT`.

### Email Templates (`src/lib/mailer.js` & `src/lib/services/rentEmailService.js`)

All emails escape HTML entities, sanitize URLs to `http:`/`https:`, and strip CRLF from headers (`to`, `subject`, `replyTo`).

| Template | Trigger | Key Contents |
| --- | --- | --- |
| `PIN_RECOVERY` | Recovery request | 6-digit OTP code, 15-min expiry notice (redacted from DB after send/dead) |
| `RENT_INVOICE` / `RENT_REMINDER` | Daily 9 AM worker or Owner manual send | Branded HTML invoice with stage badge (`New Rent Bill` / `Friendly Reminder` / `Overdue`), billing period & due date, itemized rent/electricity/arrears/adjustments/paid-so-far rows, active UPI IDs, `"Pay & Upload Proof"` CTA |
| `PAYMENT_APPROVED` | Claim approved | Amount, UTR, billing month, receipt number, remaining due |
| `PAYMENT_REJECTED` | Claim rejected | Amount, UTR, billing month, staff rejection reason |
| `WELCOME_TENANT` | Tenant onboarding | Room/bed assignment, monthly rent, initial due, app login URL |
| `SMTP_TEST` | Owner Settings test button | Server verification timestamp (sent synchronously, rate-limited 3/min) |

### Reports, Receipts & Exports

- **Monthly Management Workbook (`GET /api/reports?format=xlsx`, 4 sheets):**
  1. `Rent & Electricity` — subscriptions, UTRs, archive links, totals (`SUM` formulas, `₹#,##0.00`, autofilter)
  2. `Expenses & Settlements` — expenses + Warden cash settlement sub-table
  3. `Complaints & Queries` — full Owner-level log (including `DIRECT_OWNER`)
  4. `Checkouts & Deposits` — itemized checkout settlements & net refunds
  - Formula injection protection: prefixes values starting with `=`, `+`, `-`, `@`, `\t`, `\r` with `'`.
- **Deposits Workbook (`GET /api/deposits?format=xlsx`, 2 sheets):** `Deposit Holders` + `Deposit Transactions` (also available as `format=csv`).
- **Tenant Financial Statement (`GET /api/tenants/:id/statement`):** JSON, CSV (`?format=csv`, formula-safe), and printable HTML (`?format=html`, strict CSP).
- **Printable Rent Receipt (`GET /api/claims/:id/receipt`):** Branded HRA-ready HTML receipt (`VERIFIED & PAID` badge, receipt number, UTR, verifier, IST timestamp; `?download=1` sets attachment disposition; strict CSP; available only for `APPROVED` claims).

---

## 14. Database Schema Reference (22 MongoDB Collections)

| # | Model (`Collection`) | Purpose & Key Fields / Enums | Key Indexes & Guards |
| --- | --- | --- | --- |
| 1 | `Building` (`buildings`) | `name`, `code` (uppercase), `address`, `city`, `landmark`, `totalFloors` (1–30), `genderPolicy` (`BOYS`/`GIRLS`/`CO_LIVING`), `status` (`ACTIVE`/`MAINTENANCE`/`ARCHIVED`), `isDefault`, optional Wi-Fi/electricity/rules overrides | Unique `{ code }`; `{ status, name }` |
| 2 | `Room` (`rooms`) | `buildingId`, `floor`, `roomNumber`, `sharingType` (`SINGLE`/`DOUBLE`/`TRIPLE`/`QUAD`/`DORM`), `roomType` (`AC`/`NON_AC`), `baseRent` (paise), `attachedBathroom`, `hasBalcony`, `lastMeterReading`, `status` (`ACTIVE`/`MAINTENANCE`/`INACTIVE`) | Unique `{ buildingId, roomNumber }`; `{ buildingId, floor, roomType }`; `{ buildingId, status }` |
| 3 | `RoomBed` (`rooms_beds`) | `buildingId`, `roomId`, `floor`, `roomNumber`, `bedNumber`, `sharingType`, `roomType`, `baseRent` (paise), `hasRentOverride`, `status` (`VACANT`/`RESERVED`/`OCCUPIED`/`MAINTENANCE`), `currentTenantId`, reservation fields, `lastMeterReading` | Partial unique `{ roomId, bedNumber }`; partial unique `{ currentTenantId }`; `{ status, reservationExpiresAt }` |
| 4 | `User` (`users`) | `name`, `phone` (10-digit Indian), `email`, `pinHash` (hidden), `role` (`OWNER`/`WARDEN`/`TENANT`), `status` (`ACTIVE`/`RESERVED`/`CHECKED_OUT`/`SUSPENDED`/`INACTIVE`/`DELETED`), profile/guardian, `kycIdEncrypted` (hidden), `kycIdMasked`, `kycDocUrl`, `kycLocalPath` (hidden), `policeVerificationStatus` (`PENDING`/`SUBMITTED`/`VERIFIED`/`REJECTED`), stay snapshot, `assignedBuildingIds`, deposit fields (`depositStatus`, `depositTerms`, mode/ref/receiver), `billingCycleType` (`FIXED_FIRST`/`ROLLING_ANNIVERSARY`), `tokenVersion`, lockout/recovery fields (hidden), soft-delete fields (`isDeleted`, `deletedAt`, `scheduledPurgeAt`, `previousStatus`, `previousBedId`) | Unique `{ phone }`; sparse `{ email }`; `{ role, status }`; `{ currentBuildingId, status }`; `{ isDeleted, scheduledPurgeAt }` |
| 5 | `Session` (`sessions`) | `jti`, `userId`, `role`, `expiresAt`, `revokedAt`, `userAgent`, `ipAddress` | Unique `{ jti }`; `{ userId, revokedAt }`; TTL `{ expiresAt }` (`expireAfterSeconds: 0`) |
| 6 | `TenantStay` (`tenant_stays`) | `tenantId`, `buildingId`/`Name`, `roomId`, `roomBedId`, `floor`, `roomNumber`, `bedNumber`, `checkInDate`, `checkOutDate`, `status` (`ACTIVE`/`TRANSFERRED`/`CHECKED_OUT`), `monthlyRent`, `securityDeposit`, `depositStatus`, `depositTerms`, `billingCycleType`, `transferReason`, embedded `checkoutSettlement` | `{ tenantId, status, checkInDate: -1 }`; `{ roomNumber, checkInDate: -1 }` |
| 7 | `Subscription` (`subscriptions`) | `tenantId`, `stayId`, `buildingId`/`Name`, `roomId`, `roomNumber`, `bedNumber`, `billingMonth` (`YYYY-MM`), `cycleStart`, `cycleEnd`, `dueDate`, `baseRent`, `proRataDays`, `totalCycleDays`, `isProRata`, `proRataBreakdown`, `electricityShare`, `previousArrears`, `adjustments`, `totalAmount`, `paidAmount`, `status` (`ACTIVE`/`EXPIRING_SOON`/`OVERDUE`/`CLOSED`), `lastReminderSentAt`, `reminderCount` | Unique `{ tenantId, cycleStart }`; `{ tenantId, billingMonth }`; `{ status, cycleEnd }`; `{ billingMonth, status }` |
| 8 | `LedgerEntry` (`ledger_entries`) | `txRef`, `type` (`RENT_COLLECTION`, `ELECTRICITY_COLLECTION`, `DEPOSIT_RECEIPT`, `DEPOSIT_REFUND`, `ADVANCE_RECEIPT`, `ADVANCE_ADJUSTMENT`, `EXPENSE`, `WARDEN_SETTLEMENT`, `ADJUSTMENT`, `REVERSAL`), integer-paise `amount`, `direction` (`CREDIT`/`DEBIT`), `accountBucket` (`OWNER_UPI`, `WARDEN_CASH`, `SECURITY_DEPOSIT`, `EXPENSE_OUTFLOW`, `GENERAL`), references, `billingMonth`, `createdBy`, `verifiedBy`, `occurredAt`, `description`, `reversalOfEntryId` | **Immutable pre-hooks** block all updates/deletes; unique `{ txRef }`; partial unique `{ claimId, type }`, `{ expenseId, type }`, `{ reversalOfEntryId }` |
| 9 | `PaymentClaim` (`payment_claims`) | `subscriptionId`, `tenantId`, `tenantName`, `buildingId`/`Name`, `roomNumber`, `bedNumber`, `billingMonth`, `amountPaid` (≥100 paise), `paidTo` (`OWNER`/`WARDEN`), `receiverId`, `utrNumber` (optional 12-digit), `localFilePath` (hidden), `cloudinaryUrl`/`PublicId`, `isArchived`, `mimeType`, `fileSize`, `status` (`PENDING`/`APPROVED`/`REJECTED`), `verifiedBy`, `verifiedAt`, `rejectionReason`, `receiptNumber` | Partial unique `{ utrNumber }` when `status in [PENDING, APPROVED]` and `utrNumber > ""` |
| 10 | `PaymentReceiver` (`payment_receivers`) | `role` (`OWNER`/`WARDEN`), `receiverName`, `upiId`, `qrImageUrl`, `localQrPath` (hidden), `isActive`, `updatedBy` | `{ role, isActive }` |
| 11 | `MeterReading` (`meter_readings`) | `buildingId`/`Name`, `roomId`, `roomNumber`, `billingMonth`, `previousReading`, `currentReading`, `isMeterReset`, `resetBaseReading`, `unitsConsumed`, `freeUnitsApplied`, `billableUnits`, `ratePerUnitPaise`, `totalBillPaise`, `isSuspicious`, `suspiciousReason`, `status` (`RECORDED`/`FLAGGED`/`APPROVED`/`BILLED`), `allocations[]`, `recordedBy`, `approvedBy`, `approvedAt`, `notes` | Partial unique `{ roomId, billingMonth }`; `{ buildingId, billingMonth }`; `{ billingMonth, status }` |
| 12 | `Expense` (`expenses`) | `billingMonth`, `buildingId`/`Name`, `amount` (≥100 paise), `category` (`MAINTENANCE`/`WATER_UTILITIES`/`GROCERIES_MESS`/`HOUSEKEEPING`/`OTHER`), `paidFrom` (`WARDEN_CASH`/`OWNER_DIRECT`/`PG_BANK`), `note`, `localBillPhotoPath` (hidden), `cloudinaryUrl`/`PublicId`, `isArchived`, `isSettledWithOwner`, `settlementId`, `loggedBy`, `approvalStatus` (`PENDING`/`APPROVED`/`REJECTED`), `approvedBy`/`At`, `rejectionReason` | `{ billingMonth, paidFrom, approvalStatus }`; `{ isSettledWithOwner, paidFrom }` |
| 13 | `WardenSettlement` (`warden_settlements`) | `wardenId`, `amount` (≥100 paise), `settledAt`, `referenceNumber`, `idempotencyKey`, `settledBy`, `note`, `expenseIdsSettled[]` | Unique `{ idempotencyKey }`; unique `{ referenceNumber }`; `{ settledAt: -1 }` |
| 14 | `Ticket` (`tickets`) | `ticketCode`, `tenantId`, `tenantName`, `buildingId`/`Name`, `roomNumber`, `bedNumber`, `monthKey`, `category` (`MAINTENANCE`/`FOOD_MESS`/`BILLING_QUERY`/`LEAVE_NOTICE`/`DIRECT_OWNER`), `isPrivateToOwner`, `urgency` (`NORMAL`/`URGENT`), `subject`, `description`, `localImagePath` (hidden), `cloudinaryUrl`/`PublicId`, `isArchived`, `status` (`OPEN`/`IN_PROGRESS`/`RESOLVED`/`REOPENED`), `assignedTo`, `staffReply`, `resolvedBy`/`At`, `reopenedAt`, `history[]` | `pre("validate")` forces `isPrivateToOwner = true` for `DIRECT_OWNER`; unique `{ ticketCode }` |
| 15 | `StaffContact` (`staff_contacts`) | `name`, `role` (`OWNER`/`WARDEN`/`COOK`/`HOUSEKEEPING`/`SECURITY`/`ELECTRICIAN`/`PLUMBER`/`OTHER`), `buildingId`/`Name`, `customTitle`, `callNumber`, `whatsappNumber`, `allowCall`, `allowWhatsapp`, `visibleToTenants`, `dutyHours`, `status` (`AVAILABLE`/`ON_LEAVE`/`INACTIVE`), `displayOrder` | `{ visibleToTenants, status, displayOrder }` |
| 16 | `Announcement` (`announcements`) | `title`, `message`, `priority` (`INFO`/`URGENT`), `isPinned`, `isActive`, `buildingIds[]` (empty = all buildings), `createdBy`, `expiresAt` | `{ isActive, isPinned: -1, createdAt: -1 }`; `{ expiresAt }` |
| 17 | `Notification` (`notifications`) | `userId`, `title`, `message`, `category` (`PAYMENT`/`COMPLAINT`/`ANNOUNCEMENT`/`ROOM`/`ACCOUNT`/`REMINDER`), `relatedEntityType`/`Id`, `actionUrl`, `isRead`, `readAt` | `{ userId, isRead, createdAt: -1 }`; `{ userId, category, createdAt: -1 }` |
| 18 | `NotificationOutbox` (`notification_outbox`) | `recipientUserId`, `recipientEmail`, `channel` (`EMAIL`/`IN_APP`), `template`, `subject`, `payload`, `relatedEntityType`/`Id`, `idempotencyKey`, `status` (`PENDING`/`PROCESSING`/`SENT`/`FAILED`/`DEAD`), `retryCount`, `maxRetries` (5), `nextRetryAt`, `lastError`, `sentAt` | `{ status, nextRetryAt }`; sparse unique `{ idempotencyKey }` |
| 19 | `AuditLog` (`audit_logs`) | `actorId`, `actorRole`, `actorName`, `action`, `entityType`, `entityId`, `summary`, `metadata` (redacted), `ipAddress`, `userAgent` | `{ createdAt: -1 }`; `{ action, createdAt: -1 }`; `{ entityType, entityId, createdAt: -1 }` |
| 20 | `PgSettings` (`pg_settings`) | Singleton (`singletonKey: "DEFAULT"`): `pgName`, `address`, `city`, `contactPhone`/`Email`, `wifiSsid`/`Password`, `houseRules[]`, `defaultBillingCycleType`, `fixedBillingDay`, `paymentGraceDays`, `overdueRepeatDays`, `securityDepositEnabled`, `defaultSecurityDepositMonths`, `noticePeriodDays`, `noticePenaltyDays`, `electricityRatePerUnitPaise`, `electricityFreeUnitsPerRoom`, `electricitySharingPolicy`, `allowPartialPayments`, `requirePaymentScreenshot`, `reminderDaysBeforeDue`, `emailNotificationsEnabled`, `updatedBy` | Unique `{ singletonKey }` |
| 21 | `JobRun` (`job_runs`) | `jobName`, `runKey`, `status` (`RUNNING`/`COMPLETED`/`FAILED`), `startedAt`, `finishedAt`, `lockedUntil`, `attempts`, `summary`, `errorMessage` | Unique `{ runKey }`; `{ jobName, startedAt: -1 }` |
| 22 | `BackupRecord` (`backup_records`) | `backupKey`, `type` (`DB_BACKUP`/`MONTH_END_ARCHIVE`/`MONTHLY_EXCEL`), `billingMonth`, `cloudinaryUrl`/`PublicId`, `sizeBytes`, `sha256`, `status` (`PENDING`/`VERIFIED`/`FAILED`/`EXPIRED_PRUNED`), `retentionExpiresAt`, `details`, `errorMessage`, `triggeredBy` | Unique `{ backupKey }`; `{ type, createdAt: -1 }`; `{ retentionExpiresAt, status }` |

---

## 15. API Endpoint Reference (60 Route Files)

Standard response envelope (`src/lib/apiResponse.js`):
```json
{ "success": true, "message": "Success", "errorCode": null, "data": { ... } }
```

### Health & Auth
| Method | Endpoint | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | DB connectivity state, `appVersion`, timestamp |
| `POST` | `/api/auth/login` | Public | Mobile + 4-digit PIN login; sets 30-day HTTP-only cookie |
| `POST` | `/api/auth/logout` | Public (same-origin) | Revokes DB session and clears cookie |
| `GET` | `/api/auth/me` | Authenticated | Current sanitized user, `unreadNotifications`, `navBadges` |
| `POST` | `/api/auth/pin-change` | Authenticated | Self-service PIN change; revokes all other sessions |
| `POST` | `/api/auth/pin-reset` | `OWNER`, `WARDEN` | In-person PIN reset (Warden: Tenants in assigned buildings) |
| `POST` | `/api/auth/recovery/request` | Public (same-origin) | Queue 6-digit email OTP (15 min TTL) |
| `POST` | `/api/auth/recovery/confirm` | Public (same-origin) | Verify OTP (max 5 tries) & reset PIN; revokes all sessions |

### Accounts & Staff Users
| Method | Endpoint | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/accounts/deleted` | `OWNER` | List soft-deleted Tenant/Warden accounts (`?role=`, `?search=`) |
| `DELETE` | `/api/accounts/:id` | `OWNER` | Soft-delete Tenant/Warden (48h grace window, releases bed) |
| `POST` | `/api/accounts/:id/restore` | `OWNER` | Restore account within 48h (re-attaches vacant bed or reports conflict) |
| `DELETE` | `/api/accounts/:id/permanent` | `OWNER` | Permanent delete (`{ confirm: "DELETE" }`), retains ledger/audit |
| `GET/POST/PATCH` | `/api/users/warden` | `OWNER` | List, create, activate/deactivate, and assign buildings to Warden logins |

### Buildings, Rooms, Beds & Reservations
| Method | Endpoint | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/buildings` | `OWNER`, `WARDEN` | List buildings with aggregated KPIs (`?includeArchived=true` Owner only) |
| `POST` | `/api/buildings` | `OWNER` | Create new building |
| `GET` | `/api/buildings/:id` | `OWNER`, `WARDEN` | Building detail tree (floors → rooms → beds) |
| `PATCH/DELETE` | `/api/buildings/:id` | `OWNER` | Edit building / delete empty building |
| `POST` | `/api/buildings/:id/rooms` | `OWNER` | Create single room + auto-generated beds |
| `POST` | `/api/buildings/:id/rooms/bulk` | `OWNER` | Bulk create up to 50 rooms + beds on a floor |
| `GET` | `/api/rooms` | `OWNER`, `WARDEN` | List beds with filters (`?buildingId=`, `?floor=`, `?roomType=`, `?status=`) |
| `POST` | `/api/rooms` | `OWNER` | Create single bed (creates parent room if needed) |
| `PATCH` | `/api/rooms/:id` | `OWNER`, `WARDEN` | Update bed status (Owner also rent/override/sharing/AC) |
| `DELETE` | `/api/rooms/:id` | `OWNER` | Delete vacant/maintenance bed |
| `PATCH` | `/api/rooms/entity/:roomId` | `OWNER`, `WARDEN` | Update room entity (propagates to child beds) |
| `DELETE` | `/api/rooms/entity/:roomId` | `OWNER` | Delete empty room & its beds |
| `POST/DELETE` | `/api/rooms/entity/:roomId/beds` | `OWNER` | Add extra bed to room / remove vacant bed (`?bedId=`) |
| `POST` | `/api/reservations` | `OWNER`, `WARDEN` | Atomically reserve a vacant bed + log advance |
| `DELETE` | `/api/reservations/:bedId` | `OWNER`, `WARDEN` | Cancel reservation & release bed (`?reason=`) |

### Tenants
| Method | Endpoint | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/tenants` | `OWNER`, `WARDEN` | List tenants (`?status=`, `?buildingId=`) with live `outstandingPaise` |
| `POST` | `/api/tenants` | `OWNER`, `WARDEN` | Onboard tenant (JSON or multipart with `kycDocument`) |
| `GET/PATCH` | `/api/tenants/:id` | Self, `OWNER`, `WARDEN` | Profile, stays, KYC upload/update, Owner rent/cycle updates |
| `POST` | `/api/tenants/:id/shift` | `OWNER`, `WARDEN` | Shift active tenant to vacant bed (mid-cycle rent adjustment) |
| `POST` | `/api/tenants/:id/checkout` | `OWNER`, `WARDEN` | Atomic checkout & itemized deposit settlement |
| `GET` | `/api/tenants/:id/statement` | Self, `OWNER`, `WARDEN` | Tenant financial statement (`?format=json|csv|html`) |

### Billing, Claims, Receivers & Deposits
| Method | Endpoint | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/subscriptions` | Authenticated | List billing cycles (role-scoped; `?status=`, `?billingMonth=`, `?buildingId=`) |
| `POST` | `/api/subscriptions` | `OWNER` | Trigger catch-up renewal cycle generation |
| `GET` | `/api/claims` | Authenticated | List payment claims (role/building-scoped; `?status=`, `?buildingId=`) |
| `POST` | `/api/claims` | `TENANT` | Submit manual UPI payment proof (JSON or multipart `screenshot`) |
| `POST` | `/api/claims/:id/verify` | `OWNER`, `WARDEN` | Atomically approve/reject (`WARDEN`: `WARDEN` QR only) |
| `GET` | `/api/claims/:id/receipt` | Self, `OWNER`, `WARDEN` | Printable HTML rent receipt (`?download=1`) for approved claims |
| `GET` | `/api/receivers` | Authenticated | List active UPI receivers (Owner sees disabled too) |
| `POST` | `/api/receivers` | `OWNER` | Create UPI receiver + optional QR image (deactivates prior active of same role) |
| `PATCH/DELETE` | `/api/receivers/:id` | `OWNER` | Edit/toggle receiver or delete unused receiver |
| `GET` | `/api/deposits` | `OWNER` | Deposit overview & ledger (`?buildingId=`, `?status=`, `?search=`, `?format=json|csv|xlsx`) |
| `POST` | `/api/deposits/:tenantId/collect` | `OWNER`, `WARDEN` | Record pending/additional deposit receipt |
| `POST` | `/api/deposits/:tenantId/refund` | `OWNER` | Mark `REFUND_PENDING` deposit refund as paid |

### Electricity, Expenses & Warden Cash
| Method | Endpoint | Roles | Purpose |
| --- | --- | --- | --- |
| `GET/POST` | `/api/electricity` | `OWNER`, `WARDEN` | List/record monthly meter readings (`?billingMonth=`, `?buildingId=`) |
| `POST` | `/api/electricity/:id/approve` | `OWNER` | Approve reading, update meter snapshot, attach shares to tenant bills |
| `GET/POST` | `/api/expenses` | `OWNER`, `WARDEN` | List/log expenses (multipart `billPhoto`; `?billingMonth=`, `?status=`, `?buildingId=|SHARED`) |
| `PATCH` | `/api/expenses/:id` | `OWNER` | Approve/reject pending expense (creates ledger debit on approve) |
| `GET` | `/api/warden-cash` | `OWNER`, `WARDEN` | Live verified Warden cash position & settlement history |
| `POST` | `/api/warden-cash/settle` | `OWNER` | Idempotent handover settlement (`<= cashPosition`) |

### Helpdesk, Notices, Staff, Emails, Settings & System
| Method | Endpoint | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/tickets` | Authenticated | List tickets (DB-scoped; `?status=`, `?buildingId=`) |
| `POST` | `/api/tickets` | `TENANT` | Raise ticket (multipart optional `image`) |
| `PATCH` | `/api/tickets/:id` | Authenticated | Tenant: `REOPEN` (48h) / `ESCALATE_TO_OWNER`; Staff: update status/reply/assignee |
| `GET` | `/api/announcements` | Authenticated | List announcements (Owner: all; Tenant/Warden: active & building-scoped) |
| `POST` | `/api/announcements` | `OWNER` | Publish notice & notify Tenants/Wardens |
| `PATCH` | `/api/announcements/:id` | `OWNER` | Edit, pin, toggle active, or set expiry |
| `GET` | `/api/staff` | Authenticated | List staff directory (Tenant: visible non-inactive, building-scoped) |
| `POST` | `/api/staff` | `OWNER` | Add staff contact |
| `PATCH` | `/api/staff/:id` | `OWNER`, `WARDEN` | Warden: toggle `status` only; Owner: full edit |
| `GET` | `/api/dashboard` | Authenticated | Role-specific dashboard payload (`?buildingId=` for Owner) |
| `GET` | `/api/reports` | `OWNER` | Monthly analytics JSON or 4-sheet Excel (`?billingMonth=`, `?buildingId=`, `?format=json|xlsx`) |
| `GET` | `/api/settings` | Authenticated | Role-filtered PG settings (Tenant receives building overrides) |
| `PATCH` | `/api/settings` | `OWNER` | Update global PG settings |
| `GET/PATCH` | `/api/notifications` | Authenticated | List own notifications (`?category=`, `?unreadOnly=`) / mark read or all read |
| `GET` | `/api/emails/outbox` | `OWNER` | Outbox delivery logs & counts (`?status=`) |
| `POST` | `/api/emails/outbox/:id/retry` | `OWNER` | Re-queue failed/dead non-OTP email |
| `POST` | `/api/emails/send-rent` | `OWNER` | Manually queue `RENT_INVOICE` email for a subscription |
| `POST` | `/api/emails/test` | `OWNER` | Send synchronous SMTP test email (3/min limit) |
| `GET` | `/api/audit-logs` | `OWNER` | Security/operational audit logs (`?action=`, `?limit=10..200`) |
| `GET/POST` | `/api/backups` | `OWNER` | List backups/job runs; trigger `RUN_BACKUP` or `RUN_ARCHIVE` |
| `GET` | `/api/files/[...slug]` | Authenticated | Authorized proxy for `kyc`, `claims`, `tickets`, `expenses`, `qr` |

---

## 16. Security Architecture & Hardening

- **PIN & OTP Hashing:** Node `crypto.scryptSync` (16-byte random salt, 64-byte key) with `crypto.timingSafeEqual` verification.
- **Encryption at Rest:**
  - **KYC ID numbers:** AES-256-GCM (`KYC_ENCRYPTION_KEY`, 32 bytes / 64 hex chars), stored as `iv:tag:ciphertext`, displayed masked (`XXXX-1234`).
  - **Database backups:** AES-256-GCM (`BACKUP_ENCRYPTION_KEY`, 32 bytes / 64 hex chars), binary format `[12B IV][ciphertext][16B Auth Tag]`, SHA-256 recorded.
- **Session Revocation:** Every token carries `jti` (matched to MongoDB `Session.revokedAt === null`) and `tv` (`User.tokenVersion`), enabling instant global logout on PIN reset, deactivation, checkout, or soft delete.
- **HTTP Security Headers (`next.config.mjs` & `deploy/nginx.conf`):**
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains` (Nginx)
  - Strict CSP allowing `'self'` and `https://res.cloudinary.com` images, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`.
  - `/sw.js` served with `Cache-Control: no-cache, no-store, must-revalidate` and `Service-Worker-Allowed: /`.
  - `poweredByHeader: false`.
- **Input & Injection Protections:** Zod validation on API and client, CSRF same-origin enforcement on mutating routes, HTML escaping & strict CSP on printable HTML statements/receipts, email HTML/URL/header sanitization, CSV/Excel formula-injection neutralization, magic-byte file type checks, `UPLOAD_ROOT` path-traversal checks, and `AuditLog` key redaction (`pin`, `pinHash`, `recoveryCode`, `kycIdNumber`, `password`, `smtpPass`, etc.).
- **Concurrency Safety:** Atomic conditional `findOneAndUpdate` guards for bed reservations, onboarding, claim verification, expense approval, meter approval, deposit refund payouts, tenant checkouts, and distributed cron job locks.

---

## 17. Environment Variables, Scripts & Deployment

### Environment Variables (`.env.example`)

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development` or `production` |
| `APP_URL` | Public HTTPS URL used in email links |
| `APP_VERSION` | App version reported by `/api/health` (`1.0.0`) |
| `TZ` | `Asia/Kolkata` |
| `MONGODB_URI` | Local MongoDB URI (`mongodb://127.0.0.1:27017/pg_manager`) |
| `JWT_SECRET` | Random secret ≥ 32 chars (required in production) |
| `KYC_ENCRYPTION_KEY` | 64-char hex (32 bytes) for AES-256-GCM KYC encryption |
| `BACKUP_ENCRYPTION_KEY` | 64-char hex (32 bytes) for AES-256-GCM DB backups |
| `UPLOAD_ROOT` | Absolute upload dir outside repo (`/var/www/pg-app/uploads`) |
| `BACKUP_TMP_DIR` | Temp dir for backup archives (`/var/www/pg-app/tmp-backups`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Nodemailer SMTP credentials (Gmail App Password or SMTP provider) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_BASE_FOLDER` | Cloudinary offsite archive & backup storage (`warden-pg`) |
| `SEED_OWNER_NAME`, `SEED_OWNER_PHONE`, `SEED_OWNER_EMAIL`, `SEED_OWNER_PIN` | Bootstrap owner config used only by `scripts/seed.js` |

### NPM & Utility Scripts

| Command / Script | Purpose |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` / `npm start` | Build and start production Next.js server |
| `npm run worker` | Start `node-cron` background worker (`worker/index.js`) |
| `npm run lint` | Run ESLint (`next lint`) |
| `npm test` / `npm run test:watch` | Run Vitest suite |
| `npm run seed` (`scripts/seed.js`) | Bootstrap initial `OWNER` account + default `PgSettings` |
| `npm run migrate:buildings` (`scripts/migrate-buildings.js`) | Idempotent migration from single-building to `Building → Room → RoomBed` |
| `npm run restore-backup` (`scripts/restore-backup.js`) | Decrypt `.gz.enc` backup (`--verify-only` to test, `--drop` to restore via `mongorestore`) |
| `node scripts/clear-db.js` | Dry-run safe wipe tool keeping exactly 1 active `OWNER` login; requires `--confirm --db=<name>` (and `--allow-production` if prod) |

### Production Deployment (`ecosystem.config.cjs`, `deploy/nginx.conf`, `deploy/DEPLOYMENT.md`)

- **PM2 Processes (fork mode, `TZ=Asia/Kolkata`, `autorestart: true`):**
  - `warden-pg-web` — Next.js on `127.0.0.1:3000`, `max_memory_restart: "512M"`
  - `warden-pg-worker` — `worker/index.js`, `max_memory_restart: "384M"`
- **Nginx:** Redirects HTTP → HTTPS, TLS 1.2/1.3, `client_max_body_size 12M`, HSTS & security headers, WebSocket-ready proxy to `127.0.0.1:3000`, `proxy_read_timeout 60s`.

---

## 18. Design System & UI Component Library

- **Palette (`src/app/globals.css`):** Light canvas (`#F6F7F9`), crisp white surface (`#FFFFFF`), slate borders (`#E2E8F0`), Indigo primary (`#4F46E5`, hover `#4338CA`, soft `#EEF2FF`), Emerald success (`#047857`), Amber warning (`#B45309`), Rose danger (`#E11D48`), Sky info (`#0369A1`).
- **Typography:** `Inter` (`--font-sans`) for body/UI, `Plus Jakarta Sans` (`--font-jakarta`) for headings/display, `tabular-nums` on all currency figures, phone numbers, UTRs, dates, and counters.
- **Motion System:** Driven by `@ui-sdk` / Keyframery spring curves via `data-motion="calm"` on `<html>` (supports `subtle`, `calm`, `snappy`, `springy`, `playful`) and full `prefers-reduced-motion` support.
- **Display Density:** Persistent user preference (`warden-pg-density`) toggling `comfortable` vs `compact` card padding.
- **Component Architecture:**
  - `src/components/keyframery/` (53 components wrapping `@ui-sdk/react` primitives)
  - `src/components/ui/Primitives.jsx`, `FormControls.jsx`, `DataDisplay.jsx` (shared app wrappers: `BottomSheet`, `ConfirmDialog`, `AppTabs`, `AppSegmentedControl`, `AppPagination`, `AppTimeline`, `AppMeter`, `AppProgress`, `StatusPill`, `SkeletonCard`, `EmptyState`, `ErrorState`, `AppAvatar`, `AppTooltip`, `AppDrawer`, `InputField`, `PasswordField`, `OtpField`, `NumberField`, `SelectField`, `ComboboxField`, `DatePickerField`, `FileInputField`, `RadioGroupField`, `SwitchField`, `CheckboxField`, `TextareaField`).
  - `src/components/features/` (9 domain modules: `BuildingFormSheet`, `BulkRoomsSheet`, `ClaimsVerifier`, `ElectricityManager`, `ExpensesManager`, `OccupancyManager`, `OnboardingStepperForm`, `SoftDeleteAccountSheet`, `TicketsManager`).

---

## 19. Automated Test Suite (14 Test Files)

Run with `npm test` (Vitest + `mongodb-memory-server`):

| Test File | What It Verifies |
| --- | --- |
| `account-deletion.test.js` | RBAC blocks, soft-delete bed release/session revocation, 48h restore & bed conflict, auto-purge preserving ledger/audit |
| `auth-rbac.test.js` | `scrypt`, AES-256-GCM KYC encryption/masking, 30-day JWT & cookies, session revocation cookie clear, lockout durations, tenant isolation, `DIRECT_OWNER` privacy, Warden KYC/Owner QR blocks |
| `billing-electricity.test.js` | `FIXED_FIRST` pro-rata, `ROLLING_ANNIVERSARY` month clamping, status evaluation, mid-cycle shift diff, electricity calc & exact paisa split, checkout refund calc |
| `checkout-calc.test.js` | Shared pure open-subscription due split & positive/zero/negative net refund |
| `db-concurrency-ledger.test.js` | Concurrent double-reservation block, duplicate UTR & atomic claim approval, ledger immutability, Warden cash calculation & duplicate settlement block, room shift & checkout |
| `deposit-system.test.js` | Per-tenant deposit toggle decoupling from global default, Collect Later & Warden-tagged collection, Warden refund block, checkout deduction + queued payout reconciling to ₹0 |
| `electricity-calc.test.js` | First reading (`prev=0`), zero units, negative reading flag, >2500 spike threshold, missing rate, meter reset valid & suspicious, negative input error |
| `multi-building.test.js` | Same room numbers across buildings, bulk generation, AC/rent propagation respecting `hasRentOverride`, occupied delete guards, cross-building shifts, Warden building scoping |
| `onboarding-payment-upi.test.js` | `PAID`/`PARTIAL`/`UNPAID` onboarding rent + ledger entries, multiple `PENDING` screenshot-only claims with empty UTR |
| `pin-change.test.js` | Wrong current PIN (`401`), identical new PIN (`400`), keeps current session while revoking other devices, per-account rate limit (`429`) |
| `receipt-phase3.test.js` | Receipt authorization (tenant/owner/other tenant/cross-building warden/pending claim), HTML escaping & strict CSP |
| `rent-email-automation.test.js` | 5-day grace period, catch-up renewals with building metadata, `NEW_BILL` email queuing, pending-claim pause, HTML escaping, manual `send-rent`, outbox log & retry |
| `security-phase0b.test.js` | Cross-building Warden IDOR checks, Tenant building isolation, settlement cash cap & partial settlement expense behavior, concurrent double-checkout guard & negative refund arrears retention, Warden onboarding/shift restrictions, email HTML escaping & Excel formula neutralization |
| `worker-backup-upload.test.js` | `JobRun` lock idempotency, reminder pause on pending claim, SMTP retry recovery, WebP compression, path traversal block, local file preservation on failed archive, AES-256-GCM backup encrypt/decrypt & tamper detection, 4-sheet Excel generation |

---

## 20. Known Implementation Notes & Edge Cases

Verified directly during source review (documented here faithfully so future contributors know about them):

1. **`OnboardingStepperForm.jsx` missing `actorRole` prop:** Lines 71, 160, and 488 reference `actorRole`, while the component signature on line 45 only destructures `{ bed, busy, onSubmit }`. Rendering the Billing step can throw a `ReferenceError: actorRole is not defined` unless `actorRole` is passed/declared.
2. **`GET /api/reports` missing `actor` variable:** Line 24 calls `await requireRole(request, ["OWNER"]);` without destructuring `{ user: actor }`, yet line 100 passes `actor` to `getDepositsOverview({ actor, buildingId })`.
3. **`GET /api/dashboard` (Owner) partial building filtering:** When `?buildingId=` is passed, `openSubs`, `PaymentClaim`, `RoomBed`, `Expense`, `Ticket`, and `MeterReading` filter by `buildingId`, while `LedgerEntry.aggregate` (monthly collected totals) and `calculateWardenCashPosition()` are currently computed globally across all buildings.
4. **`GET /api/settings` Wi-Fi password for Tenants:** `wifiPassword` is returned to a `TENANT` only when `actor.currentBuildingId` is set (otherwise `""`).
5. **`POST /api/auth/login` dummy timing check:** For unknown mobile numbers, `verifySecret` is invoked with a colon-delimited string instead of `scrypt$<salt>$<hash>`, so `verifySecret` returns `false` immediately without executing `scryptSync`.
6. **Non-transactional fallback on standalone MongoDB:** `withOptionalTransaction` checks `hello` for replica-set/`mongos`; on standalone local `mongod`, services rely on atomic conditional `findOneAndUpdate` operations and compensating rollbacks (e.g., in `onboardTenant` and `shiftTenantRoom`) instead of multi-document ACID transactions.
7. **In-memory rate limiting:** `src/lib/rateLimit.js` uses a process-local `Map` (suitable for single-instance PM2 fork mode). Account login lockouts (`failedLoginAttempts` / `lockUntil`) are persisted in MongoDB across restarts.

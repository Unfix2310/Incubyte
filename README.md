# TicketCraft — Event Ticket Booking System

TicketCraft is a full-stack Event Ticket Booking System built with TypeScript, Express 5, Drizzle ORM, PostgreSQL 17, React 19, Vite, and Tailwind CSS v4 following strict Red → Green → Refactor Test-Driven Development (TDD).

---

## Overview & Key Decisions

- **Monorepo workspaces:**
  - `packages/shared` — Pure domain rules (`BR-01`..`BR-14`), Zod schemas, integer-paise money arithmetic & parser, IST (`Asia/Kolkata`) formatting/parsing, and shared error codes (`AppError`).
  - `apps/api` — Express 5 REST API, PostgreSQL + Drizzle ORM migrations & idempotent seed, `scrypt` password hashing (`node:crypto`), HS256 JWT sessions (`jose`), HttpOnly cookies + Bearer API access, CSRF origin + `X-Requested-With: ticketcraft` guard, and single-origin production static serving.
  - `apps/web` — React 19 SPA with React Router v8, TanStack Query v5, semantic light/dark design tokens (`theme.css`, zero `dark:` overrides), self-hosted fonts (`Inter` & `Plus Jakarta Sans`), bundled fallback WebP images, and WCAG AA accessibility.
- **Correctness invariants:**
  - **Derived availability:** Events store immutable `capacity`; `seatsAvailable` is derived inside `SELECT … FOR UPDATE` transactions on the event row (`capacity - confirmedBookedSeats - liveHeldSeats`, where live holds satisfy `status = 'active'` and `expiresAt > now`).
  - **2-step checkout holds & lock ordering:** `POST /api/events/:id/reservations` locks `users` (`FOR NO KEY UPDATE`) before `events` (`FOR UPDATE`) to avoid deadlocks when checking per-user hold quotas alongside seat availability. Unit price (`unit_price_paise`) is snapshotted at reservation time so admin price updates never affect active holds.
  - **Money & time safety:** Prices and totals are integer paise end-to-end (`bigint` `total_paise`). Business logic reads time strictly from an injected `Clock` seam (never raw `new Date()` in services). Dates store as `timestamptz` and render/parse in IST (`+05:30`).

---

## Local Setup & Running

### Prerequisites

- **Node.js** `>= 22` and **npm**
- **Docker** (for PostgreSQL 17)

### 1. Start PostgreSQL

```bash
docker compose up -d postgres-dev
```

_(If port `5432` is already occupied on your machine, you can use `postgres-test` on `5433` or set `DATABASE_URL` accordingly.)_

### 2. Configure Environment

```bash
cp .env.example .env
```

Adjust `DATABASE_URL`, `APP_ORIGIN`, `RESERVATION_TTL_SECONDS` (default `480`), and `TRUST_PROXY_HOPS` in `.env` as needed:

- For **Vite dev proxy mode** (`http://localhost:5173` → API on `:3000`), set `APP_ORIGIN=http://localhost:5173`.
- For **single-origin production/built mode** (`http://localhost:3000` serving both SPA & API), set `APP_ORIGIN=http://localhost:3000`.

### 3. Install, Migrate, and Seed

```bash
npm ci
npm run db:migrate
npm run db:seed
```

> **Production seed safety:** When `NODE_ENV=production`, `db:seed` refuses to run unless explicit `ADMIN_EMAIL` and a non-placeholder `ADMIN_PASSWORD` are supplied.

### 4. Run Locally

**Single-origin built app (recommended for evaluation):**

```bash
npm run build
npm start
# Open http://localhost:3000
```

**Split development servers (hot reload):**

```bash
npm run dev:api   # API on http://localhost:3000
npm run dev:web   # Vite SPA on http://localhost:5173 (proxies /api -> :3000)
```

---

## Demo Credentials

Seeded automatically by `npm run db:seed` in non-production environments:

| Role         | Email                     | Password        | Seeded State                                                                                                             |
| ------------ | ------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Admin**    | `admin@ticketcraft.local` | `AdminPass123!` | Full event management & inventory dashboard                                                                              |
| **Customer** | `demo@ticketcraft.local`  | `DemoPass123!`  | 3 upcoming bookings + 1 past booking across 8 seeded events (incl. featured, few-left, sold-out, and closed past events) |

_(New customers can also self-register at `/register`.)_

---

## API Reference

All responses use JSON; errors return `{ "error": { "code", "message", "details?" } }`.

**CSRF requirement for cookie/browser & unauthenticated POST/PUT/DELETE requests:**

- Unless authenticated via `Authorization: Bearer <token>`, all unsafe requests (`POST`, `PUT`, `DELETE`) — including `POST /api/auth/register` and `POST /api/auth/login` — must include:
  - `Content-Type: application/json`
  - `X-Requested-With: ticketcraft`

```bash
# Example login request with curl:
curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -H 'X-Requested-With: ticketcraft' \
  -d '{"email":"demo@ticketcraft.local","password":"DemoPass123!"}'
```

### Auth

- `POST /api/auth/register` — Public (`X-Requested-With: ticketcraft`). Creates `user` account, sets HttpOnly cookie, returns `{ user, token }`.
- `POST /api/auth/login` — Public (`X-Requested-With: ticketcraft`). Verifies scrypt hash, sets cookie, returns `{ user, token }`.
- `POST /api/auth/logout` — Clears session cookie (`204`).
- `GET /api/auth/me` — Authenticated (`user`/`admin`). Returns current `{ user }` or `401`.

### Events

- `GET /api/events` — Public upcoming event list (supports pagination, filters, `scope=all` for admin).
- `GET /api/events/featured` — Public featured upcoming event.
- `GET /api/events/facets` — Public cities, categories with counts, and min/max price range (in paise).
- `GET /api/events/search` — Search by `q`, `category`, `city`, `dateFrom`, `dateTo`, `minPricePaise`, `maxPricePaise`, `sort`.
- `GET /api/events/:id` — Public event detail (`seatsAvailable`, `availability`, `bookable`).
- `POST /api/events` — Admin only. Rejects duplicate `code` (`409 EVENT_CODE_TAKEN`), past dates, non-HTTPS `imageUrl`.
- `PUT /api/events/:id` — Admin only. Enforces `capacity >= confirmedBookedSeats + liveReservedSeats` (`409 CAPACITY_BELOW_COMMITTED`) and rejects started events.
- `POST /api/events/:id/add-seats` — Admin only. Atomically increments `capacity` on upcoming events.
- `DELETE /api/events/:id` — Admin only. Rejects events with existing booking history (`409 EVENT_HAS_BOOKINGS`) or active checkout holds (`409 EVENT_HAS_ACTIVE_RESERVATIONS` with `retryAfterSeconds`).

### Reservations (Checkout Holds)

- `POST /api/events/:id/reservations` — Authenticated user. Locks `users` (`FOR NO KEY UPDATE`) then `events` (`FOR UPDATE`), enforces `1..10` tickets per hold, `max 3` active holds per user, and `max 10` creations per rolling 10 min (admins exempt), snapshots `unitPricePaise`, returns `201` with `expiresAt` & `serverNow` (`8 min` default TTL).
- `GET /api/reservations/:id` — Owner only (`404` for non-owners). Returns current hold status (`active | expired | released | consumed`), timestamps, and event summary.
- `DELETE /api/reservations/:id` — Owner only. Releases an active hold (`released`) and returns seats to pool (`409` if already `consumed`).
- `POST /api/reservations/:id/confirm` — Owner only. Converts an unexpired active hold into a confirmed booking atomically (`201`; idempotent retry on `consumed` returns `200`). Rejects expired holds strictly when `expiresAt <= now` (`409 RESERVATION_EXPIRED`).

### Bookings, Rate Limits & Admin

- `POST /api/events/:id/book` — Authenticated user (direct R1 API path). Validates `{ tickets }`, locks `events` (`FOR UPDATE`), supersedes any live hold held by the caller on the same event, snapshots `unit_price_paise` (`BR-06`), returns `201`.
- `GET /api/bookings/me` — Authenticated user. Lists own bookings (`view=upcoming|past|cancelled`) with tab counts.
- `GET /api/bookings/:id` — Owner only (`404` for non-owners to avoid enumeration).
- `POST /api/bookings/:id/cancel` — Owner only, before event start, single cancellation (`409 ALREADY_CANCELLED` / `CANCEL_WINDOW_CLOSED`), restoring seats atomically.
- `GET /api/admin/stats` — Admin only. Aggregate `{ totalEvents, upcomingEvents, confirmedBookings, ticketsAvailable, ticketsHeld }`.
- `GET /api/health` — Public health & DB connectivity check (`{ status: 'ok', db: 'ok' }`).
- **Rate Limiting:** When `NODE_ENV !== 'test'`, `/api/auth/*` is limited to `20` req / `15 min` per IP and `/api/*` to `300` req / `1 min` per IP (honoring `TRUST_PROXY_HOPS`). Quota/rate-limit `429` responses include the standard `Retry-After` header.

---

## Screenshots

| Discovery — Light (Desktop)                                              | Discovery — Dark (Desktop)                                             |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| ![Discovery Desktop Light](docs/screenshots/discovery-desktop-light.png) | ![Discovery Desktop Dark](docs/screenshots/discovery-desktop-dark.png) |

| Discovery — Light (Mobile 390px)                                       | Discovery — Dark (Mobile 390px)                                      |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| ![Discovery Mobile Light](docs/screenshots/discovery-mobile-light.png) | ![Discovery Mobile Dark](docs/screenshots/discovery-mobile-dark.png) |

| Event Detail                                                   | My Bookings                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------ |
| ![Event Detail Light](docs/screenshots/event-detail-light.png) | ![My Bookings Light](docs/screenshots/my-bookings-light.png) |

| Checkout Hold — Active                                               | Checkout Hold — Expired                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ![Checkout Active Light](docs/screenshots/checkout-active-light.png) | ![Checkout Expired Light](docs/screenshots/checkout-expired-light.png) |

| Admin Dashboard                                                | Admin Events Inventory                                   |
| -------------------------------------------------------------- | -------------------------------------------------------- |
| ![Admin Dashboard](docs/screenshots/admin-dashboard-light.png) | ![Admin Events](docs/screenshots/admin-events-light.png) |

---

## Test Report & Quality Budgets

Generate the automated report with:

```bash
npm run test:report             # Shared + API + Web coverage -> docs/test-report/latest.md
npm run test:report -- --with-e2e  # Also runs live Express + Postgres + Chrome Playwright/Axe E2E
```

### Measured Results (`docs/test-report/latest.md`)

| Package               | Test Files |  Passed | Failed | Lines Coverage |  Target |
| --------------------- | ---------: | ------: | -----: | -------------: | ------: |
| `@ticketcraft/shared` |         12 |      61 |      0 |           100% | >= 100% |
| `@ticketcraft/api`    |         35 |     135 |      0 |         90.64% |  >= 90% |
| `@ticketcraft/web`    |         27 |      69 |      0 |         88.37% |  >= 80% |
| **Total**             |     **74** | **265** |  **0** |              — |       — |

- **Full-Stack Playwright E2E + `@axe-core/playwright` (`npm run test:e2e`):** `3` tests passing (`21.26 s`) against real PostgreSQL, real built SPA, and real Express server — covers mobile & desktop viewports, light & dark modes, user registration, checkout hold & confirm, reservation expiry → `"Reserve again"` → confirm, two-browser last-seat race condition (`409` on loser), cancellation & seat restoration, admin create/edit/add-seats/delete, guarded `409` delete rejection, zero Axe violations, zero horizontal overflow, zero `5xx` responses.
- **Bundle & Asset Budgets (`npm run check:bundle`):**
  - Initial JS entry bundle: `127.43 KB` gzip (`level 9` / `131.94 KB` Vite default, `<= 150 KB` limit)
  - CSS bundle: `8.92 KB` gzip (`<= 25 KB` limit)
  - Max fallback category WebP size: `7.78 KB` (`<= 80 KB` limit across all 6 fallback categories)
- **Throttled Mobile Verification (R1 baseline, Chrome 390×844, 4× CPU slowdown, Slow 4G 1.6 Mbps / 150 ms RTT):** `FCP 1428 ms`, `load 1212 ms` (`3159 ms` wall), `0` broken images across 8 cards, `0` horizontal overflow, `0` page errors.

---

## Known Limitations & Operational Notes

- **Stateless JWT expiry:** Sessions use 24-hour HttpOnly cookies / HS256 JWTs and cannot be centrally revoked before expiry (user deletion or role updates still take effect on the next request because `{ id, role }` is loaded from PostgreSQL per request).
- **Direct R1 booking endpoint (`POST /api/events/:id/book`):** Retained for backward API compatibility alongside the R2 2-step reservation checkout (`POST /api/events/:id/reservations` → `/confirm`), and atomically supersedes any active reservation held by the same user on that event.
- **Event deletion policy:** Events with existing confirmed or cancelled bookings return `409 EVENT_HAS_BOOKINGS`, and events with live checkout holds return `409 EVENT_HAS_ACTIVE_RESERVATIONS` with `retryAfterSeconds` (there is no Cancel-Event refund workflow in scope).
- **Remote `imageUrl` assets:** External HTTPS images are loaded with `referrerPolicy="no-referrer"` and lazy loading without server-side proxying or resizing.

---

## My AI Usage

### Tools Used

- **Google Stitch:** Used upfront to explore visual layouts, spacing, typography (`Inter` + `Plus Jakarta Sans`), light/dark semantic palettes, and empty/error states before authoring UI components.
- **Claude (Specification & Architecture Review):** Assisted with drafting and cross-checking `docs/SPEC.md` and `docs/PLAN.md` (derived availability model, transaction lock ordering, CSRF non-token header rules, integer-paise money types, and slice ordering).
- **Antigravity / Gemini:** Used for incremental Red → Green → Refactor implementation across Release 1 (`S0`–`S12`) and Release 2 (`S13`–`S17`), writing unit/integration/chaos/UI/E2E tests, debugging TypeScript/SQL/browser concurrency issues, and generating documentation and test automation scripts.

### Workflow & Reflections

- **How TDD + AI worked together:** Every backend rule (`BR-01`..`BR-14`) and UI state started with a failing Red test (`Error('not implemented')` or failing HTTP/DOM assertion) committed before writing production code. Keeping commits scoped to single rules caught regressions immediately.
- **What AI initially got wrong and what real testing caught:**
  1. **Mocked MSW tests missed a real CSRF header mismatch (`S7` → `S11`):** Early mocked `apiFetch` unit tests verified `X-Requested-With: fetch`, which passed all frontend unit tests until the live Playwright + Express full-stack test returned `403 Missing required CSRF header.` because the backend enforced `X-Requested-With: ticketcraft` per `SPEC §9`. Running real end-to-end tests against Express + Postgres caught this immediately (and showed up again when seeding an isolated two-browser E2E race via `adminContext.request.post`).
  2. **UI accessibility regressions caught by `@axe-core/playwright`:** Component rendering tests in `jsdom` cannot compute real CSS contrast. Running live Chrome + Axe caught translucent badge backgrounds (`bg-accent/15` under `12px` text falling to `4.14:1`), lagged nav-link theme transitions (`2.97:1` mid-fade), nested `<dl>` wrapper `<div>`s in event details, and an accessible-name mismatch on the avatar button (`label-content-name-mismatch`). All were fixed cleanly using semantic `bg-surface` + border tokens and semantic HTML.
  3. **Drizzle `onConflictDoNothing` expression target (`S12`):** Expressing `lower(email)` directly as a Drizzle column conflict target threw at runtime in `seed.ts`; PostgreSQL integration tests against real Docker Postgres (`postgres:17-alpine`) exposed it on the first run.
  4. **Process-guarding Drizzle `bigint` & type strictness:** `exactOptionalPropertyTypes: true` and `bigint` totals required careful schema/service typing and real Postgres concurrency checks (30 parallel bookings against 10 seats, plus the S14 200-operation randomized concurrency invariant across reserves, confirms, releases, bookings, cancellations, and clock advances).
  5. **Playwright strict-mode locators & `aria-live` spans (`S17`):** Adding an accessible `<span role="status" className="sr-only" aria-live="polite">` expiry announcement caused a substring locator match (`getByText(/your reservation has expired/i)`) to hit both the hidden live-region announcement and visible heading banner, encouraging tighter visible-element assertions in E2E tests.
- **Human oversight & overrides:** Human review gates governed slice approvals (`S0`, `S1`, batch `S2`–`S6`, `S7`–`S11`, `S12`, and `S13`–`S17`), prioritized Release 1 correctness before Release 2 checkout holds, enforced strict zero-raw-hex / zero-`dark:` CSS token discipline, and kept `prompts/` strictly untouched for verbatim session exports.

# TicketCraft — Event Ticket Booking System

TicketCraft is a full-stack Event Ticket Booking System built with TypeScript, Express 5, Drizzle ORM, PostgreSQL 17, React 19, Vite, and Tailwind CSS v4 using Red → Green Test-Driven Development (TDD) alongside supplementary concurrency, regression, and end-to-end hardening tests.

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

### 5. Production Container (`Dockerfile`)

TicketCraft packages both the Express API and built Vite SPA into a single non-root `node:22-alpine` container (`Dockerfile`) so sessions remain first-party (`__Host-tc_session`, `HttpOnly`, `Secure`, `SameSite=Lax`) behind TLS reverse proxies such as Render, Railway, or Fly.io:

```bash
docker build -t ticketcraft .

# Release step: apply SQL migrations (plus optional production seed with non-placeholder admin credentials)
docker run --rm \
  -e NODE_ENV=production \
  -e DATABASE_URL="postgres://user:pass@host:5432/ticketcraft" \
  -e ADMIN_EMAIL="admin@yourdomain.com" \
  -e ADMIN_PASSWORD="StrongAdminPassword!" \
  ticketcraft sh -c "node apps/api/dist/db/migrate.js && node apps/api/dist/db/seed.js"

# Serve app behind HTTPS proxy (TRUST_PROXY_HOPS=1)
docker run -d -p 3000:3000 \
  -e NODE_ENV=production \
  -e PORT=3000 \
  -e DATABASE_URL="postgres://user:pass@host:5432/ticketcraft" \
  -e JWT_SECRET="replace-with-at-least-32-character-secret" \
  -e APP_ORIGIN="https://your-app-domain.example" \
  -e TRUST_PROXY_HOPS=1 \
  ticketcraft
```

The container defines a built-in `HEALTHCHECK` against `GET /api/health` and serves hashed `/assets/*` with `Cache-Control: public, max-age=31536000, immutable` while keeping `index.html` `no-cache`.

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
| `@ticketcraft/api`    |         35 |     136 |      0 |         90.53% |  >= 90% |
| `@ticketcraft/web`    |         27 |      70 |      0 |         88.42% |  >= 80% |
| **Total**             |     **74** | **267** |  **0** |              — |       — |

- **Full-Stack Playwright E2E + `@axe-core/playwright` (`npm run test:e2e`):** `3` tests passing (`22.3 s`) against real PostgreSQL, real built SPA, and real Express server — covers mobile & desktop viewports, light & dark modes, user registration, checkout hold & confirm, reservation expiry → `"Reserve again"` → confirm, two-browser last-seat race condition (`409` on loser), cancellation & seat restoration, admin create/edit/add-seats/delete, guarded `409` delete rejection, zero Axe violations, zero horizontal overflow, zero `5xx` responses.
- **Bundle & Asset Budgets (`npm run check:bundle`, enforced in CI):**
  - Initial JS entry bundle: `127.57 KB` gzip (`132.08 KB` Vite default, `<= 150 KB` limit)
  - CSS bundle: `8.96 KB` gzip (`<= 25 KB` limit)
  - Max fallback category WebP size: `7.78 KB` (`<= 80 KB` limit across all 6 fallback categories)
- **Throttled-Mobile Lighthouse (`lighthouse@13.8.0`, mobile simulated 4× CPU slowdown / Slow 4G on `http://localhost:3000/`):**
  - **Scores:** Performance `96` · Accessibility `100` · Best Practices `92` (anonymous initial `/api/auth/me` `401` probe) · SEO `100`
  - **Web Vitals:** FCP `0.9 s` · LCP `2.8 s` · TBT `20 ms` · CLS `0.003` · Speed Index `0.9 s` · Time to Interactive `3.4 s`
- **Browser Compatibility:** Targets Chrome `>= 111`, Safari `>= 16.4`, and Firefox `>= 128` for Tailwind v4 `@property`; JS transpiled to `['chrome99', 'edge99', 'firefox98', 'safari15.4']` with a pre-paint `CSS.registerProperty` notice in `/browser-check.js`. _(Automated browser checks ran on Chromium/Chrome; Firefox and Safari engines were not executed in Playwright.)_

---

## Known Limitations & Operational Notes

- **Stateless JWT expiry:** Sessions use 24-hour HttpOnly cookies / HS256 JWTs and cannot be centrally revoked before expiry (user deletion or role updates still take effect on the next request because `{ id, role }` is loaded from PostgreSQL per request).
- **Direct R1 booking endpoint (`POST /api/events/:id/book`):** Retained for backward API compatibility alongside the R2 2-step reservation checkout (`POST /api/events/:id/reservations` → `/confirm`), and atomically supersedes any active reservation held by the same user on that event.
- **Event deletion policy:** Events with existing confirmed or cancelled bookings return `409 EVENT_HAS_BOOKINGS`, and events with live checkout holds return `409 EVENT_HAS_ACTIVE_RESERVATIONS` with `retryAfterSeconds` (there is no Cancel-Event refund workflow in scope).
- **Remote `imageUrl` assets:** External HTTPS images are loaded with `referrerPolicy="no-referrer"` and lazy loading without server-side proxying or resizing.

---

## My AI Usage

### Tools Used

- **Gemini (Product Research):** Used upfront for domain/product research (user workflows, ticketing edge cases, and requirement exploration before UI design and specification; share link preserved in `prompts/gemini/`).
- **Google Stitch:** Used upfront to explore visual layouts, spacing, typography (`Inter` + `Plus Jakarta Sans`), light/dark semantic palettes, and empty/error states before authoring UI components (`prompts/stitch/`).
- **Claude (Specification & Architecture Review):** Assisted with drafting and cross-checking `docs/SPEC.md` and `docs/PLAN.md` (derived availability model, transaction lock ordering, CSRF non-token header rules, integer-paise money types, and slice ordering) and performed a post-R3 independent technical review (`prompts/claude/`).
- **Antigravity:** Used for incremental implementation across Release 1 (`S0`–`S12`), Release 2 (`S13`–`S17`), Release 3 container/performance verification, and post-review fixes, plus documentation and test automation scripts (`prompts/antigravity/`).

### Workflow & Reflections

- **Red → Green TDD vs. supplementary hardening tests:** Core business rules (`BR-01`–`BR-14`), API endpoints, auth/CSRF guards, reservation transitions, and primary UI state specs were developed with Red (`test:`) → Green (`feat:`/`fix:`) commits verified to fail before writing production code. In addition to strict Red–Green feature cycles, we added supplementary concurrency and chaos-invariant harnesses (`bookings-concurrency.test.ts`, `reservations-concurrency.test.ts`, `reservations-invariant.test.ts`), post-review security/error-code regressions, Playwright + Axe E2E specs (`r1-golden-path.spec.ts`, `r2-golden-path.spec.ts`), and bundle/Lighthouse hardening tests to validate multi-connection race behavior and cross-layer ergonomics.
- **What AI initially got wrong and what real testing caught:**
  1. **Mocked MSW tests missed a real CSRF header mismatch (`S7` → `S11`):** Early mocked `apiFetch` unit tests verified `X-Requested-With: fetch`, which passed all frontend unit tests until the live Playwright + Express full-stack test returned `403 Missing required CSRF header.` because the backend enforced `X-Requested-With: ticketcraft` per `SPEC §9`. Running real end-to-end tests against Express + Postgres caught this immediately (and showed up again when seeding an isolated two-browser E2E race via `adminContext.request.post`).
  2. **UI accessibility regressions caught by `@axe-core/playwright`:** Component rendering tests in `jsdom` cannot compute real CSS contrast. Running live Chrome + Axe caught translucent badge backgrounds (`bg-accent/15` under `12px` text falling to `4.14:1`), lagged nav-link theme transitions (`2.97:1` mid-fade), nested `<dl>` wrapper `<div>`s in event details, and an accessible-name mismatch on the avatar button (`label-content-name-mismatch`). All were fixed cleanly using semantic `bg-surface` + border tokens and semantic HTML.
  3. **Drizzle `onConflictDoNothing` expression target (`S12`):** Expressing `lower(email)` directly as a Drizzle column conflict target threw at runtime in `seed.ts`; PostgreSQL integration tests against real Docker Postgres (`postgres:17-alpine`) exposed it on the first run.
  4. **Process-guarding Drizzle `bigint` & type strictness:** `exactOptionalPropertyTypes: true` and `bigint` totals required careful schema/service typing and real Postgres concurrency checks (30 parallel bookings against 10 seats, plus the S14 200-operation randomized concurrency invariant across reserves, confirms, releases, bookings, cancellations, and clock advances).
  5. **Playwright strict-mode locators & `aria-live` spans (`S17`):** Adding an accessible `<span role="status" className="sr-only" aria-live="polite">` expiry announcement caused a substring locator match (`getByText(/your reservation has expired/i)`) to hit both the hidden live-region announcement and visible heading banner, encouraging tighter visible-element assertions in E2E tests.
  6. **Mobile Lighthouse caught CLS `0.502` & SPA fallback SEO (`R3`):** Running real throttled-mobile Lighthouse exposed two silent gaps missed by unit/E2E tests: (a) the SPA fallback serving `index.html` for `/robots.txt`, and (b) `FilterBar` jumping down when the async featured hero loaded without a reserved skeleton height. Adding static `robots.txt`, `<meta name="description">`, and a TDD `EventHero` loading skeleton brought CLS down to `0.003`, Performance to `96`, Accessibility to `100`, and SEO to `100`.
- **Human oversight & overrides:** Human review gates governed slice approvals (`S0`, `S1`, batch `S2`–`S6`, `S7`–`S11`, `S12`, `S13`–`S17`, R3), prioritized Release 1 correctness before Release 2 checkout holds, enforced strict zero-raw-hex / zero-`dark:` CSS token discipline, corrected git attribution and CI gaps, and oversaw verbatim prompt-history preservation with permitted redactions in `prompts/`.

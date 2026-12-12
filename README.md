# TicketCraft — Event Ticket Booking System

TicketCraft is a full-stack Event Ticket Booking System built with TypeScript, Express 5, Drizzle ORM, PostgreSQL 17, React 19, Vite, and Tailwind CSS v4 following strict Red → Green → Refactor Test-Driven Development (TDD).

---

## Overview & Key Decisions

- **Monorepo workspaces:**
  - `packages/shared` — Pure domain rules (`BR-01`..`BR-14`), Zod schemas, integer-paise money arithmetic & parser, IST (`Asia/Kolkata`) formatting/parsing, and shared error codes (`AppError`).
  - `apps/api` — Express 5 REST API, PostgreSQL + Drizzle ORM migrations & idempotent seed, `scrypt` password hashing (`node:crypto`), HS256 JWT sessions (`jose`), HttpOnly cookies + Bearer API access, CSRF origin + `X-Requested-With: ticketcraft` guard, and single-origin production static serving.
  - `apps/web` — React 19 SPA with React Router v8, TanStack Query v5, semantic light/dark design tokens (`theme.css`, zero `dark:` overrides), self-hosted fonts (`Inter` & `Plus Jakarta Sans`), bundled fallback WebP images, and WCAG AA accessibility.
- **Correctness invariants:**
  - **Derived availability:** Events store immutable `capacity`; `seatsAvailable` is derived inside `SELECT … FOR UPDATE` transactions on the event row (`capacity - confirmedBookedSeats`).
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

Adjust `DATABASE_URL` and `APP_ORIGIN` in `.env` as needed:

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

**Single-origin built app (recommended for R1 evaluation):**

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
- `PUT /api/events/:id` — Admin only. Enforces `capacity >= confirmedBookedSeats` (`409 CAPACITY_BELOW_BOOKED`) and rejects started events.
- `POST /api/events/:id/add-seats` — Admin only. Atomically increments `capacity` on upcoming events.
- `DELETE /api/events/:id` — Admin only. Rejects events with existing booking history (`409 EVENT_HAS_BOOKINGS`).

### Bookings & Admin

- `POST /api/events/:id/book` — Authenticated user. Validates `{ tickets }`, locks event row (`FOR UPDATE`), checks started (`BR-05`) & seats (`BR-04`), snapshots `unit_price_paise` (`BR-06`), returns `201`.
- `GET /api/bookings/me` — Authenticated user. Lists own bookings (`view=upcoming|past|cancelled`) with tab counts.
- `GET /api/bookings/:id` — Owner only (`404` for non-owners to avoid enumeration).
- `POST /api/bookings/:id/cancel` — Owner only, before event start, single cancellation (`409 ALREADY_CANCELLED` / `CANCEL_WINDOW_CLOSED`), restoring seats atomically.
- `GET /api/admin/stats` — Admin only. Aggregate `{ totalEvents, upcomingEvents, confirmedBookings, ticketsAvailable, ticketsHeld }`.
- `GET /api/health` — Public health & DB connectivity check (`{ status: 'ok', db: 'ok' }`).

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
| `@ticketcraft/shared` |         11 |      59 |      0 |           100% | >= 100% |
| `@ticketcraft/api`    |         27 |     112 |      0 |         90.37% |  >= 90% |
| `@ticketcraft/web`    |         25 |      62 |      0 |          88.6% |  >= 80% |
| **Total**             |     **63** | **233** |  **0** |              — |       — |

- **Full-Stack Playwright E2E + `@axe-core/playwright` (`npm run test:e2e`):** `1` spec passing (`12.45 s`) against real PostgreSQL, real built SPA, and real Express server — covers mobile & desktop viewports, light & dark modes, user registration, booking, reload persistence, cancellation & seat restoration, admin create/edit/add-seats/delete, guarded `409` delete rejection, zero Axe violations, zero horizontal overflow, zero `5xx` responses.
- **Bundle & Asset Budgets (`npm run check:bundle`):**
  - Initial JS entry bundle: `127.36 KB` gzip (`level 9` / `131.87 KB` Vite default, `<= 150 KB` limit)
  - CSS bundle: `8.89 KB` gzip (`<= 25 KB` limit)
  - Max fallback category WebP size: `7.78 KB` (`<= 80 KB` limit across all 6 fallback categories)
- **Throttled Mobile Verification (Chrome 390×844, 4× CPU slowdown, Slow 4G 1.6 Mbps / 150 ms RTT):** `FCP 1428 ms`, `load 1212 ms` (`3159 ms` wall), `0` broken images across 8 cards, `0` horizontal overflow, `0` page errors.

---

## Known Limitations (Release 1)

- **Stateless JWT expiry:** Sessions use 24-hour HttpOnly cookies / HS256 JWTs and cannot be centrally revoked before expiry (user deletion or role updates still take effect on the next request because `{ id, role }` is loaded from PostgreSQL per request).
- **Direct booking (`POST /api/events/:id/book`):** Release 1 does not cap tickets per booking beyond `seatsAvailable` (per the assignment spec); short checkout holds (`8 min` reservations), per-user quotas, and IP rate limiting are scheduled for Release 2 (`S13`–`S17`).
- **Event deletion policy:** Events with existing confirmed or cancelled bookings return `409 EVENT_HAS_BOOKINGS` and cannot be deleted (there is no Cancel-Event refund workflow in scope).
- **Remote `imageUrl` assets:** External HTTPS images are loaded with `referrerPolicy="no-referrer"` and lazy loading without server-side proxying or resizing.

---

## My AI Usage

### Tools Used

- **Google Stitch:** Used upfront to explore visual layouts, spacing, typography (`Inter` + `Plus Jakarta Sans`), light/dark semantic palettes, and empty/error states before authoring UI components.
- **Claude (Specification & Architecture Review):** Assisted with drafting and cross-checking `docs/SPEC.md` and `docs/PLAN.md` (derived availability model, transaction lock ordering, CSRF non-token header rules, integer-paise money types, and slice ordering).
- **Antigravity / Gemini:** Used for incremental Red → Green → Refactor implementation across Slices `S0`–`S12`, writing unit/integration/UI/E2E tests, debugging TypeScript/SQL/browser integration issues, and generating documentation and test automation scripts.

### Workflow & Reflections

- **How TDD + AI worked together:** Every backend rule (`BR-01`..`BR-14`) and UI state started with a failing Red test (`Error('not implemented')` or failing HTTP/DOM assertion) committed before writing production code. Keeping commits scoped to single rules caught regressions immediately.
- **What AI initially got wrong and what real testing caught:**
  1. **Mocked MSW tests missed a real CSRF header mismatch (`S7` → `S11`):** Early mocked `apiFetch` unit tests verified `X-Requested-With: fetch`, which passed all frontend unit tests until the live Playwright + Express full-stack test returned `403 Missing required CSRF header.` because the backend enforced `X-Requested-With: ticketcraft` per `SPEC §9`. Running real end-to-end tests against Express + Postgres caught this immediately.
  2. **UI accessibility regressions caught by `@axe-core/playwright`:** Component rendering tests in `jsdom` cannot compute real CSS contrast. Running live Chrome + Axe caught translucent badge backgrounds (`bg-accent/15` under `12px` text falling to `4.14:1`), lagged nav-link theme transitions (`2.97:1` mid-fade), nested `<dl>` wrapper `<div>`s in event details, and an accessible-name mismatch on the avatar button (`label-content-name-mismatch`). All were fixed cleanly using semantic `bg-surface` + border tokens and semantic HTML.
  3. **Drizzle `onConflictDoNothing` expression target (`S12`):** Expressing `lower(email)` directly as a Drizzle column conflict target threw at runtime in `seed.ts`; PostgreSQL integration tests against real Docker Postgres (`postgres:17-alpine`) exposed it on the first run.
  4. **Process-guarding Drizzle `bigint` & type strictness:** `exactOptionalPropertyTypes: true` and `bigint` totals required careful schema/service typing and real Postgres concurrency checks (30 parallel bookings against 10 seats).
- **Human oversight & overrides:** Human review gates governed slice approvals (`S0`, `S1`, batch `S2`–`S6`, `S7`–`S11`, `S12`), prioritized Release 1 correctness before Release 2 features, enforced strict zero-raw-hex / zero-`dark:` CSS token discipline, and kept `prompts/` strictly untouched for verbatim session exports.

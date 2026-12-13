# TicketCraft — Event Ticket Booking System

Customers browse events, book tickets and manage their bookings; admins manage events and inventory. Built with TypeScript, Express 5, Drizzle ORM, PostgreSQL 17, React 19, Vite and Tailwind CSS v4, using Red → Green → Refactor TDD.

## Features

**Assignment scope**

- Register and log in (JWT, HttpOnly cookie). Roles: customer and admin.
- Event dashboard with search by name, venue, category, date range and price range.
- Admin: create, edit and delete events (unique event code) and add seats.
- Book 1..N tickets, up to the seats available. The price is snapshotted on the booking.
- Events that have already started cannot be booked. The server enforces this on every booking path.
- The Book button is disabled with a clear label when an event is sold out, has started or has not released tickets yet.
- My Bookings with cancel: owner only, before the event starts, once per booking. Cancelled seats return to the pool.

**Beyond the assignment**

- **8-minute checkout reservation.** Starting checkout holds the selected tickets for 8 minutes. The customer confirms before the countdown ends or the seats return to the pool. Closing the browser needs no cleanup, because a hold is a row with an expiry time and nothing runs when it expires. Per-user and per-window limits keep holds from blocking inventory. `POST /api/events/:id/book` remains as the direct path from the brief.
- Light and dark themes, a backend-controlled featured event, a city filter and an admin stats dashboard.

## Key decisions

- **Derived availability.** Events store `capacity`. Seats available = capacity − confirmed seats − live holds, computed under a row lock, so two customers cannot take the last seat.
- **Database clock, strict expiry.** The expiry decision uses one timestamp read after the lock. A confirm that arrives at or after expiry is rejected.
- **Cookie auth on a single origin.** The API serves the built SPA, with CSRF protection through an origin check plus a custom header. Bearer tokens work for API clients.
- **Money and time.** Integer paise end to end. Timestamps are `timestamptz` and display in IST.
- **Deletion is blocked** while an event has booking history or live holds.

The full rules, API contract and decision log are in [`docs/SPEC.md`](docs/SPEC.md).

## Setup

Requires Node.js ≥ 22, npm and Docker.

```bash
docker compose up -d postgres-dev   # PostgreSQL 17
cp .env.example .env
npm ci
npm run db:migrate
npm run db:seed
```

Set `APP_ORIGIN` in `.env` to match how you run the app: `http://localhost:3000` for the built app, `http://localhost:5173` for Vite dev. Other settings: `DATABASE_URL`, `RESERVATION_TTL_SECONDS` (default 480) and `TRUST_PROXY_HOPS`.

**Run the built app (backend and frontend on one origin):**

```bash
npm run build
npm start   # http://localhost:3000
```

**Run with hot reload:**

```bash
npm run dev:api   # API on :3000
npm run dev:web   # SPA on :5173, proxies /api
```

For production Docker deployment (`Dockerfile`, release migrations/seeding, `HEALTHCHECK`, HTTPS cookies and `TRUST_PROXY_HOPS`), see [`docs/SPEC.md`](docs/SPEC.md#15-deployment).

## Demo accounts

Created by `npm run db:seed` outside production. Customers can also register at `/register`.

| Role     | Email                     | Password        | Seeded data                                                                         |
| -------- | ------------------------- | --------------- | ----------------------------------------------------------------------------------- |
| Admin    | `admin@ticketcraft.local` | `AdminPass123!` | Event management and stats                                                          |
| Customer | `demo@ticketcraft.local`  | `DemoPass123!`  | 3 upcoming and 1 past booking, across 8 events (featured, few left, sold out, past) |

## Screenshots

| Discovery — light                                                        | Discovery — dark                                                       |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| ![Discovery Desktop Light](docs/screenshots/discovery-desktop-light.png) | ![Discovery Desktop Dark](docs/screenshots/discovery-desktop-dark.png) |

| Discovery — mobile light                                               | Discovery — mobile dark                                              |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| ![Discovery Mobile Light](docs/screenshots/discovery-mobile-light.png) | ![Discovery Mobile Dark](docs/screenshots/discovery-mobile-dark.png) |

| Event detail                                                   | My Bookings                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------ |
| ![Event Detail Light](docs/screenshots/event-detail-light.png) | ![My Bookings Light](docs/screenshots/my-bookings-light.png) |

| Checkout — active hold                                               | Checkout — expired hold                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ![Checkout Active Light](docs/screenshots/checkout-active-light.png) | ![Checkout Expired Light](docs/screenshots/checkout-expired-light.png) |

| Admin dashboard                                                | Admin events                                             |
| -------------------------------------------------------------- | -------------------------------------------------------- |
| ![Admin Dashboard](docs/screenshots/admin-dashboard-light.png) | ![Admin Events](docs/screenshots/admin-events-light.png) |

## Test report

```bash
npm run test:report                  # unit and integration coverage → docs/test-report/latest.md
npm run test:report -- --with-e2e    # also runs the Playwright + axe suite
```

Latest run, from [`docs/test-report/latest.md`](docs/test-report/latest.md):

| Package               | Test files |  Passed | Failed | Line coverage | Target |
| --------------------- | ---------: | ------: | -----: | ------------: | -----: |
| `@ticketcraft/shared` |         12 |      61 |      0 |          100% | ≥ 100% |
| `@ticketcraft/api`    |         35 |     137 |      0 |        90.59% |  ≥ 90% |
| `@ticketcraft/web`    |         27 |      70 |      0 |        88.32% |  ≥ 80% |
| **Total**             |     **74** | **268** |  **0** |             — |      — |

- **End to end** (`npm run test:e2e`): 3 Playwright tests with axe pass on desktop and mobile, light and dark. They run against real PostgreSQL and cover checkout and confirm, expiry and "Reserve again", the last-seat race between two browsers, cancellation, and admin flows.
- **Budgets** (`npm run check:bundle`, run in CI): JS 127.57 KB gzip (limit 150), CSS 8.96 KB (limit 25).
- **Lighthouse** (mobile, throttled, local build): Performance 96, Accessibility 100, Best Practices 92, SEO 100.
- **Browsers:** Chrome ≥ 111, Safari ≥ 16.4 and Firefox ≥ 128, the Tailwind v4 floor. Automated checks ran on Chromium only.

## Limitations

- Sessions are stateless 24-hour JWTs, so they cannot be revoked before expiry. The role is reloaded from the database on every request.
- There is no cancel-event or refund workflow. Events with bookings or live holds cannot be deleted.
- Remote event image URLs are loaded as-is, with no proxying or resizing. Bundled fallback images are used on error.

## My AI Usage

AI session records are stored in [`prompts/`](prompts/) (see [`prompts/README.md`](prompts/README.md)): Gemini and Claude conversations are preserved as public share links, Antigravity sessions are full JSONL transcripts with only local home paths and personal email redacted, and Google Stitch is stored as the unmodified `.zip` design export (Stitch exports HTML/PNG screen artifacts rather than a standalone chat transcript).

**Tools**

- **Gemini:** product research before design.
- **Google Stitch:** visual design of the customer and admin screens, used as reference only.
- **Claude:** wrote the specification and plan (`docs/SPEC.md`, `docs/PLAN.md`) and reviewed the finished repo.
- **Antigravity:** implemented the code, tests and docs slice by slice, following `AGENTS.md`.

**How I used them.** I defined the product requirements, technical constraints and architecture decisions, while the AI drafted specifications, code and tests. Each slice began from planned test names I reviewed and approved (at per-slice gates for S0–S1 and R2/R3, and in approved batches for S2–S6 and S7–S11), with verification checks between stages. History is Red (`test:`) → Green (`feat:`/`fix:`) → optional refactor. The concurrency, invariant, security-regression, Playwright and Lighthouse tests were added alongside or after the features they check, and they are not Red-first.

**Where I overrode or tightened the AI's work**

- The ticket cap of 10 applies to reservations only. The brief limits direct booking only by seats available.
- Locking the event row alone let one user exceed the hold quota across different events, so reserve locks the user row first, then the event row, in a fixed order.
- CSRF checks are skipped only after a Bearer token has authenticated successfully. An invalid Bearer never falls back to the cookie.

**What AI got wrong and real testing caught**

- **CSRF header.** Mocked frontend tests asserted `X-Requested-With: fetch` and passed. The live Playwright run against Express got `403`, because the backend requires `ticketcraft`.
- **Contrast.** Component tests in jsdom cannot compute real contrast. axe in Chrome found failing text contrast on translucent badges and mid-transition nav links, which were corrected using semantic tokens.
- **Layout shift and SEO.** Mobile Lighthouse reported a CLS of 0.502, from a missing skeleton for the featured event, and an SPA fallback serving `index.html` for `/robots.txt`. After the fixes, CLS is 0.003.

**Co-author trailer.** AI-assisted commits use `Co-authored-by: Antigravity (Gemini)` with no email address, intentionally omitting the brief's `<AI@users.noreply.github.com>` placeholder so commits name the exact tool and model without fabricating a non-existent email.

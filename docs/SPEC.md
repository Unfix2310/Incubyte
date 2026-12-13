# TicketCraft — Technical Specification

Authority order when documents disagree: **SPEC.md > PLAN.md > AGENTS.md > existing code**. Stitch screens are *visual reference only*; this spec decides behaviour. Changing a rule means editing this file in a `docs:` commit first, then the tests.

Rule IDs (`BR-xx`) are referenced in test names (`BR-04: rejects 0 tickets`) so every rule is traceable to a test.

---

## 1. Goals and non-goals

**Goals**
- Pass every mandatory item of the Incubyte assignment (Release 1), then add the 8-minute reservation (Release 2).
- A real product: backend-driven content, reusable components, light and dark themes, accessible, fast on low-end devices.
- Genuine TDD with a readable commit history.

**Non-goals (deliberately out of scope)**
Payments or refunds, email or SMS, QR tickets, seat maps, ticket tiers, waitlists, recurring events, event images upload, geolocation, Redis, queues, websockets, i18n, multi-currency, a "Cancel Event" workflow, social login.

## 2. Releases

| Release | Contents | Tag |
|---|---|---|
| R1 | Auth, events CRUD, search, direct booking, my bookings, cancellation, add-seats, admin UI, seed, README (incl. complete "My AI Usage"), `prompts/` complete to date, test report | `v1.0.0` (safe submission point) |
| R2 | Reservation (8 min hold), checkout UI, quotas and rate limits, delete protection for live holds; "My AI Usage" and `prompts/` updated | `v1.1.0` |
| R3 | Deploy, perf and a11y pass, "My AI Usage" and `prompts/` updated | `v1.2.0` |

**R1 is built on the final data model** (derived availability, price snapshot, DB clock). R2 only adds one term to the availability formula and a new table. Nothing in R1 is rewritten.

**Every tag is a submission point.** Its AI documentation must be complete for all work up to that tag.

## 3. Decision log (final)

| ID | Decision |
|---|---|
| D1 | Event reads are public. Everything else requires authentication. |
| D2 | `capacity` is stored. `seatsAvailable` is derived (§6 BR-09). |
| D3 | `reservations` is a separate table. `POST /events/:id/book` stays as the spec's direct path and shares code with confirm. |
| D4 | Hold expiry is a time predicate, never a job. Time is read from the database after the event-row lock. Strict expiry, no grace. |
| D5 | Unit price is snapshotted when the hold is created (R2) or the booking is made (R1). |
| D6 | An event is deletable only with **no bookings (any status) and no live reservations**. |
| D7 | `PUT` takes `capacity`, never `seatsAvailable`. Event code is normalized. |
| D8 | Money is integer paise end to end. |
| D9 | `timestamptz` everywhere. Display and input are IST (`Asia/Kolkata`, +05:30, no DST). |
| D10 | **HttpOnly cookie session, single-origin deployment**, CSRF defence without tokens (§9). Bearer header is accepted as a second path for API clients. An `Authorization` header never falls back to the cookie. |
| D11 | Quotas and rate limits (§10.4), plus a per-reservation ticket cap. Quota checks are serialized per user (§10.2). |
| D12 | No payment. Checkout failures are defined in §11.5. |
| D13 | Random non-sequential booking reference. UUIDs in URLs. Someone else's booking is a 404. |
| D14 | Light and dark **semantic tokens from day one**. Components never use `dark:` utilities. |
| D15 | Trunk-based development on `main` by default. A short-lived branch is allowed when justified and approved (AGENTS.md §2). Red/green commits are pushed in batches. |
| D16 | Featured event is a backend flag. Exactly one event may be featured (partial unique index). |
| D17 | Optional `imageUrl` (https only) with bundled category fallback images. |
| D18 | `city` is a required free-text field with normalized matching and a facets endpoint. No geolocation. |
| D19 | Tailwind v4 is kept. Support floor: **Chrome 111, Safari 16.4, Firefox 128** (from Tailwind's compatibility page). A feature-detect banner warns older browsers; it does not make them compatible (§11.6). |
| D20 | Events that have started are immutable (no PUT, no add-seats). Reversible. |
| D21 | `MAX_TICKETS_PER_RESERVATION` (default 10) applies to reservations only. `/book` is limited only by available seats, as the assignment specifies. Availability is checked **first**. |
| D22 | Pure business rules live in `packages/shared` and are used by both API and web. |

## 4. Architecture

```
ticketcraft/
  AGENTS.md  README.md  docker-compose.yml  Dockerfile  .env.example
  .github/workflows/ci.yml
  docs/            SPEC.md PLAN.md adr/ test-report/
  prompts/         (verbatim AI chat exports — never edited)
  packages/shared/ pure rules, zod schemas, enums, error codes, types
  apps/api/        Express 5 + Drizzle + pg
    src/config  src/db{schema,client,migrations}  src/http{app,middleware,errors}
    src/modules/{auth,events,bookings,reservations,admin}/{routes,service,schema}
    src/clock.ts
    test/{factories,helpers}
  apps/web/        React + Vite + Tailwind v4
    src/{app,routes,features/{auth,events,bookings,checkout,admin},components,lib,styles}
    public/images/fallback/<category>.webp
```

- **Layering:** `routes` (HTTP only: parse, call, serialize) → `service` (one function per use case, owns the transaction) → Drizzle. Pure rules come from `packages/shared`. No repository interfaces: services take `{ db, clock, config }`.
- **Seams that exist:** `Clock` and the booking-reference generator. Nothing else is abstracted.
- **App factory:** `createApp({ db, clock, config })` so tests inject a database and a fixed clock.
- **Single origin:** in production Express serves the built SPA (`apps/web/dist`) and the API under `/api`. In dev, Vite proxies `/api` to the API. There is **no CORS configuration anywhere**.

## 5. Data model

All ids are `uuid` (`gen_random_uuid()`), all times `timestamptz`.

**users**: `id`, `name` (1–80), `email` (normalized lower/trim, ≤254), `password_hash`, `role` (`user`|`admin`, CHECK, default `user`), `created_at`. Unique index on `lower(email)`.

**events**: `id`, `code`, `name` (1–120), `description` (≤4000, default ''), `venue` (1–120), `city` (1–80), `category` (CHECK in enum), `starts_at`, `price_paise` (CHECK 1..10 000 000), `capacity` (CHECK 0..100 000), `image_url` (null or https, ≤2048), `is_featured` (default false), `created_at`, `updated_at`.
- `code` stored normalized; CHECK `code = upper(btrim(code))`; unique index.
- Partial unique index on `(is_featured) WHERE is_featured` (D16).
- Indexes: `starts_at`; `lower(city)`; `category`.

**bookings**: `id`, `reference` (unique), `user_id` (FK RESTRICT), `event_id` (FK RESTRICT), `tickets` (CHECK ≥1), `unit_price_paise`, `total_paise` (**bigint**, CHECK `= tickets::bigint * unit_price_paise`), `status` (`confirmed`|`cancelled`), `booked_at`, `cancelled_at`, `reservation_id` (R2, nullable, unique, FK RESTRICT). CHECK `(status='cancelled') = (cancelled_at IS NOT NULL)`.
Indexes: `(user_id, booked_at desc)`; `(event_id) WHERE status='confirmed'`.

**reservations** (R2): `id`, `user_id`, `event_id` (FK **CASCADE**), `tickets`, `unit_price_paise`, `created_at`, `expires_at`, `released_at`, `consumed_at`.
Indexes: `(event_id, expires_at) WHERE released_at IS NULL AND consumed_at IS NULL`; `(user_id, created_at)`.

`/book` has no ticket cap, so the max total is 10 000 000 × 100 000 = 10¹² paise. That exceeds int4, so `total_paise` is `bigint` (Drizzle `mode: 'number'`; safe below 2⁵³). The other money and count columns stay `integer`.

**Categories (enum, one source in `packages/shared`):** `concert`, `comedy`, `sports`, `conference`, `theatre`, `workshop`, with a display-label map (`conference` → "Tech & Conferences", etc.).

## 6. Time, money, clock

- **Clock.** Production clock = `SELECT clock_timestamp()` executed **after** the event-row lock in the same transaction. Tests inject a fixed clock. Every SQL predicate that depends on time takes `$now` as a parameter; nothing uses `now()` (transaction-start time) for gating decisions.
- **Why:** a confirm that waited for the lock must not validate against a stale transaction-start time, or it can oversell seats another customer's reservation already took.
- **IST helpers** (`packages/shared`): `istLocalToIso(date,'HH:mm')` → `${date}T${time}:00+05:30`; `formatIst(iso)`; `istDayBounds('YYYY-MM-DD')` for date filters (inclusive start, exclusive next-day start).
- **Money:** API and DB use paise (`pricePaise`, `totalPaise`, `minPricePaise`). Only the UI formats (`Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})`). Admin price input is entered in rupees (whole or two decimals) and converted by a tested pure function.

## 7. Business rules

**Events**
- **BR-01** Event code is unique case-insensitively. It is trimmed and uppercased on write and must match `^[A-Z0-9][A-Z0-9-]{2,29}$`. A duplicate on create or update → `409 EVENT_CODE_TAKEN`. The unique-violation error is also caught (two admins racing).
- **BR-02** Create/update validation: `startsAt` strictly in the future; `pricePaise` 1..10 000 000; `capacity` 0..100 000 (0 = published, tickets not yet released); `city` required; `imageUrl` null or `https://` URL ≤2048; `category` in enum.
- **BR-03** An event whose `startsAt <= now` cannot be updated or receive seats → `409 EVENT_STARTED` (D20).
- **BR-10** `PUT` may not set `capacity` below `ticketsSold + ticketsHeld` → `409 CAPACITY_BELOW_COMMITTED` with `details.committed`. `add-seats` adds `1..100 000` and the result must stay ≤100 000.
- **BR-11** Delete is allowed only if the event has **zero bookings of any status** and **zero live reservations**. Otherwise `409 EVENT_HAS_BOOKINGS` or `409 EVENT_HAS_ACTIVE_RESERVATIONS` (with `details.retryAfterSeconds`). Non-live reservation rows are removed by cascade.
- **BR-12** At most one featured event. Setting `isFeatured: true` unfeatures the previous one in the same transaction.
- **BR-13** *Upcoming* = `startsAt > now`.

**Availability and booking**
- **BR-09** `seatsAvailable = capacity − Σ tickets of confirmed bookings − Σ tickets of live reservations` (live = not consumed, not released, `expires_at > now`; R1 has no reservations). It is never stored.
- **BR-04** `tickets` must be a JSON integer ≥ 1. Order of checks: integer ≥ 1 (`400 VALIDATION_ERROR`) → `tickets > seatsAvailable` (`409 INSUFFICIENT_SEATS`, `details.available`) → **reservations only:** `tickets > MAX_TICKETS_PER_RESERVATION` (`409 TICKET_LIMIT_EXCEEDED`, `details.max`). Strings, decimals, `null`, negatives are rejected. A rejected request never changes seats.
- **BR-05** An event with `startsAt <= now` cannot be booked → `409 EVENT_STARTED`.
- **BR-06** A booking stores `unit_price_paise` at the time of booking and `total_paise = unit × tickets`. Later price edits never change existing bookings.
- **BR-07** `GET /bookings/me` returns only the caller's bookings. Another user's booking id → `404`.

**Cancellation**
- **BR-08** Only the owner can cancel. Only `confirmed` bookings, only while `event.startsAt > now`. Result: `status=cancelled`, `cancelled_at` set; seats return implicitly through BR-09. Second cancel → `409 ALREADY_CANCELLED`. Check order: ownership (404) → already cancelled → started (`409 CANCEL_WINDOW_CLOSED`). Cancelling is atomic (`UPDATE … WHERE status='confirmed'`), so concurrent cancels yield exactly one success.

**Display status (derived, never stored)**
- **BR-14** `displayStatus`: `cancelled` if cancelled; else `completed` if event started; else `upcoming`. `canCancel = status='confirmed' && startsAt > now`. Event `availability` ∈ `started | coming_soon (capacity = 0) | sold_out | few_left (≤ FEW_LEFT_THRESHOLD=20) | available`; `bookable = available | few_left`. Both are computed by the same pure shared functions on server and client.

## 8. API contract

Conventions: JSON only. Error envelope `{ "error": { "code", "message", "details"? } }`. Timestamps ISO-8601 UTC. All list endpoints paginate: `page` (≥1), `pageSize` (default 12, max 50). Route order: `/events/search`, `/events/facets` are declared **before** `/events/:id`; `:id` must be a UUID (else `404`).

**Error codes** (HTTP): `VALIDATION_ERROR` 400 (`details`: `[{path,message}]`) · `UNAUTHENTICATED` 401 · `INVALID_CREDENTIALS` 401 · `FORBIDDEN` 403 · `CSRF_REJECTED` 403 · `NOT_FOUND` 404 · `EMAIL_TAKEN` 409 · `EVENT_CODE_TAKEN` 409 · `INSUFFICIENT_SEATS` 409 · `TICKET_LIMIT_EXCEEDED` 409 · `EVENT_STARTED` 409 · `ALREADY_CANCELLED` 409 · `CANCEL_WINDOW_CLOSED` 409 · `CAPACITY_BELOW_COMMITTED` 409 · `EVENT_HAS_BOOKINGS` 409 · `EVENT_HAS_ACTIVE_RESERVATIONS` 409 · `RESERVATION_EXPIRED` 409 · `RESERVATION_RELEASED` 409 · `RATE_LIMITED` 429 (`Retry-After` header, `details.retryAfterSeconds`).

**Shapes**
- *Event:* `id, code, name, description, venue, city, category, startsAt, pricePaise, capacity, seatsAvailable, imageUrl, isFeatured, availability, bookable`. Admin scope adds `ticketsSold, ticketsHeld`.
- *Booking:* `id, reference, status, displayStatus, tickets, unitPricePaise, totalPaise, bookedAt, cancelledAt, canCancel, event{id,code,name,venue,city,category,startsAt,imageUrl}`.
- *Reservation (R2):* `id, eventId, tickets, unitPricePaise, totalPaise, createdAt, expiresAt, serverNow, status(active|expired|released|consumed), bookingId|null, event{…}`.

**Release 1**

| Method & path | Auth | Notes |
|---|---|---|
| `POST /api/auth/register` | none | `{name,email,password}` → 201 `{user,token}` + session cookie. Password 8..128. `409 EMAIL_TAKEN`. |
| `POST /api/auth/login` | none | → 200 `{user,token}` + cookie. One generic `401 INVALID_CREDENTIALS` for unknown email or bad password. Constant-time compare; hash a dummy when the email is unknown. |
| `POST /api/auth/logout` | cookie | 204, clears cookie. |
| `GET /api/auth/me` | cookie/Bearer | `{user}` (SPA bootstrap). `401` when anonymous. |
| `GET /api/events` and `GET /api/events/search` | public | Same handler. Filters: `q` (name or venue, `ILIKE`, wildcards escaped, ≤100 chars), `venue`, `city` (case-insensitive exact), `category` (comma list), `dateFrom`, `dateTo` (IST days, inclusive), `minPricePaise`, `maxPricePaise`, `featured=true\|false`, `sort=date\|priceAsc\|priceDesc` (default `date`, ties by id). Default scope is upcoming only. `scope=all` is admin-only (`403` otherwise) and adds `ticketsSold/ticketsHeld`. Response `{items,page,pageSize,total}`. |
| `GET /api/events/facets` | public | `{cities[], categories[{value,count}], priceRangePaise{min,max}}` over upcoming events. |
| `GET /api/events/:id` | public | Event, including started events (so the "closed" state can render). |
| `POST /api/events` | admin | → 201. BR-01, BR-02, BR-12. |
| `PUT /api/events/:id` | admin | Full replacement of editable fields. BR-01..03, BR-10, BR-12. |
| `DELETE /api/events/:id` | admin | 204. BR-11. |
| `POST /api/events/:id/add-seats` | admin | `{seats}` → updated event. BR-03, BR-10. |
| `POST /api/events/:id/book` | user | `{tickets}` → 201 booking. BR-04..06. |
| `GET /api/bookings/me` | user | `view=upcoming\|past\|cancelled` (default `upcoming`). Sort: upcoming by `startsAt` asc, others desc. Includes `counts{upcoming,past,cancelled}`. |
| `GET /api/bookings/:id` | user | Owner only (BR-07). |
| `POST /api/bookings/:id/cancel` | user | BR-08 → 200 booking. |
| `GET /api/admin/stats` | admin | `{totalEvents, upcomingEvents, confirmedBookings, ticketsAvailable, ticketsHeld}` (`ticketsAvailable` = Σ seatsAvailable over upcoming events). |
| `GET /api/health` | public | `{status:'ok', db:'ok'}`; `503` if the DB is unreachable. |

**Release 2 additions**

| Method & path | Auth | Notes |
|---|---|---|
| `POST /api/events/:id/reservations` | user | `{tickets}` → 201 reservation. §10. |
| `GET /api/reservations/:id` | owner | Reservation with derived `status`, `serverNow`. |
| `DELETE /api/reservations/:id` | owner | 204. Idempotent for expired/released; `409` if consumed. |
| `POST /api/reservations/:id/confirm` | owner | 201 booking; **200 with the same booking** if already consumed. |

## 9. Authentication and security

**Session.** `login`/`register` set the cookie and also return `token` in the body (for curl/Postman graders and API clients). The SPA **ignores the body token** and relies on the cookie.
- Cookie: `HttpOnly; Secure` (prod); `SameSite=Lax; Path=/`; name `__Host-tc_session` in production, `tc_session` in dev (the `__Host-` prefix requires HTTPS). `Max-Age = SESSION_TTL_HOURS` (default 24 h).
- Token: JWT HS256 via `jose`, claims `sub, iat, exp` only. `JWT_SECRET` ≥ 32 chars, validated at startup (fail fast).
- Auth middleware accepts `Authorization: Bearer …` **or** the cookie. If an `Authorization` header is present, only that header is evaluated: an invalid, expired or non-Bearer value → `401`, with no cookie fallback. The middleware records how the request authenticated. It loads `{id, role}` from the database on every request, so role changes apply immediately. Role is never read from the token and never accepted in a request body.
- Passwords: `node:crypto` `scrypt` (N=2^15, r=8, p=1, 16-byte salt, 64-byte key), stored as `scrypt$N$r$p$salt$hash`, compared with `timingSafeEqual`. [verify cost parameters against current OWASP guidance and measure on the deploy target]
- Admin accounts come only from the seed script. No default password in production.

**CSRF (no tokens).** Applies to unsafe methods (`POST/PUT/PATCH/DELETE`) unless the request has **successfully authenticated with a Bearer token**. The mere presence of an `Authorization` header skips nothing. `register` and `login` are checked too, so API clients must send `X-Requested-With` on them (show this in the README).
1. If `Origin` is present it must equal `APP_ORIGIN`; if `Sec-Fetch-Site` is present it must be `same-origin` or `none`.
2. Header `X-Requested-With: ticketcraft` must be present (a custom header forces a CORS preflight, which fails because CORS is not enabled).
3. Bodies are parsed only as `application/json`.
Failure → `403 CSRF_REJECTED`. The web client adds the header in one place (`lib/api.ts`). Rationale: single origin + `SameSite=Lax` + JSON-only API makes this sufficient. OWASP lists origin verification and custom headers as accepted defences. Tokens would add state with no extra protection here.

**Other.** `helmet` with CSP `default-src 'self'; img-src 'self' data: https:; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'`. The theme bootstrap is the external file `/theme-init.js`, so no inline script is needed. `compression`. JSON body limit 50 kb. Request logging with `pino-http`, no secrets or cookies logged.
`trust proxy` is set from `TRUST_PROXY_HOPS` (required behind Render, Railway, Fly: otherwise every user shares the proxy IP and `Secure` handling and IP limits break).
IP rate limiting with `express-rate-limit` (memory store; single instance by design): `/api/auth/*` 20 requests per 15 min per IP; everything else 300 per minute per IP. Disabled in tests via config. Registration reveals whether an email exists (product trade-off, mitigated by the limiter).

## 10. Reservation design (R2)

### 10.1 Principle
A reservation is a row with `expires_at`. **Nothing runs at expiry.** An expired row simply stops counting in BR-09. No timer, no cron, no sweeper, no polling, no Redis. A closed browser needs no cleanup.

### 10.2 Lock order
Order: **user row (reserve only) → events row → reservation/booking rows**. Every operation that changes availability (reserve, confirm, direct book, cancel, add-seats, update capacity, delete) takes `SELECT … FROM events WHERE id=$1 FOR UPDATE` first. This serializes per event.

Per-user quotas span events, so an event lock cannot protect them. **Reserve** first takes `SELECT id FROM users WHERE id=$userId FOR NO KEY UPDATE`. Only reserve can increase a user's quota counts, so no other operation needs this lock, and no transaction may take it after an event lock. Use `NO KEY UPDATE`, not `FOR UPDATE`: inserting a booking takes a key-share lock on the user row (foreign key), and `FOR UPDATE` would let a book and a reserve by the same user deadlock.

### 10.3 Algorithms (steps; implementation is test-driven)
**Reserve(user, event, tickets)**
1. Validate `tickets` is an integer ≥1 (zod). Begin transaction; lock the user row, then the event row (`404` if missing) (§10.2).
2. `now = clock.now()`. If `startsAt <= now` → `EVENT_STARTED`.
3. Quotas (§10.4). Over limit → `429 RATE_LIMITED`. The live-hold count excludes the caller's hold on this event, which step 4 replaces.
4. Release the caller's own live hold on this event (`released_at = now`). Rolled back automatically if a later step fails.
5. Compute `seatsAvailable` (BR-09) and apply BR-04.
6. Insert: `expires_at = LEAST(now + RESERVATION_TTL_SECONDS, startsAt)`, `unit_price_paise = event.price_paise` (D5).
7. Commit. Response includes `serverNow` so the client counts down from server time, not its own clock.

**Confirm(user, reservationId)**
1. Read the reservation to find its event; lock the event row; re-read the reservation `FOR UPDATE`. Not found or not owner → `404 NOT_FOUND` ("no longer available", which also covers a deleted event).
2. `consumed_at` set → return the existing booking (idempotent, 200).
3. `released_at` set → `409 RESERVATION_RELEASED`.
4. `now = clock.now()` (after the lock). `expires_at <= now` → `409 RESERVATION_EXPIRED` (strict; the UI offers "Reserve again").
5. `startsAt <= now` → `409 EVENT_STARTED`.
6. Insert the booking with the reservation's `unit_price_paise`, set `reservation_id`, set `consumed_at`. `UNIQUE(reservation_id)` is the backstop for double confirms.
No capacity re-check is needed: the hold was already counted. The invariant `confirmed + live holds ≤ capacity` is asserted by tests.

**Direct book (`POST /events/:id/book`)**: lock event, `now`, started check, release the caller's own live hold on that event, BR-09/BR-04, insert booking. Shares the booking-insert function with Confirm.

**Release (DELETE)**: sets `released_at` if live; no-op for expired/released; `409` if consumed.

### 10.4 Quotas (D11) — all counted from the `reservations` table
| Rule | Default | Env |
|---|---|---|
| Live holds per user per event | 1 (a new hold replaces the old one) | fixed |
| Live holds per user across events | 3 | `MAX_LIVE_HOLDS_PER_USER` |
| Reservation creations per user per rolling 10 min (includes replaced/released/expired) | 10 | `RESERVATION_CREATES_PER_10_MIN` |
| Tickets per reservation (not `/book`) | 10 | `MAX_TICKETS_PER_RESERVATION` |
`Retry-After` = seconds until the user's earliest live hold expires (live-hold limit) or until the oldest counted creation leaves the window (rate limit). The table is its own ledger, so limits survive restarts and work across instances. Admins are exempt. IP limits remain as in §9.

### 10.5 Client behaviour (no polling)
- The client stores nothing authoritative. Checkout URL is `/checkout/:reservationId`; a refresh calls `GET /reservations/:id`.
- One display timer computes remaining time from `expiresAt − serverNow` anchored to `performance.now()` (immune to the user changing the device clock). It is isolated in `CountdownTimer` so only that node re-renders each second.
- On expiry the UI flips to the expired state locally; the server remains the only authority (a confirm after expiry is rejected anyway).
- `visibilitychange` re-syncs from the server after the tab sleeps.
- `aria-live` is announced only at 1:00 and 0:00, never every second.
- Event lists and detail refetch on window focus and navigation. A `409 INSUFFICIENT_SEATS` carries `details.available` so the UI corrects itself without polling.

## 11. Frontend

### 11.1 Routes
`/` discovery · `/events/:id` · `/login` · `/register` · `/my-bookings` (auth) · `/bookings/:id` (confirmation, auth) · `/checkout/:reservationId` (R2, auth) · `/admin` · `/admin/events` · `/admin/events/new` · `/admin/events/:id/edit` (admin). Unauthenticated → `/login?next=…` (the original URL, including quantity query, is restored). Non-admin on admin routes → 403 page. Unknown → 404 page. Admin routes are lazy-loaded chunks.

### 11.2 Data and state
`lib/api.ts` is a typed fetch wrapper: same-origin, `credentials:'same-origin'`, adds the CSRF header, converts the error envelope into `ApiError{code,status,details}`. TanStack Query for server state; filters live in the **URL query string** (shareable, back button works); no global store. Invalidation: book/cancel/confirm → `events`, `event/:id`, `bookings`, `stats`; admin mutations → `events`, `facets`, `stats`. Forms are plain controlled components validated with the shared zod schemas (no form library unless three more forms appear).

### 11.3 Reusable, data-driven components
`AppShell`, `AdminShell`, `ThemeToggle`, `EventCard`, `EventHero` (renders the `isFeatured` event; hidden when any filter or search is active), `EventImage`, `FilterBar` (search, category chips, city, date range, price range, clear), `AvailabilityBadge`, `TicketStepper` (R1 direct booking: clamped to `seatsAvailable`; R2 checkout: `min(seatsAvailable, MAX_TICKETS_PER_RESERVATION)`), `PriceSummary`, `BookingCard`, `CountdownTimer` (R2), `ConfirmDialog` (native `<dialog>`), `Alert`/`Toast` (`aria-live`), `EmptyState`, `ErrorState` (retry), `Skeleton`, `Pagination`, `DataTable`, `EventForm` (create and edit), `AddSeatsDialog`. Components receive typed props from API data; no hard-coded event content anywhere.

`EventImage`: `imageUrl ?? fallback`, fixed aspect-ratio box (no layout shift), `loading="lazy"`, `decoding="async"`, `referrerPolicy="no-referrer"`, `onError` → bundled `/images/fallback/<category>.webp` (≤80 KB each, 1280×720). Fallback images must be licence-clean (own, generated, or a licence that allows reuse). **Do not reuse the Stitch `googleusercontent` images.** [DATA GAP: UNVERIFIED reuse rights]

### 11.4 Theme (D14)
- Semantic tokens defined in `styles/theme.css` with Tailwind v4 `@theme`, overridden under `.dark`. Names: `canvas, surface, surface-low, surface-high, ink, muted, border, border-strong, accent, accent-hover, on-accent, accent-text, danger, on-danger, success, warning, focus-ring`.
- `/theme-init.js` (external, synchronous, <400 B) reads `localStorage.tc-theme` (`light|dark|system`, default `system`) and sets `class="dark"` and `color-scheme` before first paint (no flash). `ThemeToggle` writes the preference. Every `localStorage` access is wrapped in try/catch.
- Values (from DESIGN.md, **adjusted for contrast** — measured WCAG ratios):

| Token | Light | Dark | Check |
|---|---|---|---|
| canvas | `#FAF8F5` | `#09090B` | — |
| surface | `#FFFFFF` | `#18181B` | — |
| ink | `#2C2520` | `#FAF8F5` | 14.2 / 18.8 |
| muted | `#6B625B` | `#A1A1AA` | 5.6 / 7.8 on canvas |
| accent (button fill) | **`#C2410C`** | `#F97316` | — |
| on-accent | `#FFFFFF` | **`#09090B`** | **5.18** / **7.10** |
| accent-text (links, small orange text) | `#C2410C` | `#F97316` | 4.89 / 6.32 |
| border (decorative dividers) | `#D6CFC7` | `#27272A` | decorative only |
| border-strong (inputs, controls) | ≥3:1 against its background | ≥3:1 | enforced by test |

  **Design correction:** the Stitch primary `#EA580C` with white text measures **3.56:1**, which fails WCAG AA for the 13 px button labels (needs 4.5). `#EA580C` is allowed only for large text and non-text decoration. White on `#F97316` in dark mode measures 2.80:1, so dark mode uses dark text on orange. The `#D6CFC7` hairline is 1.46:1 on the canvas: fine for dividers, **not** for input borders (WCAG 1.4.11).
- A unit test parses `theme.css`, resolves both themes and asserts the AA pairs above (text ≥4.5, large ≥3, control borders ≥3). A lint test fails if any file under `src/` contains `dark:`.
- Fonts: Plus Jakarta Sans (headings) and Inter (body) from `@fontsource-variable/*`, latin subset, `font-display: swap`, self-hosted. Icons: `lucide-react` (tree-shaken SVG). No icon font, no CDN.
- Numerals: `tabular-nums` on prices, dates, counts, countdown.

### 11.5 Screen states (each is a test)
- **Login:** idle, submitting, invalid credentials, field errors, already signed in → redirect.
- **Register:** field errors (email format, password <8, mismatch), email taken.
- **Discovery:** loading skeleton, results, empty (with "Clear filters"), error + retry, hero shown/hidden, URL-synced filters, city preference remembered in `localStorage`.
- **Event detail:** `available`, `few_left`, `sold_out` and `coming_soon` (stepper and button disabled), `started` ("Booking closed" panel), logged-out (CTA → login with `next`), stepper clamped, stale `409` corrected from `details.available`, loading, 404.
- **Book (R1):** quantity → confirm dialog with total → submitting → success navigates to `/bookings/:id`. Errors: `INSUFFICIENT_SEATS`, `EVENT_STARTED`, `401`.
- **My Bookings:** tabs upcoming/past/cancelled with counts, empty state per tab, cancel dialog, submitting, success toast, failure toast with the specific message (`CANCEL_WINDOW_CLOSED`, `ALREADY_CANCELLED`), the button hidden when `canCancel=false`. **No refund copy.** Label is "Total".
- **Admin:** dashboard stats; events table (search, category, city, pagination, includes past events); form with field errors (code taken, date in the past, price, capacity); saved toast; add-seats dialog showing resulting capacity; delete confirm; delete rejected showing the reason (bookings, or live reservations with retry time); 403 for non-admins; featured toggle.
- **Checkout (R2):** reservation-creation errors (`TICKET_LIMIT_EXCEEDED`, `RATE_LIMITED`), active, <60 s warning, expired ("Reserve again", confirm disabled), retryable failure ("Your tickets are still held, try again" only for network/5xx), terminal states (`EVENT_STARTED`, event removed, reservation replaced or released), cancel-reservation dialog, already-consumed → confirmation. The cancellation policy line appears above the confirm button.

### 11.6 Performance and compatibility
- **Support floor:** Chrome 111, Safari 16.4, Firefox 128 (Tailwind v4's documented floor). Vite `build.target` is set lower (`chrome99`, `edge99`, `firefox98`, `safari15.4`) so slightly older browsers can still run the JavaScript; this is best effort and untested, not support. The built CSS is inspected for `@property`; if present, `index.html` includes a tiny detector (`CSS.registerProperty` missing → static "Your browser is out of date" notice). The notice only informs: it neither adds compatibility nor prevents visual breakage. Devices below the floor (for example iPhone 7, which stops at iOS 15) are unsupported. Tailwind 4.1+ has CSS fallbacks, so pages may still be usable there. Revisit v3.4 if real users need these devices. [DATA GAP: UNVERIFIED share of target audience below the floor]
- **Budgets (targets we chose, enforced by a CI script):** initial route JS ≤ 150 KB gzip, CSS ≤ 25 KB gzip, each fallback image ≤ 80 KB, no render-blocking third-party requests.
- Route-level code splitting (admin separate), no date library (`Intl` with `timeZone:'Asia/Kolkata'`), no animation library, `prefers-reduced-motion` respected, tap targets ≥44 px.
- **Accessibility:** labels on all inputs, error summary linked to fields, focus trapped and restored by `<dialog>`, visible focus ring token, colour never the only cue, `axe` run on key pages in Playwright.

## 12. Seed data (`npm run db:seed`)
Idempotent (keyed by event code / email). Admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD` (required; refuses to run in production without them), one demo user, about 12 events across at least 4 cities and all categories with **dates relative to now**, covering: one featured, one `few_left`, one `sold_out`, one starting in about 1 hour, one that started 2 hours ago (inserted directly because the API forbids past dates), one free of bookings (deletable), one with bookings in each status. The seed is for screenshots and demos only; tests use factories.

## 13. Testing strategy
- **Vitest** everywhere. Pure rules (`packages/shared`): table-driven unit tests, target 100 % lines.
- **API:** `supertest` against `createApp` with a **real PostgreSQL** (`docker-compose` service on port 5433 and a GitHub Actions service container). The tables are truncated between tests (not rolled back, because concurrency tests need multiple connections). DB test files run sequentially. Pool size ≥ 20 in tests. In-memory fakes are forbidden for DB logic.
- **Concurrency tests (required):** N parallel reserves/books for K seats → exactly K granted and seats never negative; two parallel cancels → one `200`, one `409`, seats returned once; two admins create the same code → one `201`, one `409`; confirm vs reserve at the expiry boundary with an injected clock → exactly one wins and the invariant `confirmed + live holds ≤ capacity` holds after every chaos run.
- **Web:** Testing Library + MSW; `vi.useFakeTimers` for the countdown; one test per state in §11.5.
- **E2E:** Playwright, two tests (R1 golden path, R2 golden path) against the built app, with `@axe-core/playwright` on key pages.
- **Coverage (targets we chose):** shared 100 %, api ≥ 90 %, web ≥ 80 % lines. The README test report is generated by `npm run test:report` into `docs/test-report/`.
- Test names start with the rule: `BR-04: rejects 2.5 tickets`.

## 14. Configuration (`.env.example`)
`NODE_ENV`, `PORT`, `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `SESSION_TTL_HOURS=24`, `APP_ORIGIN`, `TRUST_PROXY_HOPS`, `RESERVATION_TTL_SECONDS=480`, `MAX_TICKETS_PER_RESERVATION=10`, `MAX_LIVE_HOLDS_PER_USER=3`, `RESERVATION_CREATES_PER_10_MIN=10`, `FEW_LEFT_THRESHOLD=20`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. Parsed once with zod at startup; the process exits with a clear message if invalid.

## 15. Deployment
One container: multi-stage `Dockerfile` builds shared → web → api into a non-root `node:22-alpine` image (`USER node`, built-in `HEALTHCHECK` against `GET /api/health`); Express serves `apps/web/dist` (hashed `/assets/*` with `Cache-Control: public, max-age=31536000, immutable`; `index.html` with `no-cache`) plus an SPA fallback for non-`/api` paths. Release-step migrations and production seeding run with the compiled image (`node apps/api/dist/db/migrate.js` and `node apps/api/dist/db/seed.js`; in `NODE_ENV=production`, seeding refuses to run without explicit `ADMIN_EMAIL` and a non-placeholder `ADMIN_PASSWORD`). Serve over HTTPS with `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (≥ 32 chars), `APP_ORIGIN`, and `TRUST_PROXY_HOPS=1` so `Secure` `__Host-tc_session` cookies and proxy IP rate limits work correctly. Provider-agnostic (Render, Railway, Fly) with a managed PostgreSQL (for example Neon). Only transaction-level locks are used, so pooled connections are safe. Free tiers may cold-start slowly and some expire databases; [DATA GAP: UNVERIFIED current free-tier terms], so check before depending on a demo.
Why not Vercel + a separate API host: two sites make the session cookie third-party, which Safari and Firefox block by default. A proxy rewrite would work but adds a hop and a second config to own.

## 16. Known limitations (state them in the README)
Stateless JWT cannot be revoked before expiry (24 h, HttpOnly). IP limiter state is per-instance. An event with bookings can never be deleted (no cancel-event workflow). The 8-minute hold protects a short checkout; there is no payment. `/book` has no ticket cap, so one account can book every seat (rate limits only slow this). Remote `imageUrl`s are not resized by us.

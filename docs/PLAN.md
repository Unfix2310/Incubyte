# TicketCraft — Implementation Plan

Companion to `SPEC.md` (rules, API, data) and `AGENTS.md` (how the agent works). Each slice is a vertical, reviewable unit. Inside a slice: API first, UI after. **Test names below are the starting list**; the agent proposes adjustments before starting, the human approves, then red → green → refactor.

Legend: **R** = red commit (`test:`), **G** = green commit (`feat:`/`fix:`), **Rf** = refactor. A "cycle" is R+G(+Rf). Slice sizes are rough counts of cycles, not time.

---

## Phase 0 — Skeleton (non-TDD, labelled `chore`)

### S0 · Repo, tooling, CI, theme foundation (~12 commits)
1. `chore: init npm workspaces (packages/shared, apps/api, apps/web)`, strict TS configs, eslint, prettier, `.editorconfig`, `.gitignore`, `.env.example`.
2. `chore: add docker-compose postgres (dev 5432, test 5433)`; `config` module (zod env, fail-fast); a first **TDD cycle**: `BR-env: rejects JWT_SECRET shorter than 32 chars`.
3. `chore: add vitest to all packages` + DB test helper (`truncateAll`, pool ≥20).
4. **Cycle:** `health: reports db ok` and `health: returns 503 when db unreachable` (R/G).
5. `chore: GitHub Actions` (Postgres service; lint, typecheck, test, build, size check script stub).
6. `chore: git hooks` (pre-commit lint+typecheck, commit-msg format, pre-push full suite).
7. `chore(web): vite + react + tailwind v4 + router + query + shell`, self-hosted fonts, `lucide-react`.
8. **Theme cycles (TDD):**
   - `theme: every text/background token pair meets WCAG AA in light`
   - `theme: every text/background token pair meets WCAG AA in dark`
   - `theme: control borders meet 3:1 in both themes`
   - `theme: no source file uses dark: utilities`
   - `theme-init: applies stored preference before paint; falls back to system; survives blocked storage`
   - `ThemeToggle: cycles light → dark → system and persists`
9. `chore(web): verify built CSS for @property; add unsupported-browser detector` (test: detector shows notice when `CSS.registerProperty` is missing).
10. `docs: add SPEC.md, PLAN.md, AGENTS.md` (first docs commit may come before step 1).

**DoD:** CI green on `main`; `npm test` runs all packages; theme tests pass; empty shell renders in both themes.

---

## Release 1

### S1 · Shared pure rules (`packages/shared`) (~14 cycles, no DB)
- `BR-01: normalizeEventCode trims and uppercases` · `BR-01: rejects code with spaces/underscore/too short/too long`
- `BR-04: validateTicketCount rejects 0, -1, 2.5, "2", null, NaN` · `BR-04: availability error wins over ticket-limit error` · `BR-04: accepts 1..available with no max; 1..min(available,max) with one`
- `BR-06: computeTotal multiplies unit price by tickets` · `BR-06: total at max price × max capacity is an exact safe integer`
- `BR-14: eventAvailability returns started/coming_soon/sold_out/few_left/available with boundary at startsAt === now (started)` · `BR-14: few_left threshold is inclusive at 20`
- `BR-08: canCancel false when cancelled; false when started; true otherwise; boundary at startsAt === now (false)`
- `BR-14: bookingDisplayStatus cancelled/completed/upcoming`
- `BR-09: computeSeatsAvailable subtracts sold and live holds; never negative`
- `BR-13: isUpcoming strict >`
- `D9: istLocalToIso builds +05:30 instants` · `D9: istDayBounds is inclusive start, exclusive next day` · `D9: formatIst renders Asia/Kolkata`
- `D8: rupeesToPaise parses "1,499", "1499.50", rejects "-1", "abc", "1.234"` · `D8: paise limits (1..10_000_000)`
- zod schemas: register, login, event body (BR-02: past date, price, capacity, https image, category, city), add-seats, ticket body, list query (pagination caps, comma categories, date format).
- Error code enum and `AppError`.

**DoD:** shared at 100 % lines; no `Date.now()` inside rules (functions take `now`).

### S2 · Auth API (~16 cycles)
Migration: `users`.
- `register: creates user with role=user and returns user without password hash`
- `register: ignores role/isAdmin sent in the body`
- `register: normalizes email; duplicate (any case) → 409 EMAIL_TAKEN`
- `register: two parallel registrations of one email → one 201, one 409`
- `register: rejects password <8 and >128, name empty, bad email`
- `register: sets HttpOnly SameSite=Lax cookie; Secure when NODE_ENV=production`
- `login: valid credentials → 200, cookie, token in body`
- `login: wrong password and unknown email give identical 401 body`
- `login: unknown email still performs a hash (timing guard: dummy verify is invoked)`
- `password: stored as scrypt$… and never equals plaintext; verify uses timingSafeEqual`
- `me: returns user for cookie; for Bearer; 401 for none/garbage/expired token`
- `me: role change in DB applies to the next request (role not cached in token)`
- `logout: clears cookie`
- `csrf: POST without X-Requested-With and without Authorization → 403 CSRF_REJECTED`
- `csrf: foreign Origin → 403; Sec-Fetch-Site cross-site → 403; same-origin passes`
- `csrf: only a successfully authenticated Bearer request skips the CSRF check`
- `auth: invalid Authorization header + valid session cookie → 401, nothing changes`
- `requireAdmin: 401 anonymous, 403 user, pass admin`
- `config: production cookie name uses __Host- prefix`
(IP rate limiter wired in S14 behind config.)

### S3 · Events API: create, read (~14 cycles)
Migration: `events` (+ indexes, CHECKs, featured partial unique).
- `BR-01: create with duplicate code → 409 EVENT_CODE_TAKEN` · `…case-insensitive (tc-1 vs TC-1)` · `…two parallel creates → one 201, one 409`
- `BR-02: rejects past startsAt, price 0, price > max, capacity -1, capacity > max, bad category, empty city, http:// imageUrl, javascript: imageUrl`
- `create: only admin (401/403)`
- `BR-02: capacity 0 is accepted; availability is coming_soon and not bookable`
- `create: persists normalized code and returns derived seatsAvailable == capacity`
- `BR-12: creating a featured event unfeatures the previous one atomically` · `BR-12: DB rejects two featured rows even if the service is bypassed`
- `get: returns event by id, including started events; non-UUID → 404; unknown → 404`
- `get: availability and bookable fields follow BR-14 (injected clock)`

### S4 · Events API: update, add-seats, delete (~12 cycles)
- `BR-01: update to another event's code → 409; own code unchanged → 200`
- `BR-03: update/add-seats on a started event → 409 EVENT_STARTED`
- `BR-02: update validates like create`
- `BR-10: add-seats increases capacity and seatsAvailable; rejects 0, -1, 2.5, > limit; total ≤ 100 000`
- `BR-12: update isFeatured moves the flag`
- `delete: removes an event with no bookings (204)`; `delete: unknown → 404`
- *(BR-10 capacity floor and BR-11 bookings guard are added in S5 once bookings exist.)*

### S5 · Bookings API (~26 cycles) — the mandatory core
Migration: `bookings`.
**Book**
- `BR-04: rejects 0, -1, 2.5, "2", null; seats unchanged` (each case asserts seats before == after)
- `BR-04: tickets > available → 409 INSUFFICIENT_SEATS with details.available; seats unchanged`
- `BR-04: /book accepts more than 10 tickets when seats are available`
- `BR-06: a total above 2^31 paise is stored exactly`
- `BR-05: started event → 409 EVENT_STARTED; seats unchanged`
- `BR-05: event starting exactly now is rejected`
- `book: creates confirmed booking with reference, unit price, total, bookedAt; seatsAvailable decreases by tickets`
- `BR-06: later price change does not alter existing booking totals`
- `book: unauthenticated → 401; unknown event → 404`
- `concurrency: 30 parallel books of 1 ticket for 10 seats → exactly 10 succeed, rest 409, seatsAvailable = 0`
- `concurrency: two parallel books of the last ticket → one 201, one 409`
- `reference: unique, matches /^TC-BK-[A-Z2-7]{6}$/; collision retries (generator seam)`
**My bookings**
- `BR-07: returns only the caller's bookings`; `view=upcoming|past|cancelled` filtering and ordering; `counts`; pagination
- `BR-14: displayStatus and canCancel computed with injected clock`
- `get /bookings/:id: owner 200; other user 404; unknown 404`
**Cancel**
- `BR-08: owner cancels a confirmed booking before start → 200, cancelledAt set, seatsAvailable restored`
- `BR-08: other user → 404 and nothing changes`
- `BR-08: already cancelled → 409 ALREADY_CANCELLED; seats not returned twice`
- `BR-08: started event → 409 CANCEL_WINDOW_CLOSED; boundary startsAt === now rejected`
- `BR-08: two parallel cancels → one 200, one 409; seats returned once`
**Guards completed now that bookings exist**
- `BR-11: delete with a confirmed booking → 409 EVENT_HAS_BOOKINGS`; `…with only cancelled bookings → still 409`; `FK RESTRICT backs the service check`
- `BR-10: update capacity below sold → 409 CAPACITY_BELOW_COMMITTED with details.committed`; `…equal to sold → 200`
- `BR-09: seatsAvailable in list/detail matches Σ confirmed after book and cancel`
**Admin stats**
- `stats: totals match fixtures; non-admin 403`

### S6 · Discovery API: list, search, facets (~14 cycles)
- `BR-13: list returns only upcoming events; started excluded`
- `list: default sort by startsAt asc with stable tie-break; priceAsc/priceDesc`
- `search: q matches name or venue case-insensitively; % and _ treated literally`
- `search: venue, city (case-insensitive exact), category (single and comma list)`
- `search: dateFrom/dateTo use IST day bounds (event at 23:30 IST and 00:30 IST next day land on the correct sides)`
- `search: min/max price inclusive; min > max → 400`
- `search: filters combine with AND`
- `featured=true returns only the featured event; featured=false excludes it`
- `pagination: page/pageSize caps (pageSize ≤ 50), total correct`
- `scope=all: 403 for non-admin; admin gets past events and ticketsSold`
- `/events/search is the same handler as /events` · `route order: "search" and "facets" are not parsed as ids`
- `facets: distinct cities (case-folded), category counts, price range over upcoming events only`
- `public: list/search/facets/get need no authentication` (D1)

### S7 · Web foundation and auth screens (~14 cycles)
- `api client: adds X-Requested-With, sends same-origin cookies, maps error envelope to ApiError`
- `auth: bootstrap calls /auth/me; anonymous → null user`
- `RequireAuth redirects to /login?next=<original url>`; `RequireAdmin shows 403 for users`
- Login states: idle, submitting disables button, invalid credentials message, field errors, already-signed-in redirect, `next` honoured.
- Register states: invalid email, short password, mismatch, email taken, success → signed in.
- `AppShell: shows Sign in vs avatar menu; My Bookings link; ThemeToggle; admin link only for admins`

### S8 · Discovery UI (~16 cycles)
- `EventImage: renders imageUrl; falls back to category image on error; falls back when null; reserves aspect ratio; lazy`
- `AvailabilityBadge: renders each availability state, including coming_soon`
- `EventCard: shows date/venue/city/price from props; disabled CTA when not bookable; CTA label "Book" / "Coming soon" / "Sold out" / "Closed"`
- `EventHero: renders the featured event; hidden when any filter or search is active`
- `FilterBar: typing updates ?q= after debounce; chips update ?category=; city, date, price controls; Clear resets the URL`
- `Discovery: loading skeleton; results; empty with Clear filters; error with retry; pagination`
- `city preference is remembered and applied on next visit; blocked storage does not crash`
- `focus refetch updates availability labels`

### S9 · Event detail + direct booking + confirmation (~16 cycles)
- `TicketStepper: min 1; max = seatsAvailable (R1); disabled when not bookable`
- Detail states: available, few_left, coming_soon, sold_out, started ("Booking closed"), logged-out (CTA → login with `next`), loading, 404.
- `Book dialog: shows event, tickets, total; submitting; success navigates to /bookings/:id`
- `Book errors: INSUFFICIENT_SEATS resets stepper to details.available with message; EVENT_STARTED shows closed state; 401 → login`
- `Confirmation page: reference, event, tickets, total; reload works (GET /bookings/:id); other user's booking → not found`
- `Invalidation: after booking, event detail and lists show reduced seats`

### S10 · My Bookings UI (~12 cycles)
- Tabs with counts; per-tab empty states; booking card shows reference, event, tickets, total, status badge.
- `Cancel button visible only when canCancel`; dialog summary; submitting; success toast and booking moves tab; failure toasts for `CANCEL_WINDOW_CLOSED` and `ALREADY_CANCELLED` (list refreshes).
- No refund wording anywhere (test greps rendered text for "refund").

### S11 · Admin UI (~22 cycles)
- `AdminShell` + guard; dashboard stats cards and upcoming table.
- Events table (`scope=all`): search, category, city, pagination, past events marked, row actions disabled for started events.
- `EventForm`: field errors for code taken, past date, price, capacity, https image; IST conversion of date+time inputs; rupees → paise; featured toggle; city input with `datalist` from facets; saved toast; edit loads existing values.
- `AddSeatsDialog`: shows current and resulting capacity; rejects invalid; success toast; failure toast.
- `Delete`: confirm dialog; success; rejection shows the exact reason (bookings / live reservations with retry time).
- Dark-mode and mobile smoke tests render without overflow (jsdom class checks only; visual check in S12).

### S12 · R1 hardening and release (~10 commits)
- Seed script + test (`seed is idempotent; includes started and sold-out events; refuses prod without admin env`).
- Playwright golden path: register → book 2 tickets → see booking → cancel → seats restored; admin creates, edits, adds seats, deletes. `axe` on discovery, detail, my bookings, admin events.
- README: overview, setup (backend and frontend), API reference, screenshots (light/dark, mobile), test report (`npm run test:report`), known limitations; complete "My AI Usage" for all work so far.
- Human: export every session to date into `prompts/` (redact only secrets, personal data, local paths).
- Bundle budget script (`BR-perf: initial JS ≤ 150 KB gzip`) wired into CI.
- Manual pass on a throttled mobile profile. Tag `v1.0.0`. **This is a valid submission point.**

---

## Release 2 — Reservation

### S13 · Reservation core (~20 cycles)
Migration: `reservations`; `bookings.reservation_id`.
- `BR-09: live holds reduce seatsAvailable; expired, released and consumed holds do not`
- `reserve: creates hold with expiresAt = now + TTL and price snapshot; response has serverNow`
- `reserve: expiresAt capped at event start (event starts in 3 min → expiresAt = startsAt)`
- `reserve: BR-04 validation, BR-05 started; seats unchanged on failure`
- `BR-04: reserve of more than 10 tickets → 409 TICKET_LIMIT_EXCEEDED; availability error wins`
- `reserve: replaces caller's live hold on the same event (old one released, availability recomputed)`
- `reserve: failed replacement leaves the old hold intact (rollback)`
- `concurrency: 30 parallel reserves of 1 for 10 seats → exactly 10 holds, seatsAvailable = 0`
- `concurrency: last ticket reserved by two users → one 201, one 409`
- `abandoned hold: after expiresAt the seats are available again with no job running (clock advance)`
- `get reservation: owner only; derived status active/expired/released/consumed; remaining via serverNow`
- `release: live → released; expired/released → 204 no-op; consumed → 409; other user → 404`
- `/book supersedes the caller's own live hold on that event`
- `admin stats include ticketsHeld; admin scope=all includes ticketsHeld`

### S14 · Confirm, expiry boundary, invariants (~16 cycles)
- `confirm: creates booking from the hold at the snapshot price; sets consumed_at; 201`
- `confirm: double confirm returns the same booking (200); only one booking row exists`
- `confirm: two parallel confirms → one booking`
- `confirm: expired → 409 RESERVATION_EXPIRED; boundary expiresAt === now is expired`
- `confirm: released → 409 RESERVATION_RELEASED; replaced hold → 409`
- `confirm: event started → 409 EVENT_STARTED`
- `confirm: other user → 404; deleted event → 404`
- `D5: admin price change during the hold does not change the booking total`
- `D4: confirm vs a competing reserve at the expiry boundary → exactly one wins` (injected clocks; the loser gets the specified error)
- `invariant: after 200 random concurrent reserve/confirm/release/cancel/add-seats operations, confirmed + live ≤ capacity and no negative availability`
- `BR-10: capacity cannot go below sold + live holds` (extends S5)
- `BR-11: delete with a live reservation → 409 EVENT_HAS_ACTIVE_RESERVATIONS with retryAfterSeconds` · `…after expiry, delete succeeds and removes stale reservations` · `…concurrent reserve vs delete never leaves an orphan`

### S15 · Quotas and rate limits (~10 cycles)
- `D11: 4th concurrent live hold across events → 429 with Retry-After = oldest hold expiry`
- `D11: 11th reservation creation within 10 minutes → 429, even if earlier ones were released or expired; window slides`
- `D11: replacing a hold counts as a creation but not as an extra live hold (works at 3 live holds)`
- `D11: with 2 live holds, parallel reserves on different events → exactly one succeeds`
- `D11: with 9 recent creations, parallel reserves on different events → exactly one succeeds`
- `concurrency: parallel book and reserve by one user do not deadlock`
- `D11: limits are per user (another user unaffected); admin exempt`
- `D11: limits survive an app restart (counted from the table)`
- `ip limiter: /api/auth/* 429 after 20 attempts; general limit; Retry-After header; disabled by config in tests`
- `trust proxy: client IP comes from X-Forwarded-For when TRUST_PROXY_HOPS=1; spoofed header ignored when 0`

### S16 · Checkout UI (~22 cycles)
- `Detail: "Proceed to checkout" creates a reservation and navigates to /checkout/:id` (replaces the R1 book dialog for the UI; `/book` remains in the API)
- `CountdownTimer: renders mm:ss from expiresAt − serverNow; ticks with fake timers; unaffected by device clock change; re-syncs on visibilitychange; warning style under 60 s; announces only at 1:00 and 0:00`
- Checkout states: active; warning; expired ("Reserve again" → new reservation, confirm disabled); retryable failure (network/5xx: "tickets still held, try again"); terminal `EVENT_STARTED`, event removed, replaced/released; already consumed → redirect to confirmation; refresh restores from `GET /reservations/:id`.
- `Cancel reservation dialog releases the hold and returns to the event`
- `Confirm success navigates to /bookings/:id; cancellation policy line shown above the confirm button`
- `Rate-limited: 429 shows the retry time`
- `Checkout stepper: max = min(seatsAvailable, 10); TICKET_LIMIT_EXCEEDED shows a message`
- Admin: delete-rejected state for live reservations shows retry time (extends S11).

### S17 · R2 hardening and release (~6 commits)
- Playwright R2 path: reserve → wait for expiry (TTL overridden to a few seconds) → expired state → reserve again → confirm; two-browser race for the last seat.
- Update README, screenshots (checkout active/expired), test report, "My AI Usage" and `prompts/`. Tag `v1.1.0`.

---

## Release 3 — Delivery (~8 commits)
- Dockerfile, release-step migrations, health check, deploy to the chosen host, `Secure` cookie and `TRUST_PROXY_HOPS` verified on the live URL; seed the demo data.
- Throttled-mobile Lighthouse run; record results in README (measured, not assumed). Verify budgets in CI.
- Update README **"My AI Usage"**: tools (Gemini for research, Google Stitch for UI, Claude for architecture review and this specification, Antigravity for implementation), how each was used, honest reflection (what the agent got wrong, what you overrode, what TDD caught).
- `prompts/`: add the remaining sessions so it holds verbatim exports of **every** session (Gemini research, Stitch prompts, this design conversation, Antigravity sessions). Never summarised or edited; redact only secrets, personal data and local paths.
- `git bundle create <full-name>.bundle --all` and `git bundle verify` if not submitting a public link. Tag `v1.2.0`.

---

## Cross-cutting checklists

**Every slice:** names start with the rule ID; red failure shown in commit body; full suite green before push; coverage ≥ targets; SPEC/PLAN updated if reality differed.
**Every API slice:** unauthenticated, wrong-role and not-found cases tested; no seat change on any rejected request.
**Every UI slice:** loading, error, empty and success states; both themes; keyboard operable; no hard-coded content.

## Risk register

| Risk | Mitigation |
|---|---|
| Agent writes code before tests | Hook cannot detect it; review each red commit's body and the diff order; stop the slice if violated. |
| Red commits break CI | Push only after green; CI runs on the pushed head. |
| Flaky concurrency tests | Barrier the start (`Promise.all` after pool warm-up); assert invariants, not ordering; injected clock for time. |
| Local DB unavailable (no Docker) | Decide before S0 (see open questions). The plan needs a real Postgres for S2 onward. |
| Scope growth | Anything not in SPEC §2 R1/R2 goes to a `docs/backlog.md`, not the code. |
| Unreproducible AI history for `prompts/` | Export each session as it ends; never reconstruct from memory. |
| Free-tier host sleeps or expires | Decide the host before R3; keep the Dockerfile provider-agnostic. |

## Open questions for the human (answer before S0)
1. Is Docker available on the machine Antigravity uses? If not, which hosted Postgres will tests use?
2. Which host for R3 (Render, Railway, Fly, other)? It only affects R3.
3. Where will the fallback images come from (own photos, generated, or a licence that allows reuse)?
4. Do you want your full name in the git bundle file name and README now, or at the end?

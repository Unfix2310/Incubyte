# AGENTS.md — rules for AI coding agents (Antigravity, Claude, etc.)

Read `docs/SPEC.md` and `docs/PLAN.md` first. If they conflict with anything else, they win. If they are ambiguous or wrong, **stop and ask the human**. Do not decide silently.

## 1. The cycle (non-negotiable)

For every behaviour, in this order:

1. **RED — one commit.**
   - Write the smallest failing test for one rule (`BR-xx: …` in the name). Closely related cases of the **same rule and behaviour** (e.g. invalid ticket values) may share one cycle as a parameterized test (`it.each`). Each case must fail in RED and assert the specific error or value. Different rules, check ordering and concurrency get their own cycles.
   - If the test needs a function or module that does not exist, add a **stub** that typechecks and throws `Error('not implemented')` or returns a wrong value. The test must fail on an **assertion or a not-implemented error, never on an import or compile error**.
   - Run it. Copy the real failure into the commit body: `Red: <test name> — <failure message>`.
   - Commit message: `test(<scope>): <behaviour>`.
2. **GREEN — one commit.**
   - Write the minimum code to pass. No extra features, no speculative parameters.
   - Run the **whole** suite for the package. Body: `Green: <n> tests passing`.
   - Commit message: `feat(<scope>): <behaviour>` or `fix(<scope>): …`.
3. **REFACTOR — optional commit.** Behaviour unchanged, tests untouched and green. `refactor(<scope>): …`.

Never write production code without a failing test that demands it. Never edit a test to make it pass; a test changes only when the rule in SPEC.md changes (say so in the commit body). Never delete or skip a failing test.

Non-TDD commits are allowed only for: scaffolding and tooling (`chore:`), docs (`docs:`), migrations (`chore(db):`, immediately followed by the test that uses them), and styling-only changes (`style:`). Label them honestly.

## 2. Commits and git
- Trunk-based by default: work on `main`. A short-lived branch is allowed only for a stated reason (a risky spike, or a change that would leave `main` broken for a while) and with human approval. Merge it with a merge commit (`chore: merge <branch>`), then delete it. No PRs unless the human asks. On any branch: never force-push, never rewrite pushed history, never squash.
- Conventional Commits: `type(scope): subject`, ≤72 chars, imperative. Allowed types: `test feat fix refactor chore docs style`.
- Target ≤ ~150 changed lines per commit (migrations, lockfiles and generated files excluded). Split otherwise.
- **Push only after a green commit** and after the pre-push hook (full suite) passes. A red commit may exist locally but must never be the pushed head. Push at least at the end of every slice.
- **AI trailer (mandatory on every commit you author)**, after one blank line at the end of the message:

```
Co-authored-by: <Tool name and model actually used> <AI@users.noreply.github.com>
```

Use the real tool and model for that commit. Never add a trailer to a commit you did not help author.

## 3. Checkpoints with the human
- **Before each slice:** post the list of test names you plan to write (from PLAN.md, adjusted) and wait for approval.
- **After each slice:** stop. Report commits made, tests passing, anything you deviated on, and any new risk. Wait for review.
- Ask before: adding a dependency, changing the schema outside the plan, changing a public API shape, or anything touching auth, money, time or concurrency, or creating a branch.

## 4. Dependencies (allow-list; anything else needs approval)
- **api:** `express@5`, `drizzle-orm`, `drizzle-kit`, `pg`, `zod`, `jose`, `cookie-parser`, `helmet`, `compression`, `express-rate-limit`, `pino`, `pino-http`. Dev: `typescript`, `tsx`, `vitest`, `@vitest/coverage-v8`, `supertest`, `eslint`, `prettier`.
- **web:** `react`, `react-dom`, `react-router`, `@tanstack/react-query`, `tailwindcss` (v4), `@tailwindcss/vite`, `@fontsource-variable/inter`, `@fontsource-variable/plus-jakarta-sans`, `lucide-react`. Dev: `vite`, `@vitejs/plugin-react`, `vitest`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `msw`, `jsdom`, `@playwright/test`, `@axe-core/playwright`.
- **root:** `simple-git-hooks`, `lint-staged`.
- Pin exact versions at install time and verify the versions exist (do not trust memory). Passwords use `node:crypto` scrypt, not a package.
- **Forbidden:** Redis, queues, ORMs other than Drizzle, Passport, Axios, moment/dayjs/date-fns, Redux/Zustand, component libraries (MUI, Chakra, shadcn, Radix), CSS-in-JS, icon fonts, CDN scripts or fonts.

## 4b. Hooks (set up in slice S0)
- `pre-commit`: prettier + eslint on staged files and `tsc --noEmit`. **No tests**, because red commits must be possible.
- `commit-msg`: Conventional Commits format; if a `Co-authored-by` trailer exists, it must be well-formed.
- `pre-push`: full test suite + typecheck + build.

## 5. Code rules
- TypeScript `strict`, no `any` without a comment explaining why. No default exports except route components.
- Layering as in SPEC §4. Routes never contain business logic; services never touch `req`/`res`; pure rules live in `packages/shared`.
- **Time:** never call `new Date()` or `Date.now()` in services or rules. Use the injected `clock`. SQL predicates take `$now`; never use `now()` to gate a decision.
- **Money:** integers in paise only. No floats anywhere except the rupee-input parser, which is tested.
- **Concurrency:** every operation that changes availability locks the event row (SPEC §10.2). Reserve locks the user row (`FOR NO KEY UPDATE`) before the event row. Never "check then write" outside that lock.
- **Security:** no string-built SQL; no secrets in logs; role is never read from client input or the token; `imageUrl` must be https; escape `LIKE` wildcards.
- **Errors:** throw typed `AppError(code, status, message, details?)`; the error middleware serializes the envelope. Never leak stack traces.
- **Comments:** explain *why* (rules, invariants, lock order), not *what*. Reference rule IDs (`// BR-09`).
- **Frontend:** use semantic tokens (`bg-surface`, `text-ink`) only. Never use `dark:` utilities or raw hex in components. No hard-coded event data. Every screen implements the states listed in SPEC §11.5. Accessible by default (labels, focus, `aria-live`).
- **Never** touch `prompts/`. It is verbatim chat history exported by the human.

## 6. Definition of done (per slice)
All planned tests pass; full suite and typecheck and lint green; coverage not below targets; no `console.log`; no TODO without an issue note in `docs/`; SPEC and PLAN updated if reality differed; pushed with CI green; report delivered to the human.

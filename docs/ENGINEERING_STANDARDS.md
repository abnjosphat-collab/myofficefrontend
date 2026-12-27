# Frontend engineering standards

**Scope:** this repository only. The backend counterpart is
`docs/ENGINEERING_STANDARDS.md` in the backend repo (`approve-backend`).

**See also:** [PRODUCT.md](./PRODUCT.md) and workspace `docs/PRODUCT.md` for the standing product/quality brief.

Short, on purpose. Four rules, each pointing at a real example already in this
codebase — this is the wiring standard, not a process. Not enforced by CI yet;
follow it because it's the pattern that's already proven out, not because
something will block your PR if you don't.

## 1. Page-local business logic gets its own file

If a page does a nontrivial calculation — not just fetching and rendering,
but computing something (totals, groupings, eligibility, matrix math) — pull
it into a sibling `calcX.ts`, not inline in `page.tsx`.

Model: `app/timesheets/calcTotals.ts`. Portable Tools uses the same split
(`app/tools/toolSelectors.ts`) for display status, filtering and
filter/envelope guards. Timesheets remains the payroll example — every real
payroll bug found this session
(overtime hours double-counted into Actual, night allowance paying a flat 8h
instead of real hours, holiday hours miscounted) lived in logic that had no
test touching it, because it had nowhere to *put* a test — it was buried
inside a 1000+ line `page.tsx`. A `calcX.ts` file is directly importable and
directly testable with plain `describe`/`it` (see `lib/dates.test.ts` for the
house style: one `describe` per function, a comment on each test tying it
back to the specific bug it guards against, plain `expect(x).toBe(y)`, no
snapshot testing).

This is a `vitest.config.ts` note too: the `include` glob is scoped to
`lib/**/*.test.ts(x)` today. A `calcX.test.ts` under `app/*/` needs that glob
widened to pick it up — do that as part of adding the first one, not as a
silent gap.

## 2. Every `useXData.ts` follows the pattern that's already everywhere

38 of the app's modules already split data-fetching into a sibling
`useXData.ts` hook (e.g. `app/ppe/usePPEData.ts`, `app/overtime/useOvertimeData.ts`) —
that's the dominant, working pattern; keep using it for new modules rather
than growing `page.tsx` into its own data layer.

For actually-shared lookups (employees, equipment, spares, a growing
pick-list), reach for `hooks/useLookups.ts` (`useEmployees`, `useEquipment`,
`useSpares`, `useLookupList`) or the `Autocomplete`/`MultiPicker` components
built on them (`components/shared/EmployeeAutocomplete.tsx` etc.) before
writing a new fetch-and-cache — that hook's own header comment records that
`useEmployees`/`useEquipment`/`useSpares` were each copy-pasted into 6+ pages
before being pulled out once.

## 3. Never let a failure look like an empty state

A failed load, save, or delete must be visible — `toast.error(...)` (the
house pattern, see `sonner` usage across the app) or an explicit rendered
error state. Never a bare `catch {}`, `catch (e) { console.error(e); }`, or
`.catch(() => [])`/`.catch(() => null)` with nothing surfaced. A user (or an
on-call operator) has to be able to tell "there's genuinely nothing here"
apart from "the request failed and nobody knows."

Concrete shapes to avoid, both found live this session:
- An approve/reject/delete action whose `catch` only logs to the console —
  the spinner just stops, nothing explains why.
- A combo box / autocomplete whose failed initial load marks itself
  "fetched" anyway, so it never retries and just sits empty forever.

Route new API calls through `lib/apiClient.ts`'s `api.get/post/put/patch/delete`
— it already throws a typed `ApiError` with the backend's real message
extracted (including FastAPI's validation-array shape) and offers a sign-in
toast on 401, so there's something meaningful to put in the toast. Prefer it
over raw `authFetch` (`lib/api.ts`) or the older generic hook
`lib/useModuleData.ts` for new code — neither of those enforces surfacing
what they catch.

## 4. Coverage has a regression floor — improve it deliberately

`npm run test:coverage` (also what CI runs) measures `lib/**`, `app/**`,
`components/**`, and `hooks/**`. CI enforces the established global baseline
(18 Oct 2026: measured 35.71 / 34.82 / 28.12 / 38.97 %):
35% statements, 34% branches, 28% functions, and 38% lines. These are
regression floors, not target quality levels; lower coverage must fail, while
new work should raise the floor when it adds meaningful tests. Extracting logic
into a `calcX.ts` (rule 1) is still the first move for anything computational —
a render test is for behavior that
only exists once JSX is actually mounted (focus management, what a click or
keypress does, what ends up in the accessible tree), not a substitute for
pulling out logic that doesn't need a DOM at all.

`@testing-library/react` + `@testing-library/jest-dom` +
`@testing-library/user-event` are installed and wired into
`vitest.config.ts` (`setupFiles: ['./vitest.setup.ts']`, which also runs
`cleanup()` after every test — `vitest.config.ts` doesn't set `test.globals`,
so RTL's own auto-cleanup never registers without it). Two components have
render tests today, both picked because they carry real interactive
behavior that a `calcX.ts`-style unit test can't reach:
`components/ui-system/overlays/Confirm` (focus-management,
Escape/backdrop/button dismissal, the default-to-Cancel-not-Delete
behavior; its own render test was lost with the legacy confirm and is worth rewriting) and `components/shared/PredictiveInput.test.tsx` (label
association, ghost-text Tab-to-accept, localStorage history persistence and
its frequency-then-recency ranking). Follow the same house style as
`lib/dates.test.ts`: one `describe` per component, `render`/`screen` from
`@testing-library/react`, query by role/accessible name (not test-ids,
not snapshots) so a test also proves the a11y wiring is real. This is not a
mandate to backfill render tests for all 68 routes at once — add one the
same way `calcX.ts` gets adopted: opportunistically, for a component with
real behavior worth pinning down, when it's already being touched or when a
bug in that behavior is being fixed.

## 5. Auth state comes from `useAuth()`, never a raw Supabase call

`supabase.auth.getSession()` and `supabase.auth.onAuthStateChange()` are only
ever called in two places: `lib/auth-context.tsx` (the single
`onAuthStateChange` subscriber, gating `user`/`session` behind the MFA
challenge check) and `lib/supabase.ts`/`app/auth/callback/page.tsx` (manual
invite/recovery-hash handling, with `detectSessionInUrl: false` so the SDK
can't process it in the background first). Both exist because of the same
bug class, found twice independently: a background process resolving auth
state *before* app-specific logic got to run first — an MFA gate that lost
the race to `onAuthStateChange`, then the same shape again in the admin
invite/reset flow. Read auth state through `useAuth()` (`lib/auth-context.tsx`)
everywhere else — this is now lint-enforced (`eslint.config.mjs`'s
`no-restricted-syntax`, `warn`) rather than tribal knowledge in two files'
comments, unlike rules 1-4 above.

## 6. Capped list routes are paged, and mocks mirror the real response

Several backend list routes return only a fixed number of rows unless `limit` and `offset` are passed: near miss,
VFL, PTO, work stoppage and Pachedu (100), safety complaints (200), breakdowns at `/get-breakdowns` (100) and
production (30). A page that calls them plainly shows the newest rows as if they were the whole register, with no
sign that anything is missing. This is the same silent-failure family as showing a failed load as an empty list.

- Load such routes with `getAllPages` (`lib/paged.ts`) or `useApiList(path, map, { paged: true })`. It keeps asking
  until a short page arrives and throws, instead of returning a partial list, if a page fails or the safety cap
  (50,000 rows) is hit. Routes that wrap rows in `{ data: [...] }` pass `pick: unwrapRows`.
- Check the router before assuming a path returns rows. `GET /api/breakdowns` returns an info object; the list is
  `GET /api/breakdowns/get-breakdowns`. Three migrated pages called the wrong path and their route specs mocked the
  same wrong path, so a green spec hid it. Mock the response shape the backend really returns, and where a similar
  path returns something different, add that as a trap entry (see `scripts/route-specs/reliability.mjs`).
- A passing route spec proves the page against its mock only. It says nothing about whether the endpoint exists or
  what it returns. That needs a read of the router or a run against real data.

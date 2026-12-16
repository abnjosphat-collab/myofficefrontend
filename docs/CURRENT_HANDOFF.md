# Current handoff: MyOffice redesign

16 December 2026 NEC timesheets workflow redesign (released): frontend [myofficefrontend#42](https://github.com/abnjosphat-collab/myofficefrontend/pull/42) merged `10fd03f` (both Vercel production deployments success), after owner review of the local implementation. Full design record, task counts, wireframes and fixture-preview iterations live in the workspace handoff folder `docs/handoffs/nec-timesheets-workflow-2026-12-16/DESIGN.md` with preview screenshots in its `preview/shots/`. What changed: the bulk dialog is now two columns on desktop (people as selected chips with add-by-search, what-to-enter with slim Standard-by-role/Same-times toggles, compact calendar with skip-weekends in the quick picks) fitting the viewport without nested scroll regions; a live scope summary names entries by kind before committing (already entered / from Leave-Overtime / empty, from the new pure `bulkScopeSummary`); Clear is a separate quiet danger action behind a confirmation naming the deletable entered days (derived days are kept). The single-day editor gained Standard shift and Off quick actions at the top and lost its duplicated hours boxes. Grid-first stays the model (person-first loses on click counts for every frequent task; see DESIGN.md §3); payroll, save/clear/fill semantics, optimistic concurrency and exports are unchanged. Verified locally: typecheck, lint, targeted unit tests (24, incl. scope counts), build, docs checks, and the updated `/timesheets` route spec (ALL CHECKS PASSED); CI `check` passed on the PR.

15 December 2026 NEC timesheets simplification (released): frontend [myofficefrontend#41](https://github.com/abnjosphat-collab/myofficefrontend/pull/41) merged `2cb3ca3` (both Vercel production deployments success). The page now follows the planning-grid pattern with one slim control row (period arrows and label, search, sort select, payable/filled caption, Period notes and Download) under a header carrying the single Bulk assign shifts action; the period card, collapsible totals strip (figures remain in the grid footer and person dialog), duplicate toolbar button and bulk hint notice are gone. The Roster/Person tabs are replaced by the roster itself: opening a person's name opens their period in a dialog (day cards or quick-view table, unchanged shells and payroll rules). Period notes moved into their own dialog (same browser-only, per-period storage). `NecQuickView` and the bulk-hint helper were deleted; the docs ledger was regenerated. Verified: typecheck, lint, build, docs checks, targeted unit tests and the updated `/timesheets` route spec all pass; CI `check` green.

15 December 2026 PPE workflow redesign, continuing records, bell read state and overtime dating relaxation (released): frontend [myofficefrontend#40](https://github.com/abnjosphat-collab/myofficefrontend/pull/40) merged `405f2c7` (both Vercel production deployments success); backend [myofficebackend#24](https://github.com/abnjosphat-collab/myofficebackend/pull/24) `655ec42`, [myofficebackend#25](https://github.com/abnjosphat-collab/myofficebackend/pull/25) `951426e` and [myofficebackend#26](https://github.com/abnjosphat-collab/myofficebackend/pull/26) `acf8c70` merged, `/api/version` reports `acf8c70`. PPE register: cards/table toggle sharing one filter state (tiles own all/active/soon/overdue; the Show select keeps Everyone/No PPE yet/Premature failures and reads "status above" while a tile drives the list); the table answers next-due per person. Replacement matrix: even action column, one context action per row (Save interval when changed, Recalculate when not), zero months labelled "no expiry: items never go overdue", one write at a time. One continuing record per item per person (backend + `supabase_migration_ppe_continuing_records.sql`, applied live): a re-issue by plain create, Mining event or renewal edit folds into the existing record and the replaced issue moves into its `issue_history`; the 4 live duplicate groups were folded into history (0 remain). Holder and item detail views show Notes and expandable earlier issues with dates/details; register cards show Last issued. Bell: the panel is an unread-only inbox (a read row leaves; group headers count unread shown; history stays behind View-all) and read state is durable per account on the server (`notification_reads`, idempotent posts, offline pending queue retried on focus; localStorage is the cache). Overtime: the future-time refusal now accepts either dating (calendar date or 07:00 shift date) once the time is reached, pending management's decision on one convention; the same-time overlap check still uses the 07:00 shift-date reading. Local full-suite run flaked only on EmployeeForm's 3 save tests under load (pass isolated); CI `check` passed in full.

13 December 2026 Personnel individual phone links (**PR #32**, stacked on PR #31): each Personnel number is now its own `tel:` link dialed from that number alone, with a plain slash between links and PR #31's legacy-separator splitting retained unchanged. Local verification: 77 targeted phone/Personnel tests, typecheck, lint, documentation checks and the rendered `/employees` spec (two independent links past a broken stored separator, card link, narrow widths) all pass; screenshot inspected. **Release blocked, in order:** PR #31 is still open under Codex's release, and its `check` job fails only at *Audit dependencies* (7 exceljs-transitive vulnerabilities, 2 high); main's own CI has failed at the same audit step since 10 December while type-check, lint, docs and unit tests pass. Both Vercel previews for PR #32 pass, and the PR is mergeable onto PR #31's branch. Merge PR #32 only after PR #31 lands and the audit gate is resolved or explicitly waived. Serving commit remains `9a0f360` until then.

13 December 2026 Personnel phone separator: show multiple numbers with a plain slash and recognize legacy broken separators between numbers. Both numbers stay separate and the call link uses the first. The 100 focused tests passed locally. The local browser check ran out of disk space before reaching Personnel details. Release through the frontend GitHub and Vercel pipeline.

## 5 December 2026 browser read reuse (local branch)

The authenticated in-memory cache now covers the shared list, summary and CRUD hooks, shell dashboard and alerts, department-specific Personnel and PPE reads, NEC Timesheets periods, and selected Tools workspace registers. Main-app scope includes account and access rules. Tools uses a separate scope and verifies its session before opening the workspace. Large snapshots are bypassed by the memory caps. Register and summary reads normally remain reusable for 60 seconds. The shell preserves its alert cadences. Confirmed writes reset shared snapshots and broadcast a change signal to other tabs in the same browser. Manual refresh requests fresh data. Critical Tool actions and time-sensitive workspace data still go through the server. The browser cache is lost on a full reload. Other devices detect changes through regular revalidation rather than a cross-device change feed.

The local fixture browser verified zero repeat GETs to Personnel, Stock Issues summary and dashboard endpoints during normal revisits, then a fresh Personnel read following a browser-tab change signal. No hosted database reads, schema changes or deployments are part of this branch.

The 158 focused tests pass. Stock Issues and Job Cards pass their browser route checks. The broader Personnel browser spec still flags the existing phone grouping assertion and the local Webpack Excel download throws `saveAs is not a function`. Those routines are outside the cache change.

## 5 December 2026 egress release

The authenticated list cache reuses fresh data and combines concurrent requests. Ordinary lists and several dashboard views refresh on return and reconnect. Operation and dashboard notifications poll every two minutes, and the active-notices popup no longer starts another notification feed. The employee directory uses a narrow projection. NEC Timesheets requests overlapping leaves and overtime dated within the selected period. Overtime Records initially requests the current Harare calendar month and supports date filters and explicit All months. Reports retain their history. The backend exposes optional Overtime pagination and logs aggregate PostgREST response headers for byte attribution. There is no schema migration. Where a response has no size header, telemetry counts it separately.

Production rollout is gated by the backend and frontend pull-request checks. Further tuning should start with observed usage by PostgREST resource. All-month Overtime needs server-side search, totals and selection semantics before the Records view can consume individual pages without changing reports or bulk actions.


3 December 2026 overtime shift dates: an Overtime date identifies the shift that begins at 07:00. The form and backend compare starts before 07:00 on the following morning and preserve the entered date. The coordinated release requires no migration. Artisan Timesheets still uses a separate legacy calendar-date conversion.

2 December 2026 Employees form update: recognised national IDs display as `00 - 2021771 A00` while the saved value stays dash-separated. The phone field preserves separators during typing so users can enter more than one number. New Engineering Boilermaker Class 2 records suggest NEC, Contract and Morgen Chibvongodze in editable fields. Focused Employees, ID and phone tests pass (46 tests). Chromium verified the new form at desktop and phone widths with fixtures. The route spec now checks the required first name at registration, where the mine number is optional.

26 November 2026 input-validation release (merged, live): the Dallaglio-style validation/autofix port — live phone formatting with digit caps, case-normalised names, normalise-only national IDs, optional mine number + national ID at registration, and the Mining register hidden for the abcjosphat account, now also enforced server-side (Mining slice + import preview/commit refuse that account) with the same normalisation reused by bulk import (malformed phones refused per-row as a value). PRs: frontend [myofficefrontend#21](https://github.com/abnjosphat-collab/myofficefrontend/pull/21) merged `ef57ed4` (head `e5f27ab`), backend [myofficebackend#10](https://github.com/abnjosphat-collab/myofficebackend/pull/10) merged `4bd4ced` (head `483a4a9`); backend `/api/version` reports `4bd4ced`, Vercel deploy job green. Also in the release: `next ^16.4.6` + `dompurify ^3.5.0` audit fix; stale Tools e2e selector (Equipment→Tools rename, 37db13e) fixed; visual baselines refreshed from ubuntu-latest (run 45813532754). Known follow-ups: 15 remaining dev-tree audit vulnerabilities (production tree clean), employees baseline had been stale since before this release.

17 November 2026 overtime reliability release: [scope, evidence and release limits](./OVERTIME_RELIABILITY_2026-11-17.md). Owner authorized release; publishing underway on `fix/overtime-reliability-20261117`, live verification pending. Backend `38d23de` + dependency audit fix `883fb6b` pushed. Original checkout's unrelated Training work is untouched.

**Status as of 10 Oct 2026** (sections 2, 4, 5 and 9 re-checked against git, the generated ledger and the live database that day). This is the one current handoff; any agent or developer, in any tool, should start here.
It supersedes [`CLAUDE_HANDOFF_2026-09-30.md`](./CLAUDE_HANDOFF_2026-09-30.md), [`MUSE_HANDOFF_2026-10-01.md`](./MUSE_HANDOFF_2026-10-01.md),
their prompt files, and is the summary of [`CLAUDE_REDESIGN_CHECKPOINT_2026-10-03.md`](./CLAUDE_REDESIGN_CHECKPOINT_2026-10-03.md)
(the checkpoint keeps the long per-route narrative and defects found).
Update this file at every milestone and before stopping for any reason.

## 30 Nov 2026 — Bulk overtime for employees without mine numbers

The initial picker fix listed numberless employees, but sending their Personnel row ID as a mine number caused the database to refuse the save.
The owner approved the follow-up schema migration, applied 30 November, with the existing overtime and Personnel counts unchanged.
Single and bulk entries now send a separate Personnel link for an active employee without a mine number. Existing mine numbers continue through
the same foreign key. Lists, scope, overlapping time checks, weekly summaries and NEC attribution recognize the new link. Converting an approved
request to leave in lieu still requires a mine number because the Leaves module uses that identity. No payroll formula or approval rule changed.
Rollback by reverting application changes if necessary, with the additive migration and any linked records retained.


## 1. Goal and decisions

Rebuild MyOffice around the real Tools & Equipment (`/tools`) interface as one shared design system.

- One appearance. There is no light/dark switch and no old theme. Text size (85–130%) is the only appearance preference.
- Preserve business behaviour. Keep Feedback visible in the top bar. The old bottom bar and its hard-coded status are gone.
- Never fake data and never show a failed load as an empty list (`DataRegion` / `deriveDataStatus`).
- A passing build or spec is not visual verification. Rendering is inspected and recorded by hand
  in [`migration-verification.json`](./migration-verification.json).
- Confirmed with the owner: the new sidebar drops "Recent activity", "Operations snapshot" and "Tips"; the first-run
  preferences popup is not carried over.
- Settings uses the spanner (Wrench), same as Tools. Icon meaning lives in `components/ui-system/icon-meanings.ts`.
- Website and installed apps are one codebase and one deployment ([`PWA_UPDATES.md`](./PWA_UPDATES.md)).

**Standing constraints from the owner:** do not commit, push, deploy, run database migrations or alter live records
without explicit authorisation. Preserve pre-existing uncommitted edits. Work inline; keep chat concise; never put
credentials or private business records in docs.

### 27 Nov 2026 weekly overtime report correction

The Weekly summary and its Excel download apply the same four owner-approved personnel exclusions before building the roster, totals and detail. The employee register and overtime request history are unaffected. This is a frontend-only change. Production release is pending owner approval.
## 2. Git state (two separate repositories)

| Repo | Branch | Commits | State |
|---|---|---|---|
| `frontend/` | `main` (trunk; CI gates the Vercel deploy) | the redesign and every later batch are merged | a parallel session may hold uncommitted Timesheets work; stage explicit paths |
| `backend/` | `main` (trunk; Render deploys after CI passes) | the same | live commit: `GET https://myofficebackend.onrender.com/api/version` |

The redesign was first pushed to the `redesign/ui-system` branches (4 Oct 2026); it, `fix/availability-no-data-defaults` and `feature/shared-lists-and-stock` are all merged into `main` and live (checked 10 Oct). The only unmerged remote branches are old maintenance experiments (`claude/maintenance-slice*`, `plan/maintenance-*`, `prototype/maintenance-*`, `claude/festive-noether-*`, `claude/deps-audit-fix`). Earlier note about who owned what, kept for reference:

- **Redesign (this effort):** `components/ui-system/**`, `components/app-shell/**` (new shell files; old TopNavigation,
  SidebarNavigation, BottomBar, PreferencesPanel deleted), migrated route folders (section 5), `lib/useApiList.ts`,
  `lib/serviceWorkerSource.ts`, `lib/registerServiceWorker*`, `app/sw.js/`, `app/globals.css`, `app/layout.tsx`,
  `components/Providers.tsx`, `components/shared/SuggestField.tsx`, `scripts/**`, `docs/**` listed here, `.github/workflows/ci.yml`,
  `eslint.config.mjs`, `package.json`, manifests, `public/sw.js` deleted.
- **Pre-existing, not part of the redesign, preserve:** the `app/tools/**` edits (Tools polish, 2 Oct), `app/timesheets/**`,
  `app/ppe/**`, `app/breakdowns/**`, `app/spares/**` changes, `e2e/smoke.mjs`, `docs/tools-polish-2026-10-02/`,
  `docs/NEC_TIMESHEET_RULES.md`, and similar. If unsure whether a file is yours, `git diff` it before touching; never
  blanket-commit the working tree.

## 3. Architecture entry points

| Topic | Read |
|---|---|
| Design system contract (tokens, roles, primitives, patterns, shell) | [`../components/ui-system/README.md`](../components/ui-system/README.md) |
| UI stack, theme, shell structure | [`UI_ARCHITECTURE.md`](./UI_ARCHITECTURE.md) |
| Failure handling, wiring rules | [`ENGINEERING_STANDARDS.md`](./ENGINEERING_STANDARDS.md) |
| Tests, verification scripts | [`TESTING.md`](./TESTING.md) |
| PWA, service worker, update path | [`PWA_UPDATES.md`](./PWA_UPDATES.md) |
| Route status | [`MIGRATION_LEDGER.md`](./MIGRATION_LEDGER.md) (generated) |
| Long narrative, defects found per route | [`CLAUDE_REDESIGN_CHECKPOINT_2026-10-03.md`](./CLAUDE_REDESIGN_CHECKPOINT_2026-10-03.md) |
| Doc conventions | [`DOCUMENTATION_STANDARD.md`](./DOCUMENTATION_STANDARD.md) |

Key facts: `<AppShell migrated>` selects the new frame; tokens are `--mo-*` on `:root`; breakpoint is 821 px (Tailwind 4
`max-*` is exclusive, so write mobile-first `min-[821px]`); coarse pointers get 44 px targets (`pointer-coarse:`); safe areas via
`--mo-safe-*`; server components must not import the ui-system barrel (import `appearance` by path).

## 4. Implemented vs not yet wired

Implemented: foundation, primitives, patterns, new shell (sidebar with spotlight, top bar, mobile strip and drawer, notifications,
feedback, settings, account menu), appearance record and pre-paint script, PWA update path, ledger and link checks.
Not wired: nothing. No route renders a legacy body any more, and `/inventory` reads and writes the `inventory_items` table (9 Oct 2026).

## 5. Route ledger summary

57 routes (generated ledger, 10 Oct 2026): **49 migrated**, 0 legacy body, 4 redirects, 4 own chrome; 50 browser-verified. Not marked verified: `/login`, `/auth/set-password`, `/auth/callback` and `/tools` (covered by screenshots and `scripts/verify-tools.mjs` instead), and `/timesheets`, `/standby`, `/test-homepage` (the parallel session's). Still open in the layout pass: a real-device check (below).
(22 Oct 2026, Muse ppe-timesheets run: ledger regen'd — 59 routes, 49 migrated, 51 browser-verified. `/timesheets` verified; `/leaves`, `/overtime`, `/noticeboard`, `/breakdowns`, `/sheq`, `/tasks-events`, `/ppe`, `/issues`, `/employees`, `/inventory`, `/maintenance` re-verified with appended scopes. Per-route table stays authoritative.)
(28 Oct 2026, Muse B3 run: ledger regen'd — 64 routes, 53 migrated, 55 browser-verified. `/dev/motion` gallery added and verified (admin-only, not in nav). Per-route table stays authoritative.)
Migrated and verified at 1440/820/390/320 (`/near_miss`, `/safety_complaints`, `/work_stoppage`, `/vfl`, `/sheq_inspection`, `/sheq`, `/pto`, `/pachedu`, `/requisitions`, `/admin`, `/noticeboard` added 3 Oct): `/`, `/contractors`, `/competency`, `/compliance-register`, `/reliability`,
`/condition-monitoring`, `/engineering-dashboard`, `/job-cards`, `/inventory`, `/training`, `/sop-library`, `/drivers`,
`/admin/lists`, `/engineering_report`, `/usage-analyzer`, `/near_miss`, `/safety_complaints`, `/work_stoppage`, `/vfl`, `/sheq_inspection`, `/sheq`, `/pto`, `/pachedu`, `/requisitions`, `/admin`, `/noticeboard`. Everything else: not checked. The authoritative per-route table is
the generated ledger; do not trust this paragraph over it.

Shell parity with Tools (gate passed 3 Oct): `scripts/verify-shell-parity.mjs` compares computed styles against live `/tools`
(layout, typography, icon family/weight with SVG path equality, spacing, hover/selected, tooltips, collapse, motion, mobile drawer,
safe areas, portrait/landscape, emulated touch with 44 px targets). Remaining known differences: MyOffice has more modules and
labels by design; the notification and feedback popovers are MyOffice-only. Not covered: real iOS/Android devices.

## 6. Commands (run from `frontend/`; dev server http://localhost:3000)

```
npx tsc --noEmit                     # typecheck
npx eslint .                         # lint
npx vitest run                       # unit tests (254 files / 1927 tests on main, 23 Oct 2026)
npm run build                        # production build
npm run docs:check                   # typedoc + ledger current + link check + css-consistency ratchet
npm run docs:ledger                  # regenerate the ledger
node scripts/verify-routes.mjs       # route specs (browser, fixture session, mocked API)
node scripts/verify-shell-parity.mjs # shell vs /tools, incl. touch
node scripts/verify-pwa-update.mjs   # needs a build; serves two stamps on 3201
```

## 7. Known failures and unverified claims

- No real-device or installed-PWA test has been done (Playwright cannot install a PWA).
- 34 legacy routes have not been rendered with fixtures; some have the known antipatterns (fail-as-empty, auth-gate spinner).
- PDF snapshot: [`snapshots/MYOFFICE_REDESIGN_SNAPSHOT.pdf`](./snapshots/MYOFFICE_REDESIGN_SNAPSHOT.pdf), generated 3 Oct 2026 by `node scripts/docs-pdf.mjs` (8 pages). Verified by extracting text from the first and last pages with pdf.js; **page layout was not inspected visually** (no rasteriser installed), so open it once by eye. Regenerate at the next stable milestone.
- Production build and `verify-pwa-update.mjs` were rerun on the final shell code on 3 Oct 2026 and passed.
- Capped list routes: pages were showing only the newest 100/200/30 rows. Fixed for `/near_miss`, `/safety_complaints`, `/work_stoppage`, `/vfl`, `/pto`, `/reliability`, `/engineering-dashboard`, `/engineering_report` and the `/sheq` dashboard (see `ENGINEERING_STANDARDS.md` section 6). Legacy pages not yet migrated, and any other page that calls a `limit` route plainly, may still be cut off. `/pachedu` is now on the shared paged hook. `/api/compliance` and `/api/lubrication` rely on the database's own row cap.
- Those three engineering pages called `/api/breakdowns` (an info object, not records), so live they could never have shown breakdowns. Corrected, but not yet run against real data.
- The MyOffice `REPORT_TARGETS` values are placeholders awaiting the owner.
- `npm run docs:check` fails its ledger step while the parallel session's untracked `app/timesheets - Copy/` folder exists (migrated route, no verification entry, no route spec). Pre-existing, 17 Oct 2026; the folder is preserved by the owner's instruction, so the failure stays until that session lands or removes it. Resolved 22 Oct 2026: the folder is gone, and `docs:check` (typedoc 0 errors, ledger, links, css) is green on the ppe-timesheets branch. typedoc (0 errors) and the link check pass.

Finish ("fine linen") pass: audited nine pages at desktop, tablet and phone (`docs/linen/`), refined shared wrapping, numerals, caption tracking and legacy heading weight; decisions in `components/ui-system/README.md`. Remaining: installed-PWA and touch-device check, and the same audit on each route as it migrates (run `node scripts/linen-audit.mjs --label <name>`).

## 8a. Wireframe and typography review (owner instruction, 3 Oct 2026)

Page-body migration is paused at a milestone boundary (last route: `/tasks-events`) while the layout architecture is reviewed. Done: every route rendered at 1440 and 390 px and its structure measured (`docs/wireframes/before/`), eight page patterns and six overlay patterns defined in [PAGE_PATTERNS.md](./PAGE_PATTERNS.md), each route assigned a pattern in [WIREFRAME_LEDGER.md](./WIREFRAME_LEDGER.md), the typography pairing reviewed on the rendered patterns (kept), and two shared changes made: `Toolbar` collapses its filters behind a Filters button on phones, and `PageHeader` carries a hairline rule. Shared changes made and verified on all 30 migrated routes (after-captures in `docs/wireframes/after/`; route specs pass): `Toolbar` collapses filters behind a Filters button on phones (looks through fragments), `PageHeader` has a hairline rule, `MetricGrid` is one swipeable row on phones and columns from 768 px, and `RecordCard` lets its status badges wrap below a crowded title. Overlays reviewed 4 Oct 2026 on every migrated route (`scripts/overlay-audit.mjs`, results in `docs/overlays/before/`): create, detail, manage and confirm dialogs and the Download menu open at desktop and phone, all fit the screen, take focus, close on Escape and keep their action reachable (the compressor reading dialog scrolls its own Save on a phone). Fixed from that review: the compressor status dialog is a 2x2 option grid, requisition numbers no longer wrap. Not yet done: the 18 legacy routes have not been rebuilt to their pattern, and tablet was only spot-checked. Next: resume migration in pattern order using the ledger (planning grids and workflow pages next, since they are the least covered patterns). The system-wide layout pass is not complete until every route and significant overlay has been reviewed in the rendered app.

## 8b. Reuse, database and clean-UI audit (owner instruction, 9 Oct 2026)

The owner asked whether the app defines things once and reuses them, whether it really organises information in a database, and whether the UI is as clean as the Tools top bar (icon-only controls with hints, nothing extra). Three measured audits answered it. The full plan is in the owner's plan file, `mellow-bouncing-eclipse.md`, in five phases.

**Findings, in short:**
- Reuse is mostly good: 214 files import `ui-system`, no raw palette colours or raw text sizes.
- The real departures are three:
  - The Tools workspace is a second UI system, with 78% of the app's raw `<button>`/`<input>` elements and its own dialog, select, tooltip and CSS module.
  - The SHEQ report pages are near-copies of each other.
  - Status colours, dates and chips were each defined many times.
- About 45 of 51 live routes use the database. Six gaps:
  - Training is held in backend memory, seeded with mock records.
  - Inventory lives only in the browser.
  - The Tools workspace keeps its own people, equipment and login.
  - People and machines are linked by typed names, and some links already point at no record.
  - Timesheet roster exceptions are kept in the browser.
  - `reports.py` serves mock figures.
- Every page header stacks a breadcrumb, a description, 3–4 buttons and a tile row. The Tools topline is the target.

**Phase 1 done 9 Oct 2026 (uncommitted at the time of writing):**
- One status vocabulary in `lib/status.ts` (a new file; the unused one of the same name was deleted on 4 Oct). It holds `statusTone`, `priorityTone`, `conditionTone` and `EXPORT_TONE_HEX`. 20 modules' maps read from it, and `lib/status.test.ts` asserts that the same word looks the same across modules.
- Visible effects:
  - "In progress" is blue everywhere.
  - "Open" is amber everywhere.
  - Cancelled is grey everywhere.
  - Priority is low grey → medium blue → high amber → critical red everywhere.
  - Damaged and poor items are red.
  - Excel/PDF status cells use darker, print-legible shades of the same tones.
- Dates: `components/shared/utils.ts` `fmtDate`/`fmtDateTime` now delegate to `lib/format.ts`, so the day is no longer zero-padded. Named label formats were added: `formatLongDate`, `formatDayMonth`, `formatFullDate`, `formatWeekday`, `formatMonth`. 31 hand-written calls were converted. There is one `formatCurrency`.
- `Tag` has `onRemove`, which replaced 5 hand-built chips. `IconButton` shows its label as a real tooltip (Tools hint behaviour, 350 ms) instead of the native `title`. `Tooltip` supplies its own provider outside the root.
- The typography roles in `foundations/typography.ts` are wired into `PageHeader`, `Panel`, `ChartPanel`, `Dialog`, `DataRegion` and `RecordCard`. `ChartPanel` headings now match `Panel` (`text-section`).
- Lint:
  - The text-size guard had been silently disabled. The auth block's `no-restricted-syntax` replaced its list, because flat config replaces a rule's options rather than merging them.
  - It is now the local rule `local/no-raw-text-size`, beside the new `local/no-hex-colour` and `local/no-locale-date` (app code, Tools exempt).

**Phases 2–5 done 9 Oct 2026, after Phase 1 was pushed as `58d37b5` (uncommitted at the time of writing; the owner is asked before any commit, push or migration):**
- **Shared controls.**
  - `MoreMenu`, `DownloadButton` and the Toolbar Filters button are icon-only by default, using the Tools `shell` square with a tooltip. `IconButton` gained `badge`, and `SearchField` gained `collapsible`.
  - `DataTable` gained expandable rows (`renderExpanded`), which replaced the hand-built Overtime "Recurring reasons" table.
  - Tooltips open on keyboard focus only, so a tooltip no longer pops up when a menu closes.
  - Toasts moved to bottom centre, because at the top right they covered every header's primary button.
- **Define once.**
  - `lib/useConfirmDelete.ts` runs the delete flow for 25 pages. A failure now always names what was not deleted.
  - `Fact`/`FactList` replace 22 hand-made detail lists in two looks with one plain look.
  - `components/shared/SectionBadge.tsx` (neutral, with icon) replaces seven local section badges. "Electrical" is no longer amber, since amber means waiting.
- **Clean header** (in `PageHeader`):
  - A breadcrumb trail shows only when it links somewhere; 45 of 47 trails had no links.
  - The description sits behind a hint icon.
  - `meta` stays visible for live facts.
  - A development warning fires on more than one primary button.
  - Refresh buttons are the shared `shell` square.
  - Tab counts use `count`.
  - Compressors uses compact tiles.
  - Titles match their sidebar names ("Leaves", "PPE", "Documents" and so on); PTO and VFL keep their full names.
  - The Quotations notice moved into the hint.
- **Bugs fixed.**
  - Availability's footer linked to two pages that do not exist (`/breakdowns/new`, `/reports/availability`).
  - Its per-machine Breakdowns and Maintenance links ignored the machine; both pages now read `?q=`.
  - The shared `Select` lost its value when options changed inside a form (Radix's hidden select emitted "").
- **Tools onto the shared system (first tranche).**
  - `ActionHint`/`Help`, `ToolsDialog` and `AnimatedSelect` are now wrappers over the shared `Tooltip`/`HelpHint`, `Dialog` and `Select`. Each takes a `skin`, so Tools keeps its look, typeface and text size.
  - Remaining: about 250 raw `<button>` elements to `Button`, then shrinking `tools.module.css`.
  - `scripts/verify-tools.mjs` passes through the issue form. Its employee-dialog steps describe the pre-eligibility Employees screen and need rewriting.
- **Database (code and draft migrations; nothing applied).**
  - `training.py` now uses a `training_certifications` table (`supabase_migration_training_certifications.sql`, needs approval to apply) and really stores certificate files in `ams-documents/training/`. The mock people are gone.
  - The mock `/api/reports` router was deleted.
  - The fake work orders and placeholder people no longer appear in the Tools forms.
  - `supabase_migration_record_links.sql` (a draft) adds `employee_ref`/`equipment_ref` foreign keys and fills them by mine number, then row id, then a unique name. On 9 Oct the records that would still match nobody were: leaves 9, overtime 12, PPE 16, breakdowns 10 (machines missing from the Equipment register).
- **Done and pushed 9 Oct 2026, after the owner approved the push and migrations:**
  - Commits: frontend `48df4ae` and `c679707`; backend `7cdd44d` and `66362b7`.
  - Migrations applied: `training_certifications` and `inventory_items`, each with a service-role policy.
  - Inventory is now a shared table. A browser's old local items are moved up once, and each is removed locally only after the server saves it.
  - The record-links migration was dropped by the owner's choice. Leaves, Overtime and PPE instead flag records whose employee number is not on the register ("Show them"), for manual clean-up. On 9 Oct that was 22, 68 and 36 records.
  - The Tools login stays separate (owner's decision).
  - **Employee numbers corrected (live data, owner's instruction).** 104 leave/overtime/PPE records (14, 61, 29) took their number from the employee register. A record changed only on a unique name match, or when it held the register row id of the same-named person. 22 records that match no one remain for the owner to delete through "Show them". The old → new list was kept outside the repo, so the change is reversible.
- **Unified design, same day:**
  - Tools' 89 ordinary buttons use the shared `Button`. Their Tools-only styles are deleted; container rules now target `button` for layout only, and `data-variant` is exposed for that.
  - `MetricTile` has one design (the quiet chip); the large card variant is gone and the number takes its tone colour.
  - The MyOffice mark is a briefcase and Core Management uses stacked layers (no more buildings).
  - The Tools close quarter-turn is `closeTurn` in `foundations/gestures.ts`, on every close and remove control.
- **Quality pass, later 9 Oct (all pushed: frontend `ae5d000`, `dabd07c`, `a518456`, `81f739a`, the visual-regression commits; backend `34a2283`):**
  - CI gates: a scoped `sharp` patch cleared the audit step; the coverage floor is a ratchet (35/34/28/38 since 18 Oct 2026); a 15 s test timeout ended a load flake; the backend pyright baseline is 196 (was 198).
  - WCAG 2.1 AA: `scripts/a11y-routes.mjs` (axe, every route) passes 46/46. The muted-ink, subtle-ink and neutral tokens were darkened to measured contrast; Sonner toasts use the status tokens; charts set `accessibilityLayer={false}`; `ChartPanel` has a `controls` slot.
  - One absence vocabulary (`ABSENCE_TONE` in `lib/status.ts`) for Leaves and Timesheets.
  - Lint: every warning in files this effort owns is cleared, each remaining exception has its reason written beside it. The 13 left are in the other session's files (shifts, test-homepage, shift presets, the timesheets spec). The jsx-a11y recommended rules now keep their options.
  - The shell's background reads share `components/app-shell/fetchOrNull.ts` and typed rows; notifications read their seen list with `useSyncExternalStore`.
  - `scripts/verify-tools.mjs` follows the current Tools workspace and passes end to end. Run it with `TOOLS_CDP_URL=http://127.0.0.1:1` so it launches its own browser instead of attaching to an open one.
  - Visual regression is now a real CI gate (no `continue-on-error`). The spec signs in with the fixture session (`signInFixture` in `scripts/lib/fixtures.mjs`), pins the browser clock and fails on a sign-in screen. The first baselines were ten pictures of the sign-in card and were replaced. `.github/workflows/visual-baseline.yml` (run by hand after a deliberate visual change) makes Linux baselines and commits them only if two more comparisons match.
  - Backend security (10 Oct, owner approved): PyJWT 2.15.0, urllib3 2.8.0, multidict 6.9.1 clear every pip-audit advisory; tests, pyright and a live forged-token check passed, and backend CI is green.
  - Unused empty tables: `spare_parts`, `sheq_reports` and `document_categories` have no code anywhere; the owner decided (10 Oct) to leave them as they are. `maintenance_schedule` is **in use** (compressor servicing writes it), so it stays. The document categories stay in `app/documents/categories.ts`: they are the seven fixed ISO 55001 clauses, not editable records.
- **Owner decisions (superseded by the above where answered).**
  - Inventory: its own table, or merge into Spares? Its backend is still in-memory.
  - The Tools login and employee/equipment copies: link them to the main tables or retire them.
  - Timesheet roster exceptions to the database (the other session is active in Timesheets).
- **Left for the other session:** refresh buttons in Artisan timesheets, Shifts and Standby still use `ghost`.
- **Verification (latest):** frontend 1,218 tests pass under coverage; backend 1,773 pass at 93.8 % coverage. Run pytest with a short `--basetemp`, because a long temp path breaks the NEC import tests on Windows.

## 8c. Scan 2026-10-18 and fixes (merged: frontend 4f86e24, backend ec9158f)

An independent quality scan (open endpoints, fabricated metrics, safety-status masks, date/token/drift issues) was remediated in five phases, all verified, and merged since (see heading). Backend files live in `backend/` (separate repo); the Phase 1 SQL files are written but NOT applied — see Gate 1.
- **Phase 1, database exposure:** `supabase_migration_enable_rls_public_tables.sql` (RLS on for the 24 public tables, no new policies; drops the two open sheq policies), `supabase_migration_lock_down_functions.sql` (revokes + security-invoker views), `supabase_migration_function_search_path.sql` (optional, flagged untested), guard test `tests/test_migrations_rls.py`, doc `backend/docs/RLS_AND_API_EXPOSURE.md`.
- **Phase 2, backend auth and honesty:** server-side MFA AAL2 gate (`REQUIRE_MFA_AAL2`, default on) with frontend mfa_required re-gate; 30 s in-process auth cache (`AUTH_CACHE_TTL_SECONDS`) with invalidation on role/deactivate/factor-reset; `app/errors.py` + codemod took 500 error-text leaks 215 → 0 with guard test `tests/test_no_internal_error_leak.py`; 8 open aggregate reads pinned in `OPEN_READS` and tabled in `ENGINEERING_STANDARDS.md`, 4 debug `/test` routes deleted, health probes status-only; rate limits (reset-requests 5/min, Tools login 10/min + failed-login counter, register 5/min) and `client_ip()` behind `TRUST_PROXY_HEADERS` (default off); breakdown metrics return None instead of zeros, Harare-day helper `app/clock.py`, compliance/lube helpers return "unknown" on bad dates, `.dict()` → `.model_dump()` (80 sites).
- **Phase 3, frontend correctness:** `todayLocal()` in the 9 report forms + export stamps with an ESLint ban on `toISOString()` date-slicing; `app/error.tsx`, `global-error.tsx`, `not-found.tsx`, `loading.tsx`, `tools/error.tsx` + `/no-such-page` spec; per-page `<title>` from PageHeader; Segmented selected = filled action pill (was 1.04:1); `--mo-line-control` holds 3:1 on all four grounds, chart series retuned to ΔE > 30 + deuteranopia-safe (tests in `foundations/tokens.test.ts`); PWA colours aligned to the canvas token + `COLOR_HARMONY.md` rewritten; 4 grids reflow (verified at 320/390 px, BulkAssignDialog calendar too); 177 token-utility replacements in 37 files (pixel-diffed before/after) + `css-consistency.mjs` ratchet (new `no-var-utility`/`no-var-z`/`no-px-text` rules, 2 deferred emoji exceptions) wired into `docs:check`.
- **Phase 4, hygiene:** 35 dead dependencies uninstalled (lockfile 14,966 → 12,676 lines, node_modules 1,207 → 938 MB; prod audit now 3 moderate, 0 high); security headers incl. report-only CSP (hashes of the two layout bootstrap scripts; enforcing needs nonce plumbing — see `next.config.ts`); deleted unreferenced template SVGs, `temp_dev_log.txt`, 6 empty route dirs; backend untracked `node_modules/`, root `package.json`/lock, `myoffice.db`, `spares.db` (+ `.gitignore`); `uploads/notices/` left (attachments live in Supabase Storage `ams-documents`); `timesheets - Copy/` diffed (7 files, active experiment — owner decides).
- **Phase 5, structural:** 4 detail views migrated to FactList (`NecPersonView`, `ArtisanEditor`, `JobCardDetail`, `ToolDrawer`) with render tests; 13 other `<dl>` sites triaged as figures/rows/menus and kept deliberately; `toolsApi` + `AuthForm` on the shared `apiFetch` transport (Tools error contract byte-identical; reset-request failures now surface instead of false success); 16 backend smoke tests for the 8 untested routers + `sw.js` header test; coverage ratchet raised to 35/34/28/38 (measured 35.71/34.82/28.12/38.97); fixed 2 null-vs-unset update bugs (`employees` bulk-normalize, `equipment` PATCH) with tests, cleared `training` (form posts can't express null), located the 2 emoji-icon sites (owner visual call, not changed).
- **Verification (18 Oct):** frontend tsc clean, eslint 0 errors, vitest 214 files / 1671 tests, docs:check green except the pre-existing `timesheets - Copy/` ledger gap (untracked dir, CI unaffected), route suite green, axe green, production build green, `npm audit --omit=dev --audit-level=high` clean; backend pytest green, pyright 196/196. Nothing committed, pushed, deployed, or migrated; no live writes.
- **Owner gates:** (1) run the Phase 1 SQL in Supabase in file order + confirm `SUPABASE_KEY` is service_role on Render (exposure live until then); (2) `TRUST_PROXY_HEADERS` only if the proxy is trusted, one enrolled MFA test user, Supabase leaked-password protection on; (3) decide `timesheets_backup_20261014_holiday`, `timesheets - Copy/`, Tools self-registration, the 8 open reads, and `supabase_migration_housekeeping_indexes.sql` (4 redundant + 2 duplicate-definition indexes, not applied).

## 8d. Data integrity: whole categories of bug closed (owner instruction, 19 Oct 2026; merged: frontend 227b987, backend 3c93d98)

Trigger: overtime for the same person, date and hours was recorded twice from two laptops and both were approved; the only check was a browser warning. The fix is one set of rules, each with one shared mechanism and a scanning test, documented in the backend's `docs/DATA_INTEGRITY_STANDARD.md`:

- **Rules are enforced on the server.** Overtime (time overlap), leaves (day overlap) and PPE (same item, person, day) are refused with a 409 naming the record in the way; the forms refuse earlier. Unique indexes for the exact-duplicate case are in `supabase_migration_*_no_duplicates.sql` (they refuse to run until the existing duplicates are resolved).
- **Who and when come from the session.** Approver and rejecter (overtime, leaves), job-card sign-off and created-by are stamped by the server; the browser sends only the drawn signature. Overtime approval no longer sends names or times.
- **Everything is audited.** The shared Supabase client records writes to the payroll and people tables in `audit_log` (who, when, what changed; whole row for creates and deletes). `/api/audit` is manager-only; detail dialogs show "Show who changed it" (`components/shared/RecordHistory.tsx`).
- **No deleting approved money records.** Approved or paid overtime and approved leave cannot be deleted; overtime has a new "Cancel request", leaves are rejected. An employee with records cannot be deleted; renaming an employee id carries their history.
- **No silent overwrite.** Edit forms for overtime, leaves and PPE send `expected_updated_at`; a stale save gets a plain 409. (Timesheet grid editing is not wired yet.)
- **Errors keep their meaning.** `server_error` passes a deliberate 404/409 through and maps database constraint refusals to 409/422; 42 hand-written 500s were converted; a guard test forbids new ones.
- **Free-text overtime reasons stay free text** (owner decision).

Owner steps, in order: run `supabase_migration_integrity_constraints.sql`; optionally `supabase_cleanup_names_and_spaces.sql`; review `scripts/data_integrity_report.py` output (a copy was saved to the Documents folder, outside the repo), resolve duplicates, then run the two `no_duplicates` files; set default passwords for the three manager accounts created with `scripts/create_management_accounts.py`. The application works before and after each SQL step.

## 8e. Document library rebuilt (owner instruction, 19 Oct 2026; merged: frontend 3eb084c, backend a3d62b3)

Trigger: files were "lost" across email, OneDrive, WhatsApp and Windows folders. `/documents` is now one library: a real folder tree (the Asset Management System structure from Engineering Planning plus any folder a person makes), one search, and in-page preview, open and print. Backend contract and rules: `backend/docs/DOCUMENT_LIBRARY.md`.

- **Finding that drove the model:** 94 files; about 83 were tagged with folder names ("SOPs" 54, "SHEQ" 12, ...) that were neither a built-in folder nor a row, so they could not be reached by browsing. Files now point at a real folder (`folder_ref`) and the upgrade SQL gives every such name a real folder.
- **Folders:** nested (to 8 levels), every folder renamed, moved, filled and deleted (when empty) the same way; "Set up the AMS folders" (manager) creates the 85-folder structure and skips what exists (keyed by `seed_key`, so a renamed folder is still recognised); hand-made folders with a matching name are adopted with their files.
- **Finding files:** one search over name, comment, tags, folder and the words inside PDF, Word, Excel and PowerPoint files; several words must all match, quotes keep a phrase; filters (kind, extension, tag, uploader, date, size, starred), scope (this folder or everywhere), order, cards or table. A file found only by its inside text says "Found inside".
- **In the page:** images (zoom), PDF, audio, video, text, Word (`docx-preview`, the one new dependency), spreadsheets (`xlsx`); older Office files offer Microsoft's viewer only when asked. Print through a hidden frame. ← → move through the list (not while focus is inside an embedded PDF, which keeps its own keys).
- **Safety:** delete moves to a Trash with Undo; only a manager deletes for good, from the trash; identical files cannot be put in one folder twice; same-name files get "(2)"; uploader and deleter come from the sign-in; served content type comes from the extension; history in `document_activities`.
- **Upload:** documents, images (all common extensions), audio, video, drawings and emails; drop files on the page or paste a picture; unsafe types (.exe, .html, ...) are refused before sending.
- **Verified:** backend 2167 tests (about 204 new for the library, safeguards mutation-checked), pyright 196/196, Sphinx clean; `documentLogic` and component tests; `scripts/route-specs/documents.mjs` in a real browser (all widths, empty and failed states, preview of every kind). Not verified live: nothing was run against Supabase.

Owner steps, in order: (1) run `backend/supabase_migration_documents_v2.sql` BEFORE deploying (until then the page shows a plain "needs the upgrade SQL" notice); (2) open Documents, press "Set up the AMS folders", then "Read them now"; (3) move files out of Unfiled over time. `next.config.ts` report-only CSP was widened for the storage host (frames, media) and `blob:` fonts so preview keeps working when the policy is enforced.

## 8f. Owner UX items 1-10 (Muse, 21 Oct 2026; merged to main as 815712b)

All 10 owner UX items done on frontend branch `ux-fixes-2026-10`, merged to main as `815712b`, in 10 independently reversible batches (patches in `audit/ux-fixes-2026-10-21/muse/patches/`). Every fix is at shared-component level; backend untouched. The full account is `audit/ux-fixes-2026-10-21/muse/COMPLETION-REPORT.md`; decisions in `DECISIONS.md` (D1-D18); owner follow-ups in `OWNER-ATTENTION.md`.

- Bulk delete of unmatched records from the register notice (PPE/leaves/overtime), skipping what single-delete refuses and naming it.
- Signature action row mirrors the Dialog footer rhythm (was two full-width buttons in a 448px panel).
- Bulk overtime tick-list (`PeopleChecklist`); overtime dialogs focus the picker and remember recent people.
- Timesheet callout inputs removed; stored callouts show read-only and pass through (callout capture gap → OWNER-ATTENTION).
- Archived people hidden by default in PPE (toggle + read-only details + picker exclusion + typed-ID ask) and off the timesheet auto-roster.
- Find-a-part lookup tab on Stock issues over the shared `lib/spareSearch` matcher.
- Documents rests the shell sidebar as a rail (transient, never persisted; user expand wins).
- Pointer cursor for actionable elements.
- Verified: tsc clean, eslint 0 errors, full vitest green, docs:check green, production build green (63/63), all 7 touched route specs green; full sweep failures on /admin, /employees, /maintenance, /pachedu, /training exonerated against the base (2 pre-existing, 3 sweep-context flakes). Every item rendered and looked at at desktop + 390.

## 8g. PPE/timesheets/notifications run (Muse, 21-22 Oct 2026; merged to main as eab19ff)

12 owner items (timesheets edges, stock-issues find-a-part, notification deep-links + backlog honesty, PPE register/basket/lens/cleanup, related issues, reusable components) on branches `ppe-timesheets-2026-10` (frontend + backend), merged to main as `eab19ff`, in independently reversible batches (patches `01`, `02`, `03a-d`, `04`, `05a/b`, `06a/b`, `07`, `08a/b`, `09` in `audit/ppe-timesheets-notifications-2026-10-21/muse/patches/`). Full account: that folder's `COMPLETION-REPORT.md`; decisions `DECISIONS.md` (D1-D118); owner follow-ups `OWNER-ATTENTION.md`; PPE number/filter inventory `U6-INVENTORY.md`.

- Shared first: ChoiceCards, OptionChecklist (+PeopleChecklist rewrap), MultiSelectFilter, useDeepLink/useRecordDeepLink, grid tokens; ui-system README updated.
- Timesheets: register-only roster (copy/add/row-X gone), NEC ledger grid (contrast-tested), bulk cues + reworked bulk dialog (times/role/leave).
- Notifications: bell items link to records (7 pages deep-link), grouped backlog with honest unread, per-source Retry; `?status=pending` initializers; additive GET /api/overtime/{id}.
- Stock issues: find-a-part lookup atop the page (add/copy/highlight/keyboard), collapsible issue form.
- PPE: register-driven people (blank cards, unmatched pseudos, pick-only PersonPicker, server stamp + rename-follow), shared order basket (auto/manual/free lines, exclusions, LineEdit/Choose/Free dialogs, PO lines, PATCH + legacy graduation), persisted type lens (include/exclude, week/choose helpers), two restated tiles removed; one-shot SQL written, never run (owner item 13).
- Related: mine-number letter-or-digit rule both layers, employment type required for new + Type-not-set badges, formatMineNumber in pickers/register, normalizePpeType in frontend matching (matrix keys stay exact, D8 contract commented), inventory duplicate Segmented removed.
- Verified (Stage D, 22 Oct): tsc clean, eslint 0 errors (11 pre-existing warnings), vitest 1920/1920 across 253 files (exit 0; two earlier full-scale runs flaked at teardown after all-pass summaries — teardown race, zero failing tests), backend 2206 pytest green, docs:check green (ledger regen'd: 59 routes, 49 migrated, 51 verified), production build green ("Compiled successfully", exit 0), route suite 634/634 across the 12 touched routes incl. /maintenance (spec repaired to drive the dirty-guard Discard flow), 164-scale bell render 11/11 (9+ cap, "showing 5 of 164", no overflow at 1440 + 390). 77 shots in muse/shots/, every batch looked at at 1440 + 390.

## 8h. Tools eligibility + quarterly plan (Muse, 24 Oct 2026; merged to main, pushed and live 24 Oct 2026, tagged `release-2026-10-24-1`)

Three parts, one branch per part (frontend `tools-eligibility-2` stacks on `-1`, `-3` on `-2`; backend `-2`/`-3` off main). Frontend: `-1` = `566c24c`, `-2` = `41d5d65`, `-3` = `809e686` (main `2846c7d`). Backend: `-2` = `3dc8776`, `-3` = `33e1ab8` (main, live per `/api/version`). Four SQL files run 24 Oct 2026 after the owner reviewed the lists; verified live read-only 25 Oct (42 Tools people with a section, 72 tools with trade sections, monthly off on all 103 tools). Release note: Tools blocks issuing what nobody can use, eligibility follows trade sections, and quarterly checks run on a calendar plan.

- Part 1 (frontend): shared `nobodyCanUse(tool)`; issue/transfer blocked everywhere with `Nobody can use it yet` + admin/issuer shortcut to set who can use it. Nobody-tools stay visible greyed.
- Part 2 (both): eligibility by trade section. Backend `_eligibility_basis`/`_is_eligible` (individual approval OR active section member with non-excluded title; explicit removal beats the rule); pure tested classifier (name/kind/category → Electrical/Mechanical); `via_section` on eligible lists; `GET /tools/trade-section-suggestion`. Frontend follows the server list, marks `by section (X)` vs `approved individually`, section editable in the employee form + card editor, ToolForm prefills trade sections until edited.
- Part 3 (both): quarterly-only inspections. Monthly default off (backend model + ToolForm). Plan table `tools_workspace_inspection_plan`, generated on first read (first 10 working days, Zim holidays out, locations together, even spread; late tools to next free day or next quarter). Quarterly due on planned date, overdue past the window until a pass is recorded that quarter; next due = next quarter's planned date. Compliance/Inspections shows "This quarter's plan" by day with Done/Pending + Record check. Pre-migration fallback to next-due dates (no crash if SQL runs after deploy).
- Owner review lists (live data, read-only): 38 people matched by mine number (21 Mechanical, 17 Electrical), 4 title-inferred (all DEMO rows), 12 non-Engineering DEMO rows left blank; 72 active tools classified (44 both trades, 16 Mechanical-only, 12 Electrical-only; full lists in the 24 Oct session report). SQL guards encode these exact counts.
- Verified: backend 2603 pytest green, pyright 181/196 (no rise), RLS + integrity green; frontend tsc clean, eslint 0 errors (no tools warnings), vitest 251/251, docs:check 0/22, route spec ALL PASS incl. new plan checks, /tools + plan viewed at 1440 + 390. Vitest needed `--maxWorkers=1` + redirected TEMP: the box sat at 0.7GB free and Windows Temp was being wiped mid-run (environmental, same tests).

## 8i. Projects scope (Muse, 23-24 Oct 2026; merged to main, pushed and live 24 Oct 2026, tagged `release-2026-10-24-1`)

Section-scoped access for the Projects work: accounts with scope Projects see only Projects-section people modules; Tools stays whole-mine (owner decision). Backend batches 0-7 (scope registry, auth scope, enforcement per module, documents subtree, C0952 move + acceptance; `84939ef`...`b1515c7`), frontend batches 1-5 (scope-aware headers/empties, pins, documents adoption; `dccd028`...`1bccbab`). Full account: backend `docs/PROJECTS_SCOPE.md`. SQL run 24 Oct (section columns, C0952 move, account scopes); verified live read-only 25 Oct (C0952 in section Projects, 2 accounts scoped Projects). Release note: Projects accounts now see their own people modules; everyone else is unchanged.

## 8j. Process adopted (P0, Muse, 25 Oct 2026; merged to main, pushed and live 25 Oct 2026, tagged `release-2026-10-25-1`)

`frontend/docs/ENGINEERING_PROCESS.md` adopted from the 25 Oct audit draft (title only changed); linked from both `AGENTS.md` files and `docs/README.md`. Handoff record corrected: 8h (tools-eligibility live), new 8i (projects-scope release), two stale notes fixed (shared-lists tables exist live; `competency_required` column exists). Branch `process-adopt-2026-10` both repos (frontend `88b2617`, backend `c045362`). Verified: docs:check 0 errors / 22 pre-existing warnings; no code touched. Release note: how we build is now written down, and the release record is true.

## 8k. P1+P2+C1-C8 release (Muse, 25 Oct 2026; merged to main, pushed and live 25 Oct 2026, tagged `release-2026-10-25-2`)

Backend main `3568120` (merges: `plan-january-2026-10`, `c0952-department-2026-10`, `ux-consistency-4`, `ux-consistency-7`); frontend main (merges `ux-consistency-1`, `-2`, `-3-tabs`, `-4` through `-8` in order). P1: the quarterly plan starts in January (2027-Q1 generated, no 2026-Q4 rows), plan loaded once per request, idempotent race-safe generation, Harare time. P2: C0952 department Engineering. C1 feedback reaches admins (bell source + server-loaded panel, no-rating wording); C2 one bell badge rule (dark green, red when urgent); C3 one tab system (4 view-switchers to Tabs, sliding indicator, first-visit guide); C4 Recently deleted kept forever with manager restore; C5 same bulk buttons; C6 icon consistency; C7 colour themes + darkness gated to the `appearance_themes` trial flag (Projects test account), Tools keeps the sage floor; C8 the sign-in hand-over is stated on both brands, the sidebar row and both sign-in screens. Merges: 2 conflicts resolved (C2 kept C1's feedback prop + the urgency helper; C3 README kept both paragraphs) + 1 fallout fix (C2 test fixtures gained C1's feedback totals). SQL run 25 Oct via `scripts/apply_migration.py` (all HTTP 201): deleted-records table, C0952 department, themes trial flag, January plan start. Verified: backend 2627 pytest green, pyright 181/196; frontend tsc clean, eslint 0, docs:check 0 errors, vitest 2048/2048 (271 files), production build 63 pages clean. Live: `/api/version` serves the merged backend; plan rows only 2027-Q1; C0952 Engineering/Projects; test account flagged; `deleted_records` reachable and empty. Release note: the quarterly plan starts in January, deletes are kept and restorable, and the interface speaks with one voice about bells, tabs, bulk actions, themes and sign-in.

## 8l. Mono dark trial + themes delivery fix (Muse, 26 Oct 2026)

The six-colour trial never visibly worked: Vercel served new HTML/JS but route-group stylesheets without the 24 theme blocks (the builder dropped the globals.css `@import` of themes.css on some chunks; a local identical build is correct). Fix: themes.css rides a JS-side import from app/layout.tsx (the floor-themes precedent, proven on every chunk) instead of the CSS `@import`. Trial pivoted per owner steer to one black-and-white dark mode for the 2 Projects-scoped accounts: Appearance control is a single Light/Dark "Look" switch (flag `appearance_themes`, SQL flags both accounts), themes.css holds one mono/dark block (neutral chrome, dark-scheme brand/status/chart hues kept), retired colour ids migrate by intent (dark→mono/dark, else sage/light). Verified: generator battery + committed contrast tests, 8 browser checks incl. the UI toggle and legacy migration, full suite + build green. Acceptance is the live stylesheet bytes containing the mono block.

## 8m. B0 bulk work orders (Muse, 27 Oct 2026; merged to main, pushed and live 27 Oct 2026, tagged `release-2026-10-27-b0`)

Part C of the motion-and-fixes plan (backend first, then frontend; full account in workspace `audit/motion-and-fixes-2026-10-27/HANDOFF_B0.md`, plan `PLAN_B0.md`, choices `ASSUMPTIONS.md`). Backend main `5f318c6` (branch `b0-bulk-work-orders`: endpoint `520146a`, tests `83d8f1e`); frontend main `1cbdc6d` (branch `b0-bulk-work-orders`, 7 commits). No schema/data changes; no live writes.

- Backend: `POST /api/maintenance/work-orders/bulk-delete` (manager-only, max 100 ids, per-id `{deleted, failed}` in the bulk-close shape, one `deleted` event per row, schedule-run links cleared with run rows kept); single delete clears the run link too (the section-1 dangling-link bug). Additive: works with the old frontend.
- Frontend: `RecordCard` shared selection checkbox (44px, never opens the card); one `BulkBar` pattern (count + hidden-by-filters, Select-all-shown, Clear, caller actions; sticky-mobile/inline-desktop; no motion — B4's); `/maintenance` shares one selection across card/table views, one bulk-delete call with per-row result toasts; Mark-done mixed preview unchanged (routine-only, refusal reasons shown).
- Verified: backend 2805 pytest green, pyright 184/196; frontend tsc clean, eslint 0 errors, vitest 282/2133 green, docs:check 0 errors, build green, `/maintenance` route spec ALL PASS incl. new bulk cases per view, axe 0 violations, 1440+390 renders inspected (0px overflow, no errors). Live: `/api/version` serves `5f318c6`; production serves the new frontend build (B0 markers in its `/maintenance` chunks); `/login` + `/maintenance` load 200 with no console errors.
- Pre-existing, not B0's: Frontend CI is red on `npm audit --omit=dev` (fresh upstream critical advisories in dompurify + next) — the base commit fails identically; package upgrades left for a security pass. The shared :3000 dev server began serving broken JS manifests mid-run (environmental); specs ran against a local production build instead.
- Release note: work orders select in both views with one bulk bar; managers delete through one server call with per-row results.

## 8n. B1 labelled exports (Muse, 27 Oct 2026; merged to main, pushed and live 27 Oct 2026, tagged `release-2026-10-27-b1`)

Part A of the motion-and-fixes plan, no motion (full account in workspace `audit/motion-and-fixes-2026-10-27/HANDOFF_B1.md`, plan `PLAN_B1.md`, choices `ASSUMPTIONS.md` 9-22). Frontend main `ab90919` (branch `b1-exports`, 14 commits — 13 inherited + the training spec repair); backend untouched. No schema/data changes; no live writes.

- One `ExportButton` pattern (`ui-system/patterns`, menu "Excel (.xlsx)"/"PDF" or single "Export Excel"/"Export PDF"); `DownloadButton` defaults to labelled and renders through it; `iconOnly` only for dense table row actions, enforced by `scripts/export-consistency.mjs` in `docs:check`. Zero iconOnly usages.
- Every page export moved to the toolbar trailing slot before the view toggle (25 pages); bespoke exporters migrated with logic kept (Timesheets, Tools, Employees, Issues, Overtime weekly, Drivers, Quotations header Save+Export+New, SOP viewer, Artisan editor, Spares drawer, NEC person view, eMaint). Nothing export-related left in any More. 390px: labels stay, wrap, shorten to icon+Export at worst.
- Verified: tsc clean, eslint 0 errors, vitest 284/2144 green (2 worker-start timeouts under memory pressure re-ran green at --maxWorkers=1), coverage floor held (45.8/42.92/36.89/49.73), docs:check 0 errors, build green (63 routes), full route suite green (training spec repaired to drive the dirty-guard Discard flow — pre-existing gap, spec-only), axe green except pre-existing /issues SpareLookup nested-interactive (out of scope, carried to B5), 1440+390 renders inspected. Live: production serves the B1 build (marker in /training chunks); 10 touched pages load 200 with no console errors.
- Pre-existing, not B1's: frontend CI red only on `npm audit` (dompurify + next criticals, identical on base); Linux tsc/lint/docs/coverage all green in CI. Visual-baseline workflow run 40556679612 green, committed `46cfdc2` with fresh B1 baselines.
- Release note: every export is one labelled Export button in the toolbar; nothing hides in More.
- Worktree note: another actor's one-line ExportButton doc-comment fix (17:55) was preserved uncommitted via stash/pop; backend's untracked reset SQL preserved, never run.

## 8o. B2 auto-refresh, refresh buttons removed (Muse, 27 Oct 2026; merged to main, pushed and live 27 Oct 2026, tagged `release-2026-10-27-b2`)

Part B of the motion-and-fixes plan (full account in workspace `audit/motion-and-fixes-2026-10-27/HANDOFF_B2.md`, plan `PLAN_B2.md`, choices `ASSUMPTIONS.md` B2 section). Frontend main `3a12cd5` (branch `b2-auto-refresh`, 9 commits + ledger regen); backend untouched. No schema/data changes; no live writes.

- One shared `lib/useAutoRefresh.ts` driver (60 s tick while visible, visible-again after ≥30 s away, on-online; never in-flight, never while a mutation is pending via the `authFetch` counter). Base hooks gained quiet background fetch (never sets `loading`), error only after 2 consecutive quiet failures, `updatedAt`, and a `refresh` option (default on; no call site passes `false` — verified: import flows use no base hooks, editors hold local drafts, lookups keep TTL+focus).
- 41 header/toolbar refresh buttons deleted; bespoke hooks quiet-wired (breakdown insights, reliability, sheq, training, timesheets, machine history, usage-remote); bell ×4 at 15 s (home stats ride along). sheq's opt-in auto-refresh toggle removed (always on now). Kept: 7 do-more controls (lint-allowlisted), 33 error-state Try again/Retry, DataRegion/error-shared.
- `UpdatedCaption` ("· Updated just now / 2 min ago") on the 24 pages with a count line; `scripts/refresh-consistency.mjs` in `docs:check` + README rule. New-row insert motion + highlight and collapse-out are B4's.
- Verified: tsc clean, eslint 0 errors, vitest 289/2190 green, coverage 46.41/43.41/37.31/50.33 (ratchet 35/34/28/38), docs:check green, build green, verify-routes 2038/0 (availabilities + timesheets specs now fire background ticks via `online`), axe 56 pass + pre-existing /issues SpareLookup nested-interactive (B5), 1440+390 renders inspected. Live: production serves B2 (`min ago` marker, absent pre-B2); 6 pages 200 with zero console errors (signed-out gate, never signed in).
- The pre-B2 never-auto-refresh rule is superseded by this owner-approved batch (§10 updated); old `verify-*.mjs` scripts still click refresh buttons but are in no CI/gate (B5 may retire them).
- Worktree note: the other actor's ExportButton doc-comment fix is still uncommitted — preserved, never staged; backend's untracked reset SQL preserved, never run.

## 8p. B3 motion foundation (Muse, 27-28 Oct 2026; merged to main, pushed and live 28 Oct 2026, tagged `release-2026-10-28-b3`)

Motion-and-fixes plan 5.1/5.2/5.3/5.5 (full account in workspace `audit/motion-and-fixes-2026-10-27/HANDOFF_B3.md`, plan `PLAN_B3.md`, choices `ASSUMPTIONS.md` B3 section). Frontend main `6198471` (branch `b3-motion-foundation`, 14 commits); backend untouched. No schema/data changes; no live writes. ZoomLink is B4's — not built here.

- One motion layer `ui-system/motion/`: presets (smooth/gentle/snappy/quick + FADE + SPIN + HIGHLIGHT_WASH_S, caps tested), `MotionProvider` (replaces bare MotionConfig), `useMotionSafe`, `AnimatedIcon`, `IconSwap`, `NumberTransition` (motion-value columns, Profiler render-count test), `Presence`/`MotionList`, `Indicator` (measurement + CSS spring, no layoutId), `DrawerDragPanel`. CSS `linear()` springs generated from the presets (`scripts/gen-spring-css.mjs`, pinned by `tokens.test.ts`); every piece has a tested reduced-motion path.
- Adopted in ui-system: Tabs indicator → spring token; Segmented + ViewToggle sliding pill; nav bars in SidebarFrame + mobile strip; Dialog scale 0.98 + smooth / Drawer gentle slide + coarse-pointer drag-dismiss; Menu/Popover/Tooltip fade + 4px quick; Button/IconButton Press 0.98 snappy; DataRegion loading crossfade. Enforced by `local/no-framer-outside-motion` + `scripts/motion-consistency.mjs` in docs:check (compressors/floor/popup listed for B4).
- `/dev/motion` gallery (admin-only via `lib/roles.ts`, not in nav, simulated reduce-motion switch), route spec, README Motion section (rules, effect matrix, not-used list).
- Verified: tsc clean, eslint 0 errors, vitest 312/2274 green, docs:check green, build green, dev-motion spec ALL PASS, axe 0, 1440+390 renders inspected, coarse-pointer drag probe (snap-back + fling close) green. Live: gallery 200 with chunk marker (≈2 min after push); `/dev/motion`, `/login`, `/` 200 with zero console errors (signed-out, never signed in).
- Gate-fixed, not pre-existing: framer springs take ≤2 keyframes (discrete effects are chained two-frame springs now); NumberTransition SR text without aria-label-on-span; `useMediaQuery` falls back without matchMedia. Visual baselines refreshed for the nav bars (workflow run, pulled).
- Worktree note: the other actor's ExportButton one-liner is still uncommitted — preserved, never staged; backend's untracked reset SQL preserved, never run.

## 8q. B4 motion rollout slice 1: zoom core + shared patterns (Muse, 28 Oct 2026; merged to main, pushed and live 28 Oct 2026, tagged `release-2026-10-28-b4-1`)

Motion-and-fixes plan 5.4 slice 1 of 3 (full account in workspace `audit/motion-and-fixes-2026-10-27/HANDOFF_B4.md`, plan `PLAN_B4.md`, choices `ASSUMPTIONS.md` B4 section). Frontend main `f81d36a` (branch `b4-motion-rollout`, 17 commits); backend untouched. No schema/data changes; no live writes.

- Zoom: stable-id registry + `ZoomLink`/`ZoomTarget` (rect-based shared-element continuity, placement fallback, mid-flight reversal, reduced crossfade); `Dialog`/`Drawer`/`FormDialog` `zoomId`. Gallery Zoom section (card→dialog, New→form, drawer, fallback) + 8 route-spec cases.
- Shared patterns: MotionList `as`/auto-highlight/`calmKey` + DataTable fade/`stillKey`; bell bounce-on-rise + rolling badge; popup → Presence; MetricTile roll + ring fade; BulkBar presence + rolling counts; Button/IconButton `success` + `iconSwap`; export phases (holds + `useActionFeedback`, DownloadButton idle→pending→success); FormDialog 0.25 s saved-hold + first-error icon wiggle.
- Fixed en route: gallery simulate switch now reaches framer pieces (`useReducedMotionConfig`); spring-CSS check honours CRLF checkouts; MotionList freshness without render-phase refs.
- Verified: tsc clean, eslint 0 errors, vitest 322/2329 green, docs:check green, build green, dev-motion (35) + maintenance (79) specs ALL PASS, axe 0, 1440+390 renders inspected. Live: production serves the slice (chunk marker); touched pages 200 with zero console errors (signed-out, never signed in).
- Worktree note: the other actor's ExportButton doc one-liner was absorbed verbatim into `612cc5e` (same file); backend's untracked reset SQL preserved, never run. Slice 2 continues on `b4-motion-rollout`.

## 8r. B4 motion rollout slice 2: page rollout (Muse, 28 Oct 2026; merged to main, pushed and live 28 Oct 2026, tagged `release-2026-10-28-b4-2`)

Motion-and-fixes plan 5.4 slice 2 of 3 (full account in workspace `audit/motion-and-fixes-2026-10-27/HANDOFF_B4.md`, plan `PLAN_B4.md`, choices `ASSUMPTIONS.md` B4-19–B4-27). Frontend main `14ce535` (branch `b4-motion-rollout`, 21 commits: 20 inherited + the trace-script pagination fix); backend untouched. No schema/data changes; no live writes. Release-only run.

- Every card page: MotionList + calmKey + card ZoomLink + detail zoomId; every New button zooms into its (create-only) form; every filtered/sorted DataTable has stillKey; documents local BulkBar presence + rolling counts; copy buttons show the success check; bespoke exports drive pending→check (dialogs that close hold 0.25 s then close).
- Verified: tsc clean, eslint 0 errors, vitest 323/2334 green (1 environmental worker-start flake re-ran 51/51 alone), docs:check green, build green (68 pages), FULL route suite 2041 pass with 7 exonerated (1 load flake passing alone, /ppe Reset timeout + /tools hydration #418×5 proven pre-existing on a main-worktree build), a11y 57 pass (+ pre-existing /issues nested-interactive, B5), 1440+390 renders inspected (0px overflow), zoom path proven (data-zoom-mode + spec asserts). Live: production serves the slice (chunk marker); 8 touched pages 200 with zero console errors (signed-out, never signed in).
- Perf trace RECORDED RED, motion exonerated: 100-record register at 4× CPU shows 8 tasks over 50 ms, but CDP attribution puts them all in click-dispatch React render + Radix autofocus + full-page layout recalc, and a reduced-motion control (zoom off) shows the same-or-worse profile — the zoom springs contribute nothing measurable. The literal bar includes click-to-paint, so no dialog open can pass it as scripted; B5 may narrow the window to the flight. Numbers and analysis in HANDOFF_B4.md.
- Worktree note: backend's untracked reset SQL preserved, never run; other sessions' worktrees/server left alone. Slice 3 continues on `b4-motion-rollout` (== main).
- Release note: cards grow into their detail and New buttons into their forms everywhere; exports and copies confirm with a check.

## 8s. B4 motion rollout slice 3: behaviour-motion finish (Muse, 28 Oct 2026; merged to main, pushed and live 28 Oct 2026, tagged release-2026-10-28-b4-3)

Motion-and-fixes plan 5.4 slice 3 (re-scoped per ASSUMPTIONS.md B4-28: the remaining behaviour motion, not floors/charts). Frontend main 9276011 + this record; backend untouched. No schema/data changes; no live writes.

- Verified already-shipped behaviour (slices 1-2) still holds: MetricTile number roll + selected-ring fade; FormDialog first-error wiggle + submit check + 0.25 s close hold; copy buttons show the check; shell nav sliding indicator; ActiveNoticesPopup card presence (MotionList); bulk-bar presence + rolling counts with collapse-out on delete.
- New in this slice: stillKey for the three stateful tables slice 2 missed (overtime sort, machine-history page, recently-deleted search) with full-motion remount tests; copy-check tests (lookup, noticeboard detail, requisition); documents bulk-bar single-sentence count test; ledger regen.
- Pin/star/mute keep the documented decisions (B4-22/B4-27/B4-6): no glyph pair exists for star/pin, sound mute is a checkbox - colour + label + aria-pressed carry the state; no identical-glyph swap.
- Gate: tsc clean, eslint 0 errors (17 pre-existing warnings), vitest 326 files/2341 tests green, docs:check clean, build green, verify-routes touched 406 pass/0 fail, a11y touched pass except pre-existing /issues nested-interactive (B5). Live: 8 pages 200, zero console errors (signed-out).
- Floors (floor/motion.tsx, compressors) and charts first-draw remain open (B4-13/14/17) for a further slice (b4-4) or B5.
- Worktree note: backend untracked reset SQL preserved, never staged or run.

## 8t. B4 motion rollout slice 4: floors + charts + phone snap (Muse, 28 Oct 2026; merged to main, pushed and live 28 Oct 2026, tagged release-2026-10-28-b4-4)

Motion-and-fixes plan 5.4 slice 4 (the B4-28 deferral: floors + charts first-draw, plus the brief's phone scroll-snap). Frontend branch `b4-motion-rollout` (9 commits); backend untouched. No schema/data changes; no live writes.

- Floor migration off framer-motion: `floor/motion.tsx` Slab is a plain div, CountUp is NumberTransition (calm smooth roll), Ring sweeps on the gentle CSS token, AnimatedText rises on the smooth token (Tools top-bar titles ride the same piece); fan loops kept verbatim. Compressors: view pill is the sliding indicator, view switch and runway/drawer expanders are Presence, pods enter on CSS, week bars transition on smooth, chevrons on snappy. Framer/layout allowlists for these files removed from the ratchet + eslint.
- Charts: the `Chart` frame animates series 400 ms ease-out on first draw only, still 450 ms after mount (refresh/filter never re-animate; always still reduced). Central - all 13 Recharts files go through the frame, none sets its own props (B4-31).
- Phone scroll-snap (CSS only): MetricGrid tile rows and MultiSelectFilter chip rows scroll with snap below sm, wrap above; tile roots anchor their sr-only text so scrolled-out announcements never widen the page.
- UnitPod zoom stays unbuilt (not in the slice brief - B4-33); the drawer keeps its normal open. Pre-existing failures carried: /tools hydration #418 x5, /ppe Reset-button timeout (both reproduced identically on main), /issues axe nested-interactive x2.
- Gate: tsc clean, eslint 0 errors (17 pre-existing warnings), vitest 329 files/2355 tests green (full) + focused greens for the two class-only follow-ups, docs:check clean, build green, verify-routes touched 572+ pass with only the pre-existing failures, a11y touched pass except pre-existing /issues, 1440+390 renders inspected incl compressors. Live: 8 pages 200, zero console errors (signed-out).
- Worktree note: backend untracked reset SQL preserved, never staged or run. Caution: a broad node stop during the gate also stopped another session's :3005 server (mine was :3015); :3016 main-comparison server stopped and its worktree removed.

## 8u. B5 review pass + release (Muse, 28-29 Oct 2026; merged to main, pushed and live 29 Oct 2026, tagged release-2026-10-28-b5)

Motion-and-fixes batch B5 (full account in workspace `audit/motion-and-fixes-2026-10-27/HANDOFF_B5.md`, plan `PLAN_B5.md`). Frontend branch `b5-review` (13 commits incl one test-repair by the owner); backend untouched. No schema/data changes; no live writes.

- Review harness: `scripts/b5-shots.mjs` shot all 68 ledger/spec route-runs (incl register-script trio, own-chrome, redirects) at 1440+390, light+dark, motion+reduced (544 stills); `scripts/b5-sheets.mjs` contact sheets, all inspected. Captures (zoom, bulk bar, export swap, number roll) under `audit/.../captures/`.
- 5.3a: 6 co-visible primaries demoted (standby Name official, EmaintImportFlow Check matches, ToolDrawer pre-use, documents Search everywhere + SetupBanner, tasks-events Post); 4 static-emphasis accents to ink (overtime weekly, NEC totals); truncation/default-views/state-separation audited, no change (filters/sort stay ephemeral by decision).
- B1-owed /issues axe fixed: SpareLookup listbox to plain list (aria-current + live row announcements); full a11y 0 serious/critical.
- Found and fixed: Export label doubled at exactly 390px (Tailwind 4 max- exclusive); sign-in stage washed out under dark app (now follows stored darkness post-mount); job card printed dark-on-white; React error 418 hydration on /tools (reduce hook matches SSR pre-mount; Zoom reads settled config); leaked body pointer-events lock wedging pages after menu-to-dialog handoffs (PointerEventsGuard).
- Gate: tsc clean, eslint 0 errors (17 pre-existing warnings), vitest 330 files/2361 tests green (full; 2 NumberTransition count tests repaired mid-run for the mount gate), docs:check clean, build green, FULL verify-routes ALL CHECKS PASSED, FULL a11y 0 violations, post-fix renders inspected 1440+390 (incl dark set-password, print emulation light).
- Worktree note: backend untracked reset SQL preserved, never staged or run. Port-scoped server stops only (old :3019 node killed by port; dev :3020 stopped after diagnosis).

## 8v. Overtime bulk edit: start and end time (Claude, 29 Oct 2026; owner said "wire both into the live site"; backend `f44fe56` then frontend, tagged `release-2026-10-29-1`)

Owner report: overtime bulk editing did not allow editing time. Times had been deliberately excluded from bulk edit on both sides; the owner's request reverses that for times only.

- Frontend `app/overtime/OTBulkEditDialog.tsx`: new "Start and end time" field using the shared `ShiftTimeRange` (quick shifts + duration), sent as `start_time`/`end_time` by `toBulkOTPatch`; half a pair or a zero-length window is explained, never saved.
- Backend `POST /api/overtime/bulk-edit`: `start_time`/`end_time` accepted as a pair (HH:MM, not equal, overnight allowed); new times clear directly-typed `hours` (as a single edit does); each record is overlap-checked on its own (or new) date with the new times, and clashes are skipped with a reason. Hours, identity and lifecycle fields stay out of bulk edit; locked (approved/paid/rejected) records still need a manager.
- Gate: backend pytest 2809 passed (4 new, proven failing on the old code), pyright 184/196; frontend overtime vitest 80 passed (6 new), tsc clean, eslint clean on changed files, docs:check clean. NOT run: route specs and 1440/390 renders (RAM was taken by the parallel Muse N2 run); covered by a live read-only check after release and the owner's own check.
- No schema or data changes. Built in worktree `frontend-otbulk` so Muse's `n2-compressors-ratchet-zoom` work in `frontend/` was untouched.
- Rollback: revert the frontend commit, then backend `f44fe56` (the backend change is additive; reverting the frontend alone is enough to hide the field).

## 8w. PPE: order list by section, renewed lines, premature failures (Claude, 29 Oct 2026; owner said "release"; SQL run, backend `404857e` then frontend, tagged `release-2026-10-29-2`)

Three owner asks in one batch (all in `app/ppe/`; backend `app/routers/ppe.py`, `app/routers/ppe_order_list.py`).

- Order list by section: every basket line carries a section — a person's current register section (`BasketRegister.sections`), else the PPE record's `mine_section` (people off the register), else the section a free line was added with (stored in the line's `entry.section`; backend `OrderLine.section`, max 60). Section filter with counts, Section column and sort; purchase-order lines split by section under "All sections"; the download follows the filter (one section: `PPE_Order_List_<Section>` without the column; all: a Section column).
- Wrong logic fixed (owner saw lines "not even due" showing "No expiry"): 8 lines were moved from one browser's list on 6 Oct with no stored expiry and stamped `kind: line` by the server default, so the legacy tidy banner missed them; their items had been re-issued 3–8 Sep (expiry Mar 2027). A 9th (Tawanda Kunze) stored 2026-09-03 against a record renewed to 2027-03-16. `buildBasket` now puts a flagged line whose record expiry has moved on and is not due within 30 days (`EARLY_ORDER_DAYS`) into `renewed` — never ordered, offered for removal in the tidy banner; nothing is deleted without the click. Deliberate early flags (stored expiry = record expiry) are unaffected; kept lines with no stored expiry show the record's real expiry. The 9 live lines were left for the owner to remove from the banner.
- Premature failure: `ppe_records.premature_failure` (bool, default false) + `failure_reason` (text, optional, ≤300) via `backend/supabase_migration_ppe_premature_failure_2026-10-29.sql` — RUN 29 Oct 2026 before the backend release, verified (both columns, 364 rows, 0 flagged). Issue/edit form tickbox + "What failed"; badge on the item (person list, item detail, Due items); Employees "Show → Premature failures" view; card fact. Backend drops a reason without the flag and clears it when the flag is unticked. One older record says "Premature failure replacement" in its notes only — not marked (owner to decide).
- Gate: backend pytest 2815 passed (7 new), pyright 184/196; frontend PPE vitest 139 passed (~21 new), tsc clean, eslint clean on changed files, docs:check clean. NOT run: `verify-routes --only /ppe` — the Vercel preview is behind Vercel Authentication and there was no RAM for a local server beside the Muse run; the route spec's purchase-order checks (list named "Purchase order lines", "5 ×" counts) were kept compatible by keeping that outer list.
- Rollback: revert the frontend commit, then backend `404857e`; the two columns can stay (unused) or be dropped (statement in the SQL file header).

## 8x. Five owner asks: name type-ahead, Quick print, bulk selection, full Personnel detail, "Download" wording (Claude, 29 Oct 2026; owner said "release"; Quick print SQL RUN 29 Oct and verified (95 documents unchanged, folders 95→96, 4 columns, 0 copies), backend `7de21f3` then frontend, tagged `release-2026-10-29-3`)

- Name fields (`components/ui-system/patterns/NameTypeahead.tsx`, `nameMatch.ts`): type in the box, the best register match is written in faintly after the caret, Tab takes it and moves on, Enter takes it and stays, ↑/↓ choose. Found by first name, surname in any order, or mine number. `PersonPicker`, `PeoplePicker` and the new `PersonNameInput` (alias `components/shared/PersonInput`) all sit on it, so every existing picker changed at once; 16 plain name boxes were converted (list in the commit). Free-text fields still take a name not on the register; `PersonPicker` puts back text that names nobody. A name already in the box is selected on entry so typing replaces it.
- Quick print (owner chose "keep a PDF print copy"): backend `POST/DELETE /api/documents/{id}/print-copy` (PDF only, by extension and `%PDF` header; refused for a PDF paper or one in the trash; replaced/purged copies leave storage). Quick print folder = `seed_key 'quick-print'`, cannot be deleted. Frontend: print copy panel in the viewer; in Quick print a Print button per paper, "Print copy"/"No print copy" badges, Print in the bulk bar (papers in turn; one without a copy is skipped and named). Print order: print copy, then a PDF/picture as is, then the page's drawing. Needs `backend/supabase_migration_documents_quick_print_2026-10-29.sql` (4 columns + the folder) BEFORE the backend; until then the library says to run that file.
- Bulk selection: shared `useBulkSelection` (ui-system hooks) + the existing `lib/useBulkDelete` + `BulkBar`, wired into 25 registers (safety reports, training, SHEQ inspection, complaints, tasks, requisitions, inventory, availabilities (manual records only), shifts, issues, equipment, breakdowns, services, spares, noticeboard, personnel, drivers; download-only on contractors, compliance register, condition monitoring, job cards). Actions: Download selected (the page's own columns) and Delete selected (each record through the page's own delete; the server's role rules apply per record; deleted rows land in Recently deleted). Already had bulk: documents, maintenance, leaves, overtime, PPE, timesheets, tools. Not done: admin users (risky), competency matrix, dashboards.
- Personnel detail: every register column (empty = "Not recorded"; "Nil/Non/None" = none), plus "Across MyOffice": PPE held, leave days this year, overtime hours this month, certificates. Backend: `GET /api/leaves` and `/api/overtime` accept `?employee_id=` (additive).
- Wording: Download, not Export, on every button, menu, toast and notice (component names unchanged). Measured: 51 visible "Export" vs 29 "Download" for the same action.
- Released in that order: SQL, backend fast-forward (live OpenAPI shows `/api/documents/{doc_id}/print-copy` POST/DELETE and `employee_id` on leaves/overtime), frontend, tag. Rollback: revert the frontend merge, then backend `7de21f3` and `72105a3`; the print-copy columns and the Quick print folder can stay (statements in the SQL header). Not run: `verify-routes` (preview behind Vercel Authentication; no RAM for a local server beside Muse).

## 8y. Batch 1: Tools wording and Add a tool (Muse, 30 Oct 2026; merged to main, pushed and live 30 Oct 2026, tagged release-2026-10-30-1)

First batch of the tools-sets-mining-ppe-budget run (plan audit/tools-sets-mining-ppe-budget-2026-10-30/PLAN.md, prompt MUSE_PROMPT.md). Frontend only; no backend changes, no SQL, no live data touched.

- Wording: every visible Equipment/equipment meaning the portable tools is now Tools/tool: nav tab and stat tile (Tools), Tools register, Tools in use, Add a tool, Edit tool details, toasts (Tool added, Tool updated, Tool archived/restored), eligibility (Tools Alex Moyo can use, Add a tool, 1 tool / 5 tools), empty states (No matching tools, Start your tools register), hints, search (Search tools, results badge Tool), downloads (Tools register, Dallaglio Portable Tools header). Workspace title Tools & Equipment is now Tools (Tools E-System drawer brand, page metadata Dallaglio Portable Tools E-System). Equipment being worked on (machines) is now Machines being worked on. Code identifiers, API paths, table names, storage keys and category values unchanged.
- Buttons: the register toolbar ships with the one button Add a tool (todays form; submit already said Add tool). Add a set and Issue a set arrive with Batch 2.
- 37 files changed (25 app/tools sources, 9 app/tools tests, DestinationSearch comment, docs/TOOLS_WORKSPACE.md, scripts/route-specs/tools.mjs); changed strings listed in the branch diff.
- Gate: tsc clean, eslint 0 errors (1 pre-existing max-lines warning on ToolsForms.tsx), full vitest 343 files / 2456 tests green, production build green, verify-routes --only /tools ALL CHECKS PASSED (49/49), 1440 + 390 renders inspected (0px overflow). docs:check: typedoc 0 errors, ledger/links/css/export/refresh clean; motion-consistency reports 2 problems (nameMatch.ts, NameTypeahead.tsx missing from the external MOTION_INVENTORY.md) that pre-date this batch, both files untouched by it.
- Live check: 30 Oct, fetched live /tools HTML plus its 25 chunk files: Add a tool present in 1 chunk, Add equipment in 0 chunks. New build serving.
- Rollback: revert the frontend merge commit.
- Release note: Tools now says Tools everywhere, with one Add a tool button; sets follow next.

## 8z. Batch 2: tool sets (Muse, 30 Oct 2026; merged to main, pushed and live 30 Oct 2026, tagged release-2026-10-30-2)

Second batch of the tools-sets-mining-ppe-budget run (plan audit/tools-sets-mining-ppe-budget-2026-10-30/PLAN.md, prompt MUSE_PROMPT.md). Sets are entered once as a set type, then issued to several people; each person gets their own numbered physical set (SET-07) with numbered pieces (SET-07/001) that each carry their own condition and status.

- Backend (`6a318de`, tag release-2026-10-30-2): `supabase_migration_tools_workspace_set_types_2026-10-30.sql` ran live with backups and guards — new `tools_workspace_set_types` / `tools_workspace_set_type_lines`, `set_type_id` on equipment, piece columns (`piece_number` unique, condition, status, `set_type_line_id`) on `tools_workspace_set_lines`. New router `tools_workspace_set_types.py` (set-type CRUD, make-in-store, issue-to-several atomic per person, piece edit, set return); old link-a-tool POST now 410 (auth-gated), GET/DELETE retained. Fresh sets are exempt from weekly/monthly/quarterly dues and live under the toolbox cadence; headless type-sets get a head-requirement incident on toolbox checks.
- Frontend (`0357f80`, tag release-2026-10-30-2): Add a set (title, lines table, paste/upload from Excel, store count), Issue a set (multi-pick, per-piece exceptions, counted button, per-person results with View links), Set types view on Sets & checks, drawer piece list with Pieces XLSX/PDF, Set badge in the register, piece-number search hits. Return dialog records per-piece condition/status. New spec `scripts/route-specs/sets.mjs`.
- Gates: tsc clean, eslint 0 errors, production build green, `verify-routes --only /tools` ALL CHECKS PASSED, add-set + set-return renders inspected, full vitest 343 files / 2397 tests passed (2 pool worker-start flakes on a loaded box; both files re-run clean, 68/68). docs:check: typedoc 0 errors, ledger regenerated; motion-consistency still reports the same 2 pre-existing problems on untouched files. Backend: full pytest 2850 passed, pyright baseline 196/196. Live read-only SQL: new tables exist with 0 rows, piece columns present.
- Live check 30 Oct: live /tools HTML plus its 25 chunk files — "Add a set" in 1 chunk (4x), "Issue a set" in 1 chunk (3x), "Paste from Excel" in 1 chunk (2x); live OpenAPI shows the set-type/issue/piece endpoints with the new backend commit `6a318de`; old link POST answers 401 before sign-in (410 after, per backend tests).
- Rollback: revert the frontend merge `0357f80`, then backend `6a318de`; set tables are new/empty so only sets typed after release would be lost (export first).
- Release note: Tools can now Add a set, Issue a set to several people at once, and track every numbered piece; nothing changes for single tools.

## 8. Next bounded item

Every route is migrated (4 Oct 2026; the last ones were `/breakdowns`, `/breakdowns/analytics`, `/quotations`, `/artisan-timesheets` and `/timesheets`). What remains of the layout pass, in order:

1. The geometric overlay audit on the newly migrated routes (`MSYS_NO_PATHCONV=1 node scripts/overlay-audit.mjs --label <name> --only /a,/b`).
2. DONE 4 Oct 2026: a chunked re-run of all 44 route specs passed; the wireframe audit (`docs/wireframes/after-2026-10-04/`) and the linen audit (`docs/linen/after-2026-10-04/`, its fixed page set only, so the routes migrated today are not in it) ran with no contrast, icon-alignment or page-overflow failures (the one "clipped under text spacing" per page is a constant shell element, as before).
3. DONE 4 Oct 2026: the PDF snapshot was regenerated.
4. A real-device or installed-PWA check by a person (not possible from the build machine).
5. DONE 4 Oct 2026: the 45 files nothing imported (the unused shadcn primitives in `components/ui`, the old autocomplete cluster, `PillTabs`, `UnderlineTabs`, `CollapsibleSection`, `RequireAuth`, `components/safety/index.tsx`, `lib/status.ts`, `lib/useEquipment.ts`, the classic design-system index) were deleted with `git rm`, so they are in history if one is ever wanted back. `node scripts/find-orphans.mjs` now lists only three files, all under `app/tools` (the owner's in-progress area). (`SignaturePad`, `PhotoUpload` and `SopFormDialog` have since been rebuilt on `ui-system`.)

## 9a. Batch 3: 2027 PPE budget (Muse, 30 Oct 2026; merged to main, pushed and live 30 Oct 2026, tagged release-2026-10-30-3)

Third batch of the tools-sets-mining-ppe-budget run. PPE gets a Budget tab planning 2027 from real data: the register, the replacement matrix, issue history plus 10 extra people (5 confirmed, 5 provisional). Managers edit; everyone signed in reads.

- Backend (`f1e070b`, tag release-2026-10-30-3): `supabase_migration_ppe_budgets_2026-10-30.sql` ran live with backup and guard — new `ppe_budgets` table (year PK, settings jsonb, updated_by, updated_at), seeded with nothing. New router `ppe_budget.py`: GET returns saved settings (or code defaults) plus `defaults` for Reset and the year's calendar (Mon–Fri minus zim_holidays, weeks counted by Mondays, holiday names); PUT is manager-only, validated (rates ≥ 0, known rules incl. `matrix`, prices ≥ 0, months 1–12), 409 on stale `expected_updated_at` via `app/concurrency.py`.
- Frontend (`1ba7e1b`, tag release-2026-10-30-3): `budgetCalc.ts` (pure, tested: 76+10 people × 21 working days dust masks, boilermaker-only dark goggles, Feb+Aug worksuit, Nov helmet, starter kit in start month then on interval, provisional toggle, buffer rounding, priceless lines flagged, loose type matching, unknown types listed never dropped, gaps, sizes, premature-failure hints, actuals), `BudgetView.tsx` (year switch defaulting next year, Save with unsaved-changes guard, Reset, Download ▾, tiles, five charts, editable allocations table, month grid with sticky first column, starters/gaps/assumptions panels, read-only for non-managers), `budgetDownloads.ts` (XLSX 7 sheets with real SUM formulas, A4-landscape PDF with chart images + grid + assumptions; downloads test reads the formulas back and confirms they equal the screen's totals). New route spec `scripts/route-specs/ppe-budget.mjs`; Budget tab wired into the PPE page.
- Gates: tsc clean, eslint 0 errors, production build green, PPE budget spec 4/4 PASS + render inspected (tiles, charts, allocations all draw), full vitest 346 files / 2474 tests passed (2 pool worker-start flakes on untouched files; both re-run clean, 14/14). docs:check: typedoc 0 errors; motion-consistency still reports the same 2 pre-existing problems on untouched files. Backend: full pytest 2866 passed, pyright baseline 196/196. Live read-only SQL: `ppe_budgets` exists with 0 rows.
- Live check 30 Oct: live /ppe HTML plus its 19 chunk files — "Budget" in 1 chunk (18x), "Dust masks" in 1 chunk, "Download" in 4 chunks; live OpenAPI shows GET+PUT `/api/ppe/budget/{year}` with the new backend commit `f1e070b`; unauth GET answers 401 (sign-in required).
- Note: the older `ppe.mjs` spec still has 2 pre-existing failures (employee picker options only render after typing since the "type the name" NameTypeahead change; untouched by this batch, fails identically without it). Budget coverage lives in `ppe-budget.mjs` instead; ppe.mjs left pristine.
- Rollback: revert the frontend merge `1ba7e1b`, then backend `f1e070b`; `ppe_budgets` holds no live rows yet (only budgets saved after release would be lost — read the row first).
- Release note: PPE has a Budget tab that plans 2027 from your real PPE data; managers type prices and save, everyone can download the Excel and PDF.

## 9b. Batch 4: Mining register slices, account limits UI and Excel importer (Muse, 31 Oct 2026; merged to main, pushed, tagged release-2026-10-30-4)

Fourth batch of the tools-sets-mining-ppe-budget run. Mining gets a department slice of the registers (employees, PPE, order list) plus module limits in Admin and an Excel importer for employees with preview, commit and undo.

- Backend (`af45f7f`, tag release-2026-10-30-4): `supabase_migration_mining_account_2026-10-30.sql` ran live with backup and guard — new `employee_imports` table (snapshot jsonb, row counts, committed_by/at, undo support), `get_user_limits_by_id(user)` + `get_user_limits_me()` RPCs stamped by author. Read-only live check: `employee_imports` exists with 0 rows, backup table 0 rows, the limits function returns null for the nobody fixture. New routers `employee_import.py` (preview/commit/undo/history, server re-validates every row) and module limits on `admin.py`; `scope.py` + `main.py` mount loop enforce department-limited default-deny.
- Frontend (`34b2bff`, tag release-2026-10-30-4): `useDepartmentSwitch` + scope plumbing, Admin limits UI, ImporterDialog (browser parses the workbook, server re-validates), `parseWorkbook`/`importerApi` with unit tests.
- Gates: tsc clean, eslint 0 errors, production build green, full vitest 355 files / 2554 tests passed, docs:check clean (the 2 pre-existing motion-inventory gaps for the Oct-29 type-ahead change were inventoried), Playwright smoke 65/65, route specs all 60 routes green in four quarter runs (fresh fixture token per run; the full single run outgrew the 1h fixture session and was split).
- Route-spec maintenance found while gating (specs lagging product, no product regressions except one): employee pickers now type-then-pick (Oct-29 type-ahead shows recents only until you type); overtime/import Download wording; ppe exact list name; analytics clear + documents re-sort + normalise-retry waits against load flakes; maintenance download asserted as a real event. One real product bug fixed: the document viewer's arrow keys were dead because dialog auto-focus landed in the PrintCopyPanel's hidden file input — `firstDialogField` now skips aria-hidden and programmatically-only fields, with a unit test.
- Live check 31 Oct: backend `/api/version` reports the merge commit `af45f7f`; live OpenAPI shows the import endpoints (preview/commit/history/`{import_id}/undo`) and `/api/admin/users/{user_id}/scope`. Canonical production `https://myofficefrontend.vercel.app` serves real JS chunks (19 per page): `employees/import` + `Mining` on /employees, `ppe/budget` on /ppe, `bulk-normalize` present. (Note: the hashed `*.vercel.app` aliases sit behind Vercel Deployment Protection and return the login shell — use the canonical domain.) Still worth one signed-in look at the employees Import button plus the Mining slice before announcing.
- Rollback: revert the frontend merge `34b2bff`, then backend `af45f7f`; `employee_imports` holds no live rows yet (only imports committed after release would be lost — read the table first).


## 9c. Collapsed sidebar rail repair (Muse, 1 Nov 2026; UNCOMMITTED, no push)

Collapsed 68 px rail was ragged: hidden labels stayed flex items in zero-width boxes, so long names wrapped into invisible columns and pushed rows to 58–184 px (measured: Home 57.9, Personnel 115.2, Tools & Equipment 184, Maintenance 138.1, SHEQ 57.9, All modules 126.6); the retained 10 px gap offset every icon 5 px left of centre; double chrome (aside border-r + inner bordered panel + p-2) left ~34 px rows; brand/search/chevron ran 32/28/28 px on different axes.

- Shared-source fix (`components/ui-system/shell/Nav.tsx`): collapsed `NavItem`/`NavSpotlight` set `gap-0` + `justify-center` and render the label wrapper `hidden` (was `max-w-0 opacity-0` with `flex-1` kept), so hidden labels contribute neither height nor spacing. Accessible name moves to `aria-label` on the control; tooltip unchanged; expanded rows, hints, badges, trailing actions untouched.
- Rail framing (`components/ui-system/shell/Frame.tsx`, desktop collapsed only): inner nav drops to `border-0 bg-transparent` (outer aside divider retained), scroll padding to `px-1 py-1` (4 px focus-ring room, 4 px item gap); search/expand controls to 40 px squares; `ShellBrand` compact mark to a centred 40 px box (was `-ml-1`, 2.5 px off-axis). Drawer, strip, expanded sidebar, Documents temp-collapse semantics, favourites/search/permissions/persistence untouched.
- Verified: all rail rows 40 px, icon offset 0 px, labels 0×0, header boxes 40 px on one axis (33.5 vs rail centre 34, within 1 px), no page overflow — MyOffice `/documents` and Tools `/tools` alike; focus ring visible and unclipped; tooltip on hover/focus; collapse/expand; expanded sidebar byte-identical classes. Unit: `Nav.test.tsx` +4 collapsed tests (failed 3 before the fix, 10/10 after); `ShellSidebar` 9/9; new `e2e/visual.spec.ts` `sidebar-rail` geometry test passes and saves its still (pixel baseline needs the sanctioned ubuntu workflow — not triggered). Route specs `/documents` and `/tools` ALL PASS; `verify-shell-parity` rail section passes (68/68, tooltip, keyboard).
- Pre-existing, not this batch: parity still fails `brandLabel` element-existence, four tooltip-style comparisons (Tools skins differ), two safe-area checks, plus `verify-shell`'s `single light appearance` (= now Sage, script says light) and `Feedback visible in top bar` (feedback lives bottom-right) — all reproduce on routes/code this batch does not touch; expanded DOM is class-identical to base by construction (`false` branches). `verify-shell`'s search-fill step cannot run on `/documents` (field correctly hidden on the rail).
- Docs: `components/ui-system/README.md` gains the collapsed-rail contract and the Sage-light/Mono-dark-trial correction (was "one appearance"); the sidebar motion note now matches the implementation (labels leave layout at once). `e2e/visual.spec.ts` header comment corrected the same way.

## 9d. Designations: Clerk listed, register-held roles merged, scoped manual entry (Muse, 1 Nov 2026; UNCOMMITTED, no push)

Owner report: "Clerk" did not appear on the Designation dropdown. Root cause: `DESIGNATION_ORDER` in `lib/employeeCatalog.ts` (the dropdown's single source of truth) had no Clerk and no office roles at all, and the form offered no way to type a designation outside the catalogue.

- Catalogue: added `Clerk` (no implied section — a clerk's section stays per-person; `sectionImpliedNotice('Clerk', …)` stays null as the roster tests require). Backend accepts free-text designations (min_length=1), so no server change.
- `designationSelectOptions(current, onRoster = [])`: merges every other designation already held on the register (normalised, deduped, sorted) after the catalogue, keeping the legacy-current fallback. The employees filter already did this via `designationFilterOptions`; the form now matches.
- Manual entry: the Designation combobox sets `allowCustomValue` on scoped accounts only (Projects-scoped accounts like Chibi's and the owner's — `!!scope` from `useAuth`). Typed values join the list at once through a session `customDesignations` set (plain option, never the legacy label) and rejoin on the next load through the saved record. Unlimited accounts keep the strict catalogue. Custom entries save with the account's pinned section (`saveEmployee` stamps scope).
- Verified: failing-first unit tests (Clerk missing, extras unmerged — 2 failed before, all pass after); 8 suites / 80 tests green (`employeeCatalog`, roster, `useEmployeesData`, both exporters, `calcNormalizeRoster`, `NormalizeRosterDialog`, `EmployeeDetail`); `tsc` clean, `eslint` 0 errors. Rendered on a scoped Projects fixture: Clerk listed, roster-held Welder listed, `Use "Stores Clerk"` row commits cleanly, saved payload `{designation: "Stores Clerk", section: "Projects"}`, and after reload the saved value is re-offered in the list (`customReoffered: true`, no page errors). Screenshots in `node_modules/.cache/mo-audit/shots-designations/`.
- Not this batch: the `/employees` route spec reports `empty state: "No employees yet"` failing under the harness, but a direct replication with the fix in tree shows the copy present — the empty-state title derives from scope/department view, which this change does not touch; recorded as harness timing, to be watched.

## 9. Pending product decisions

**Design-system consolidation (owner's instruction on 4 Oct 2026: one design system for the whole software), done:**
- The legacy system is deleted: `components/shared/design-system/` (tokens, `${t.*}` classes, Classic/Dallaglio, its icons, confirm, charts), `components/shared/theme.tsx`, `components/ui/` (shadcn leftovers), `AuthMenu.tsx`, the unused `ShiftTimeRangeField`, the legacy providers, and about 600 lines of legacy rules in `app/globals.css` (including unlayered `:focus-visible`, scrollbar and body-size rules that were overriding the system's own). `globals.css` is now Tailwind, the three `ui-system/foundations` files, the body typeface, `font-mono`/`font-heading` and native option colours.
- Rebuilt on `ui-system`: sign-in, set-password and callback pages, the access gate, the account/2FA dialogs and the 2FA prompt (`components/app-shell/auth/`), `SignaturePad`, `PhotoUpload`, `PredictiveInput`, the SOP form's typeahead. Module accents/growth figures removed from the module list (categories are told apart by name and glyph).
- Tokens only the Tools workspace read (`--mo-paper`, `--mo-amber`, `--mo-radius-pill`, `--mo-shadow-*`) moved into `ui-system/foundations/tokens.css`; Tools imports icons and appearance from `ui-system`.
- `bg-brand-500` (one use, compressors dialogs, file untouched) now resolves to the action colour.
- Verified: tsc clean, eslint 0 errors, 892 unit tests, docs check, production build, every route spec (the sop-library spec's label queries updated), login and set-password screenshots at 1440 and 390.
- **Open decision:** `/tools` still has its own component layer (`ToolsUI`, `AnimatedSelect`, `ToolsDateInput`, `ToolsDialog`, the 125 KB `tools.module.css`, about 2,500 lines). It shares the token layer and glyphs. Owner decision, 5 Oct 2026: not yet. 9 Oct: its 89 buttons, dialogs, selects and tooltips moved onto the shared components. 10 Oct: the owner approved finishing the move.

**Dependencies (5 Oct 2026):** `npm audit fix` cleared 10 of the 15 advisories that already failed `main`'s CI (including the one critical) and `eslint-config-next` moved to 16.3.8 to match Next. The remaining 5 are one advisory, `braces` (via `eslint-config-next` -> `fast-glob` -> `micromatch`), which has no patched release; it is lint tooling and never ships. CI's audit step now checks production dependencies only (`npm audit --omit=dev --audit-level=high`, 0 vulnerabilities); remove `--omit=dev` once `braces` is patched.

**After going live (5 Oct 2026):** the live Overtime page showed "could not be loaded" for an HTTP 500 (`[Errno 11] Resource temporarily unavailable`, a backend stall) because the page's "still loading" test (`isTransientStatus`) did not count 500 while the retry rule did; they now agree (any 5xx except 501/505, 408, 429, no answer) and a unit test compares them for every status. Tools sign-in and sign-up now retry a request that never arrived or got a 503 (2 s, 4 s, 8 s) before saying the server could not be reached. The backend answered slowly or not at all for a few minutes after the Render deploy and recovered by itself; if it recurs, check Render's logs for the Errno 11 (the backend reads pages through a thread pool).

**Loading, everywhere (owner, 5 Oct 2026: "keep loading until records appear, for all pages"), done:**
- Overtime and Personnel had their own 20 s client timeout that raised a plain error, so a slow service showed "taking too long" at once; the timeout is now a transient 408 (`timeoutError`), so those pages keep loading. Every other read that kept its own state now waits out a slow or waking service with `retryTransient` (`lib/transientRetry.ts`): competency, training, SHEQ dashboard, PPE matrix, task comments, availability prefill, artisan timesheet reads, the employee/equipment/spares/lookup pickers, `useModuleData` (compliance register, job cards), and the home figures and bell alerts (capped at 90 s, they are secondary). Compressors still has its own per-section reads (page left alone by the owner's instruction).
- `/tools` overview: it waited for four sources and each retried without a timeout, so one slow or hung request kept the whole overview on "Loading overview". It now opens as soon as the equipment has answered; the movements and needs-attention panels (and that figure) show their own loading, each request gives up after 45 s and retries, and errors show per panel. Spec `ToolsHomepage.test.tsx` covers it.
- The sheq route spec's fixture dates are local, not UTC (it failed in the first hours after local midnight).

**Decided by the owner on 4 Oct 2026 (later), and done:**
- `/quotations` and `/inventory` stay as they are (the browser-only generator; the browser-local inventory with its notice).
- `/timesheets` roster: PP288 is no longer excluded in code; everyone is on the roster by employment type like everyone else (hide or add a person by hand still works).
- Loading: a read that fails because the service is slow, waking up or unreachable (408, 429, 500, 502, 503, 504, a lost connection) is retried quietly with a growing delay (1, 2, 4, 8 s, then every 15 s) and the page keeps loading until records appear; a refusal, a not-found, a bad request or a malformed answer is still reported at once. This applies to every list and resource read (`lib/useApiList.ts`, `lib/useApiResource.ts`, the breakdown analytics) and the retrying notice shows the service's last answer. `/timesheets` already did this in its own reads. The route-spec harness now injects a 404 for "failed load" because a 500 is waited out.
- `/artisan-timesheets`: the saved list asks the backend for a summary (`GET /api/artisan-timesheets?summary=true`: no daily rows, no signatures; every page is read) and a timesheet is fetched in full only when opened. 2 new backend tests.
- `/leaves` (owner left it to me; backend, not deployed): deleting a leave request is manager-only, and changing a request that has already been approved or rejected (editing it, or reopening it to pending) is manager-only; a pending request can still be amended by anyone signed in. 3 new backend tests.
- `/compressors`: left alone for now; to be dealt with separately ("Mark as done" and the running meter, item 5 below).
- Overtime weekly roster: the title exclusions (manager, trainee, foreman, hoist driver) and the named exclusions stay, because those titles are not paid overtime. `/compressors` stays as it is, including "Mark as done" setting the running hours to the service interval.
- Spares bulk import (backend): left alone for now; the owner still has to check live stock after earlier "update" imports.
- Approvals use signatures. Maintenance: the artisan and foreman sign-offs are drawn, uploaded or saved signatures (`SignOffField`, stored as an image in `artisan_sign` / `foreman_sign`; an earlier typed name is shown as text until replaced). Services: each approval stage is signed through the signature step (`ApprovalGate`); the signer's name is recorded from their account. The signature image of a service stage is kept in a new `services.stage_signatures` jsonb column (backend `supabase_migration_services_stage_signatures.sql`, authorised by the owner 4 Oct 2026; applied to the live database on 4 Oct 2026 through the Supabase connection, one `ALTER TABLE` and nothing else; the column reads back as `{}` on every existing record; the repo's own tracker table `schema_migrations` does not exist on the live database, so it was not recorded there). The register list leaves the images out; `GET /api/services/{id}/signatures` and `PUT /api/services/{id}/signatures/{stage}` read and keep them (6 new backend tests). `SignatureField` moved to `components/shared`. `ApprovalGate` keeps the signature step mounted while an approval applies, so a refused approval leaves the signature as drawn.
- The shell's quick-actions code is kept for later use (not removed).
- Sidebar text is black (`text-ink`) instead of grey; the top bar matches the Tools top bar (lines above and below, shadow, blur, 60px).
- Employee offences stay out of the employee detail view (they are held on the record and edited in the form only), as it already was.

**Still open:**

1. `/inventory`: DONE 9 Oct 2026, its own table (`inventory_items`); a browser's old local items move up once.
2. `/quotations`: decided to keep (see above).
3. `REPORT_TARGETS` in `lib/engineeringReport.ts`: owner to supply real targets.
4. `/sheq` safety score: owner said to leave the SHEQ page alone; no decision needed now.
5. `/compressors` "Mark as done": decided to keep as is (see above).
6. DECIDED 4 Oct 2026: `/av` redirects to `/availabilities`; `/availability` is kept and linked as "Availability Overview"; `/leave-management` (a demo prototype with sample data) redirects to `/leaves`; `/leaves` stays; `/employees-preview` is retired once `/employees` is rebuilt. DONE (branches `fix/availability-no-data-defaults` in both repos, merged and live): for equipment with no availability record the backend now returns `null` for availability, MTBF and MTTR instead of the defaults (100%, 100 h, 4 h), and `/availability` shows "No data" for them (no progress bar, left out of the department averages, "No data" in the Download as well). Equipment that has a record is unchanged. Deploy the backend first or together: the page already copes with both.

7. `/spares/import` DEFECT FIXED (backend repo, merged to `main` and deployed 5 Oct 2026): the bulk import's "Update existing" mode wrote every model default (stock on hand 0, min 1, max 5, priority medium, no supplier or location) over each existing part, because the update used the whole validated model. The backend now updates only the fields the client sent (`exclude_unset`, `backend/app/routers/spares.py`, 2 new tests in `tests/test_spares_bulk_create.py`) and the page sends only what the file says. Any earlier import in update mode may have reset stock on hand. Read-only check of the live database on 5 Oct 2026 (the owner asked for my judgment): 3,788 of 3,807 spares are at the default pattern (stock 0, min 1, max 5, medium, no supplier, no location); 3,259 were created on 20 May and about 3,330 of them were updated in one run on 21 May between 00:20 and 00:34 UTC, and the 460 created on 21 May are also at defaults. That fits the bug, but the 21 May rows created fresh also have defaults, so stock was probably never entered through the import files and nothing can be proved lost from the database alone; there is nothing in it to restore from. If anyone remembers stock quantities being on the register before 21 May, restore from a Supabase backup taken before 00:20 UTC that day (Supabase dashboard, Database, Backups) into a scratch copy and compare; otherwise enter stock on hand (issuing now depends on it: with nearly every spare at 0, issuing will report shortfalls until quantities are entered).

8. DECIDED 5 Oct 2026 (owner: yes) and BUILT and LIVE (branch `feature/shared-lists-and-stock`, merged): issuing stock takes it off the spare's `current_quantity` by stock code (`backend/app/stock_levels.py`; a read-only check of the live database found no trigger that already does it, so it is not applied twice); never below zero, a shortfall and an unknown code are reported as warnings and the issue is still recorded; deleting an issue puts the stock back; editing the items moves only the difference; the issue summary now reads every page (it was cut at 1000 rows). Existing issues (75 on 5 Oct) are not retro-applied. The Spares picker refreshes its quantities after an issue. Background: `/issues`: recording a stock issue does not reduce the spare's quantity (neither the page nor the issues router touches `spares.current_quantity`; a database trigger cannot be ruled out from the code). The page now says it is a record only. Decide whether issuing should decrement stock. Also the server's issue summary counts at most 1000 rows (an unbounded select), so the "Total records" tile is wrong beyond that.

9. `/leaves` authorisation: decided and done (see above).

10. `/timesheets` roster and retry: decided and done (see above).
11. `/artisan-timesheets` saved list: summary mode done (see above).
12. DECIDED 5 Oct 2026 (owner: save to Supabase) and BUILT and LIVE (merged; tables `ppe_order_list` and `saved_quotations` exist): the PPE order list (`/api/ppe-order-list`, table `ppe_order_list`) and saved quotations (`/api/quotations`, table `saved_quotations`) are kept on the server and shared by everyone who signs in; what a browser held before is moved up once and then removed from the browser; a quotation can be deleted by whoever saved it or a manager. The quotation being typed and the company details stay in the browser. CORRECTED 25 Oct 2026 (read-only live check): both tables exist live (`ppe_order_list` 9 rows, `saved_quotations` 0 rows) — the earlier note that the file was not applied was stale.
13. `/ppe` DEFECT FIXED (6 Oct 2026): issuing from the order list saved the new record but left the item that was due `active` and overdue, so the employee's card still showed it as due and compliance counted it. The old record is now marked `returned` when its replacement is issued from the order list (a failure to do so is reported, the issue itself stands); a plain "Issue PPE" is unchanged. Route spec `/ppe` covers it.
    CORRECTED 20 Oct 2026 (owner): the 6 Oct fix marked the old record `returned`, which is wrong for PPE: an item that has worn out or reached its expiry is kept by the person, nothing is handed back, and it applied to items that were not yet due as well. Issuing from the order list now UPDATES the record the entry pointed at, in place: new issue date, expiry counted from it by the matrix, status `active` so it reads "In date" again, size and item as issued; its notes, issued-by and location are carried into the form so they are not blanked. Due and not-yet-due items are treated the same. It is only done when the record is still active and is for the same person and kind of PPE; otherwise it is a plain new issue (nothing is ever set to `returned` by this flow). `renewalTarget` in `ppeLogic.ts` decides it; unit tests and the `/ppe` route spec cover it. The previous issue date and expiry are overwritten on the record itself; the old values are kept only in the server audit log (writes to ppe_records are audited by app/audit.py, once the audit_log table exists: check /api/health shows audit ok). A plain "Issue PPE" is unchanged.
14. BUILT AND PUSHED 7 Oct 2026 (backend `213b3d3`, frontend the commit after `9189ada`): (a) `/ppe` order list: the "Purchase order lines" summary starts collapsed, opens on request (`OrderListView.tsx`, route spec). (b) `/tools` Employees tab rebuilt as eligibility "By person" and "By equipment": each heading opens to a short list with a searchable add (type, Tab or Enter) and a two-step remove; an "Authorised by" field (remembered in the browser, defaults to the latest authoriser) is sent as `authorized_by` on each approval (`ToolsEligibility.tsx`, `ToolsPeople.tsx`, `buildEligibility` in `toolEligibility.ts`). While the approvals are loading or failed, counts read "Approvals unknown" with a retry, never 0. (c) Issue and transfer of equipment with an overdue inspection can now go ahead: tick "Go ahead anyway" and give a reason (5+ characters); backend `MovementInput`/`IssueInput` take `override_due_checks` and `override_reason`, the reason is written into the history entry, and a viewer still cannot (403). The Issue form's Employee field lists every eligible person, not just 8. (d) Data (live, done by the owner's request): the 752 bulk-granted approvals now say authorised by Edson Mavhondo (they said the signed-in administrator). Deploy backend first; each side tolerates the other being old (unknown fields are ignored, the override then simply does not apply).
15. BUILT 7 Oct 2026 (second batch, same state as item 14): `/tools` Equipment opens as a list (only an explicit choice of the grid is remembered, `viewChosen` in the saved preferences); the Overview leads with large stat tiles, needs-attention and the workspace shortcuts, and Recent movements fold away (closed by default, remembered in this browser, open and unmissable if the history failed to load); a visible Download button on the register and a rebuilt export (`toolsExports.ts`): Excel with a title band, frozen header, filter, stripes, status colours and print setup (Cambria over Calibri), Word with a repeating header row and page numbers, PDF with a Times title over a Helvetica table and "Page x of y". The Issue form's Employee field is now `ToolsEmployeePicker.tsx`: everyone eligible for the chosen tool is listed under the search box with job title and number (type to narrow; Enter or Tab takes the top match). Account access is one aligned table (Person, Access, Department, Gate-pass signing, Action) that becomes labelled cards when narrow, with Apply live only when something changed. Also fixed: the Overview's animated stat numbers were 11 px because a label rule matched their spans. STILL OPEN: the 31 demo tools (25 are marked "Example record for the Tools workspace pilot", the rest are 19 and 23 Sept test imports and junk such as `def2333` and `type`) and the 16 `DEMO-*` employees are still in the live Tools tables. The owner asked for them to be removed; a direct delete was refused by the tool permission layer and was not worked around. The database keeps audit history with restrict foreign keys, so a delete has to remove their `tools_workspace_history` and `tools_workspace_changes` rows first (52 and 50 rows, the competencies cascade), and the 40 PUG tools are unaffected.
16. BUILT 7 Oct 2026 and PUSHED (third batch; frontend `9cf97f0`): (a) `/tools` Compliance is no longer one long page. It has a summary strip and four sections: Inspections (a table, overdue equipment first, a Record check button per row that opens the form for that equipment), Incidents (open incidents with a Close investigation button), Approvals (approval cover: equipment nobody is eligible for and approvals expiring within 30 days, with a link to Employees) and Record (the four forms for managers); the per-person-and-tool competency list that printed hundreds of rows is gone because Employees now shows it (`ToolsComplianceViews.tsx`, `ToolsCompliance.tsx`). (b) The eligible-employees list in a tool's details sits above the specifications, uses the person icon instead of initials (also in the Issue form picker and on Account access) and gives an issuer an Issue button on each name that opens the Issue form for that tool and person. (c) Employees can be deactivated and reactivated (backend `PATCH /api/tools-workspace/employees/{id}` with `active`; refused while they hold equipment; nothing is deleted); inactive people are hidden by default behind a Show inactive toggle and are never counted as eligible. (d) Demo data: the 13 Engineering demo tools are archived; the 15 in Mining, Mine Technical Services and Shared Services still need an administrator sign-in, and MTS-TL-003, 005 and 006 are issued to demo people so must be received first; the 16 `DEMO-*` employees wait for the deactivate endpoint to be deployed.
17. BUILT 17 Oct 2026, NOT COMMITTED (prompt [`TOOLS_LIEU_PROMPT_2026-10.md`](./TOOLS_LIEU_PROMPT_2026-10.md), units T1–T4/O1–O2; awaiting the owner's commit word): (a) `/tools` issue surfaces: tools that cannot be issued are greyed out with the reason, and naming one previews how to unblock it; blockers resolve inline — Receive/Transfer for custody, Record check / Record repair over the issue flow without losing it — in both the single and bulk issue forms; backend `commands` refuses `not_working`/fault issues. (b) Suggest fields are the shared `Combobox` (Tab/Enter commits, empty-Tab safe). (c) Mouse-scroll probe (`tmp/scroll-probe.mjs`): no stuck scroll found, page lock behind modals verified correct — no change made. (d) Unknown mine numbers are a real NULL: `EmployeeInput.employee_number` optional, `PATCH` add/change/clear, import preview/commit accept numberless staff; frontend shows "Not recorded" (migration `supabase_migration_tools_workspace_employee_number_nullable.sql`, written, NOT run). (e) Overtime "Taken in lieu" is now "To be taken as leave"; `POST /api/overtime/{id}/take-as-leave` (approved + lieu, idempotent, manager-only) writes an approved linked `leave_type="lieu"` leave, and the detail offers Mark as leave taken with a taken badge (migration `supabase_migration_leaves_overtime_link.sql`, written, NOT run). (f) Transferred lieu leaves skip timesheet projection (`isTransferredLieuLeave`); manual lieu and the OT premium merge untouched. Verified: tsc, eslint, unit suites (tools 188, overtime 67, timesheets 261, merge 17; backend routers 116), production build, route specs `/tools,/overtime,/leaves,/timesheets` ALL CHECKS PASSED, axe 3 passed, renders at 1440 and 390 inspected (`tmp/shots-390/`, route shots). Other session's `Dialog.tsx`/`gestures.ts` edits and `app/timesheets - Copy/` untouched. DEPLOYED 17 Oct 2026 in that order, all verified: backend `2e23838` pushed, CI green, Render live per `/api/version`; both migrations applied to `geomlsxphwaxpaloweky` via `scripts/apply_migration.py` and re-checked (overtime_id column + unique index present, employee_number nullable, row counts unchanged); frontend `ae71b52` + ledger `f7526fb` pushed, CI green (176 files / 1364 tests, smoke 62/62 after realignment, browser quality 4/4), Vercel production verified by serving a new-build marker. Notes: (a) frontend CI had been red since 15 Oct (committed ledger was stale, generated from a dirty tree with a phantom `/timesheets - Copy` row) — clean regen fixed it; local `docs:check` still fails on that untracked folder, which CI never sees. (b) Smoke's 3 Tools checks were stale since committed `0c1ca19` (Open settings / Open filter buttons gone) — realigned to Settings, Grid view, Filters popover; no product change. (c) `e2e/visual/` had no committed baselines so the visual step always skipped — seeded by the baseline workflow as `36c322e`; future UI changes are now gated for real. (d) Excluded from both commits and left in the worktree: the parallel session's `home-preview/` route + spec, `timesheets - Copy/`, Nav/gestures/employeeCatalog/package edits, Nav test, 4 docs (all still dirty; another session was writing mid-deploy). (e) Compressor migrations (`compressor_service_milestones`, `compressors_equipment_link`) APPLIED 17 Oct 2026 via `scripts/apply_migration.py` — live was already in their end state (12 linked zero-hour rows, 6-rung ladder), so every step was a verified no-op; post-checks identical. CORRECTED 25 Oct 2026 (read-only live check): the `competency_required` column exists on `tools_workspace_equipment` — the file's content is applied. The `schema_migrations` tracker table is still absent on live, so nothing was recorded there.

18. BUILT 19-20 Oct 2026, MERGED to main 20 Oct 2026 as `a29db4a` (PR #19, CI green; branch `forms-polish-2026-10` commits `6ad2465` + handoff `40b2a0d` + main-merge `3104b8b` + ledger `a1a1f3e` + baselines `2f7460d` + handoff `8c16577`; audit `audit/form-audit-2026-10-19/`, run docs under `muse/`): the forms behaviour-polish run. All 19 audit findings verified, fixed or deliberately dispositioned (map in `muse/IMPLEMENTATION-PLAN.md`; decisions D2-D34 in `muse/DECISIONS.md`). Shared-component fixes so every form inherits: dirty-guard asks before closing (was: Escape closed 49/49, no ask), focus moves to the first invalid field on failed submit (was: 0/57), SuggestField error wiring (sop 4/4, was 4/1), Tools double-submit guard (1 POST, was 2), server 422 field labels ("Name: ..."), timesheet expected_updated_at + verbatim 409s, upload size/type guards, number-input editing, linked error messages, checkbox 44px rows, required-cue alignment, auth fixes (no login length minimum, Show/Hide x3, set-password catch), employee email check. Verified: tsc clean, eslint 0 errors (11 pre-existing warnings in untouched files), vitest 227 files / 1698 tests pass, docs:check green, production build passes, touched-route specs ALL PASS, staged before/after probe green, final shots reviewed. Full route suite: /maintenance, /overtime, /training fail only under load (pass in isolation); `/` home-search failure is a PRE-EXISTING timing race (proven on pristine HEAD: search files byte-identical, outcome flips on same server+code; Escape-to-clear vs un-reopened popover) — not fixed, out of scope, logged with recommendation in `muse/OWNER-ATTENTION.md` 8b. Backend untouched. Other session's 4 timesheets files (NEC period-month) preserved and verified working. Completion report: `muse/COMPLETION-REPORT.md`; per-batch reversible patches: `muse/patches/01-13`.

19. BUILT 20 Oct 2026, MERGED to main 20 Oct 2026 (frontend PR #19 as `a29db4a`, backend PR #9 as `c68e306` and live on Render; backend commits `d9a7c1b` + certifi bump `ece599e`): the owner-asked recommendations from `muse/OWNER-ATTENTION.md`. (1b) Tools refuses numberless duplicates by (name, department) with 409 on create + import commit — option (b), because (a) would undo the deliberate nullable-number feature (D35); PATCH-clear deliberately unguarded. (2) expected_updated_at honored + restamp on employees/spares/requisitions/stock_issues, clients send it (issues backend-only, no UI edit); `supabase_migration_updated_at_guards.sql` APPLIED 20 Oct 2026 via `scripts/apply_migration.py` with the owner's word (HTTP 201) and re-checked live (both columns + triggers present). (3) Timesheet bulk saves send per-row expectations; 409 rows skip with a reload message while the rest save; undo intentionally unsent. (4) Employee email server check (blank OK, else client regex, 422). (6) ToolsDialog dirty guard (derived dirt, no busy prop). (8b) Home-search race fixed (non-empty input claims focus) and `/` spec green 3/3 (asserts popover open; fixed its relative goto, which Playwright never supported). (5) DONE: owner confirmed the Supabase password minimum is 6 — client minimums already match. Verified: backend pytest 2182 passed; tsc clean; eslint 0 errors, 0 new warnings; full vitest green; build passes; route specs `/ /tools /timesheets /employees /spares /requisitions /issues` all pass. Decisions D35-D38; owner list updated with DONE markers. Merge CI fixes (all pre-existing, none from this run): certifi 2026.10.19 for the backend pip-audit gate (fresh advisory), ledger regen after merging main (timesheets count 19), home visual baseline regen via the sanctioned workflow — the 17 Oct baseline predates the 19 Oct home search box, and main was red for the same reason since 19 Oct.

## 10. Preserve

The other repo's pre-existing edit; Tools polish edits; the no-caching rules in `PWA_UPDATES.md`; (the old never-auto-refresh rule was superseded by owner-approved batch B2, 27 Oct 2026 — see §8o);
the failure-state patterns; the owner's constraints in section 1.

## 2026-11-02 overtime release

Owner authorised commit/push to main. Release isolated from unfinished Mining/PPE work in clean worktrees. Backend main 7e75d9e has green CI; owner confirmed /api/version serves that exact commit after an initial 503 cleared on retry. Backend exact-release suite: 2932 passed, 93.09% coverage; dependency audit clean after dnspython 2.9.0 security update.

Frontend exact-release checks: TypeScript, targeted lint, documentation contracts, production build (68 static routes), 29 focused picker/bulk tests, 3 budget-route tests, and 2 production-browser overtime scenarios at 1440/390 passed. The source working tree's broader 2638-test run is separate evidence, not an exact-release full-suite result. Existing Linux main CI filename failure was corrected by splitting both path separators in the budget workbook response; no calculations changed. Frontend CI and Vercel production status must be checked against the release commit after push.

Bulk overtime now distinguishes confirmed success, explicit refusal, and uncertain outcomes without replaying writes. Tab/Enter can select consecutive names while keeping Employees search focused; empty Tab advances. No SQL or live records changed. Existing dirty worktrees remain preserved.

## 2026-11-02 training employee-link + bulk entry (pushed; migration applied)

Employee-linked Training records and bulk certification entry (brief + owner answers: minimal field set, date-keyed duplicate block, leave-plus-exact-link backfill). Trade evidence: Fitter Class 1 is a plain register `designation`, section Mechanical. Fitter/TechEdge names are examples only.
- Backend + frontend branches `feature/training-employee-bulk-20261102` pushed (new branches, no deploy): backend `e0ff0e9`, frontend `4da07eb`. Only training files, staged by path. `POST /api/training/bulk`, at-training snapshots, per-item scope, group evidence kept apart from certificates. The backend push went from an isolated worktree off public `origin/main` so the checkout's three unpublished rainsuit/toolsets commits were not published; Tools/PPE files untouched throughout.
- Follow-up this session: bulk save 405 diagnosed as production running pre-feature backend (route absent; verified by code, no prod reads) — bulk form now says so explicitly; "Does not expire" option added (nullable expiry, review-only migration `supabase_migration_training_optional_expiry.sql`, NOT run); single dialog resolves the live register row for any typed/picked ID and shows Trade · Section · Department · national ID (display-only, never stored/exported).
- Gates: backend focused 42, full backend 2968 passed exit 0; frontend tsc/eslint clean, training vitest 21, `/training` spec 50/50 incl. bulk + no-expiry + autofill at desktop and 390px, docs:check green, production build 68/68. Full frontend suite 362/366 files (2664/2669); the 4 failing files (PPE/overtime/pachedu, no training imports) pass on re-run — load flakes under the shared tree.
- Migration `supabase_migration_training_employee_link.sql` APPLIED to production project `geomlsxphwaxpaloweky` per explicit owner order (HTTP 201; live column check confirms all seven columns). Other session SQL files not run.
- Owner actions: deploy the backend branch (bulk cannot work until then), then run the optional-expiry migration; review branches / open PRs (not created); production smoke of one exact-ID save + one two-person bulk + retry. This entry itself is uncommitted.

## 23. Tool Sets + Rainsuit — 2 Nov 2026 (released to main, SQL pending owner)

Implements the `docs/handoffs/mining-tools-rainsuit-2026-11-02/` brief (START_HERE +
REQUIREMENTS + SOURCE_MAP + VERIFICATION_AND_DELIVERY, plus SPEC.md and
IMPORT_PREVIEW.md written this run). Owner answers locked upfront: planned allocation
(empty Issue Log — nothing historically issued), rainsuit rows are size requirements
(not issues), inspections reuse the quarterly rhythm. Backend branch
`feature/tool-sets-rainsuit-20261102` (from `fix/overtime-list-payload`); frontend
branch `feature/tool-sets-rainsuit-20261102` (from `fix/ui-consistency-remediation`).
No pushes, no SQL run, no live reads/writes (egress quota respected throughout).

### Workbook evidence (local reads only)
- SET-228: 135 lines, quantities sum to 227 (computed, matches printed total);
  advertised 228 vs printed 227 gap stated in source, never adjusted; duplicate
  flexible extension bar rows 86/94 retained as printed; Issue Log 100 blank
  template rows, zero complete/partial — planned allocation. Physical count before
  first issue is a source-stated precondition.
- Raincoat: 24 Engineering rows, 30/10/2026, qty 1; S=1 M=0 L=7 XL=4 XXL=10 XXXL=2
  (matches cached COUNTIF); title is REQUIREMENTS; handwriting/verify flags kept
  verbatim; Togara vs Tongogara treated as different people until confirmed.

### Backend (batches 1–5, all committed on the feature branch)
- `app/tool_set228_workbook.py` + tests (6/6): overview/contents/log parse,
  228-vs-227 and duplicate kept visible, surname-only recipient reconciliation
  (exact match; ambiguous/unmatched quarantined, never fuzzy-merged).
- `app/rainsuit_workbook.py` + tests (7/7): requirements parse (TOTAL footer
  excluded — caught by real-file verification), canonical S–XXXL mapping with
  source preserved, unknown never coerced, token-match reconciliation.
- `app/tool_set228_seed.py` + generated `supabase_seed_set_228_2026-11-02.sql`
  (135 lines, guarded on title, deterministic IDs); `app/rainsuit_seed.py` +
  generated `supabase_seed_ppe_requirements_raincoat_2026-11-02.sql` (24 rows,
  mine numbers NULL until owner links them).
- `GET /api/ppe/requirements` in `app/routers/ppe.py` + tests (2/2): department
  scope like the register; fulfilment derived from active rainsuit records only;
  unmatched rows visible, never fulfilled. New migration
  `supabase_migration_ppe_requirements_2026-11-02.sql` (OWNER RUNS).
- Gates: full backend suite **2996 passed**, coverage 92.78% (≥90 gate);
  pyright 0 errors on all touched files (repo baseline over-limit is pre-existing);
  `git diff --check` clean. New endpoint needs the requirements table: existing
  workflows unaffected (additive route/table), Rainsuit tab degrades to its error
  state until the owner runs the migration.

### Frontend (Rainsuit tab, set exports + download wiring)
- `calcRainsuit.ts` + tests (6/6), `RainsuitView.tsx` + tests (register table,
  L:7/XL:4/XXL:10/XXXL:2/S:1 strip, Fulfilled/Outstanding/Unmatched badges,
  register + size-summary downloads), `PPERequirement` type, `usePPERequirements`
  (quiet unless the Engineering tab shows). New "Rainsuit" tab on `/ppe`
  (Engineering only; Mining view makes no new request).
- `setExportTables.ts` + tests: definition, allocation register, printable
  checklist (write-in columns + sign-off row), unresolved-findings builders;
  exporter integration test proves four non-empty xlsx through real `exportTable`.
- Wiring: per-type Definition download in `SetTypesView` (via `getLines`),
  Checklist download in `SetPiecesSection` (grouped from pieces), both tested
  (`setDownloads.test.tsx` 3/3).
- Rendered: new `ppe-rainsuit.mjs` (tab, summary, badges, filters, download
  capture) + `sets.mjs` additions (definition download, checklist button);
  `verify-routes --only /ppe` ALL CHECKS PASSED (5 entries incl. Mining
  regression); `--only /tools` ALL CHECKS PASSED. Screenshots inspected:
  `ppe-rainsuit-register@1440.png` and `@390.png` (no overflow; filters stack).
- Verified files: `rainsuit-register.xlsx` (filtered L scope reconciles),
  `set-definition.xlsx` (real UI path), and all four set workbooks (titles,
  totals, frozen panes, autofilters, checklist sign-off row).
- Gates: `tsc` clean, `eslint` clean on touched files, `npm run build` green,
  `docs:check` green (ledger regen: /ppe 12→14, /tools 33→35; the /training
  1→2 line comes from the concurrent session's working-tree spec, preserved
  untouched). Full frontend suite result pending at time of writing.

### Owner actions outstanding (nothing applied)
1. Supply mine numbers for the 18 tool recipients + 24 raincoat names (matching
   report rules in IMPORT_PREVIEW.md); confirm Togara/Tongogara, L. Phiri size,
   J. Dhauya size.
2. Physical count of one kit against the printed 227-piece list.
3. Run SQL in order: requirements migration → raincoat seed → SET-228 seed.
4. In-ERP: make 18 sets, issue via Issue a set; fulfil rainsuits via normal issues.
5. Signed-in acceptance + "release" per VERIFICATION_AND_DELIVERY.md (backend
   main first, then frontend main; pushes authorized to main only at that point).

### Remaining limitations
- Allocation-register and unresolved-findings exports are builder-verified with
  inspected sample files; their in-product buttons are a named follow-up
  (definition + checklist downloads are in-product).
- Strict dialog performance gate and Linux sidebar pixel baseline stay open
  (prior sections, unchanged by this work).

## 24. Employee-linked training + bulk certification entry — 2 Nov 2026 (pushed, migration applied)

Implements the Training brief. Owner answers locked upfront: minimal field set
(provider + training_date + designation/section/department snapshots), date-keyed
duplicate block (same person + certification + training date; different date is a
renewal), leave-plus-exact-link backfill (legacy rows untouched, no fuzzy matching).
Trade evidence from the register: Fitter Class 1 is a plain `designation` string,
section Mechanical — no assumption baked in. TechEdge used only as example text.

### Branches and isolation (Tools/PPE session preserved throughout)
- Backend + frontend: `feature/training-employee-bulk-20261102`, pushed to origin
  (new branches; nothing deploys from them). Backend commit `e0ff0e9`, frontend
  commit `4da07eb`. Only training files committed, staged by path.
- The backend checkout gained three other-session commits mid-work (7de8653,
  9e9e824, 49764f8, all rainsuit/toolsets, unpublished); the push went from an
  isolated worktree off public `origin/main` so none of their commits were
  published. The local backend branch still carries them plus uncommitted trees —
  left alone, do not rewrite. Their untracked SQL/workbook/test files and the
  frontend `app/ppe/calcRainsuit.test.ts` + `ppe-rainsuit.mjs` were never touched.
- No shared components edited (`ui-system`, hooks, lib untouched). Temporary push
  worktrees (`frontend-training-push`, `backend-training-push`) removed after use.

### Backend (`app/routers/training.py`, additive only)
- `employee_id` normalised (uppercased); on exact register match the name,
  department and snapshots come from the register, otherwise submitted values are
  kept as a legacy unlinked row. Later personnel edits never rewrite snapshots;
  free-text edits cannot overwrite linked register values (all pinned by
  `tests/test_training_bulk_link.py`, 13 tests).
- New nullable columns: provider, training_date, snapshot_designation,
  snapshot_section, snapshot_department, group_evidence_url (shared attendance
  sheet, never anyone's certificate), batch_id. Legacy rows without training_date
  never trigger the guard.
- `POST /api/training/bulk` (≤200/batch): shared details once, per-person
  overrides, per-item created/skipped/failed+uncertain; scoped viewers enforced
  per item via the existing person rule. Single create/update return 409 on the
  same person + certification + date.
- Gates: focused training tests 39 passed; full backend suite **2996 passed**.

### Frontend (`app/training/`, additive only)
- Single dialog: autocomplete pick fills number, trade, section, department with a
  frozen-snapshot note; provider + training date added; refresher/file behind a
  progressive toggle. Export columns extended (provider, training date).
- `BulkCertificationForm.tsx` + `calcTrainingBulk.ts` (18 tests): register
  trade/section/department filters, select-all matching, review list with removal,
  duplicate pre-warnings, advanced per-person dates + group evidence link,
  retry-safe results. `scripts/route-specs/training.mjs` extended: `/training`
  spec **46/46 checks pass**, incl. bulk flow at desktop and `mobile` bulk checks
  at 390px; screenshots inspected (`training-bulk@1440`, `training-bulk@390`).
- Gates: `tsc` clean, eslint clean on touched files, `docs:check` green,
  production `npm run build` green (68 pages; one pre-existing overtime warning).
- Full frontend suite: 362/366 files, 2664/2669 tests; the 4 failing files
  (PPEIssueForm, parseShiftBook, OTBulkEditDialog, pachedu ReportDialog — zero
  training imports, all in the concurrent session's active areas) pass on
  targeted re-run (PPEIssueForm 6/6 solo), i.e. load/transient flakes under the
  shared tree, not training regressions.

### Migration — APPLIED to production per explicit owner order
- `backend/supabase_migration_training_employee_link.sql` ran via the sanctioned
  `scripts/apply_migration.py` against project `geomlsxphwaxpaloweky`: HTTP 201,
  and a live column check confirms all seven columns on
  `training_certifications`. Additive nullable-only; no backfill ran (by design).
- The other session's SQL files (reset-work-orders, PPE requirements) were not
  run. Post-check reads were limited to `information_schema`.

### Owner actions outstanding
1. Review the two pushed feature branches (PRs not created — not authorized).
   Backend push base is `origin/main`; merge order per §23 release rule.
2. Production smoke: open `/training`, add one certification for an exact
   register ID and confirm the snapshot line; run one two-person bulk entry and
   confirm skip-on-retry. No live test writes were made in this session.
3. Optional: re-run the full frontend suite on a quiet tree to reconfirm the
   four flaky files; link ambiguous legacy training rows one record at a time
   via PUT with the register personnel number (exact matches only).
## 25. Training register round 2 — 3 Nov 2026 (UNCOMMITTED, no push, no SQL run)

Tech Edge Winder training & Certification register: national-ID display, surfaced certificate upload, start/completion split, trainers/venue/details/grade, trade auto-select, bulk polish; shared export footer removed per owner order. Branches `feature/training-register-round2` in isolated R2 worktrees off origin/main; Tools/PPE untouched; the only shared-component touch is the ordered DownloadButton footer removal.

### Backend (in worktree; review-only migration NOT run)
- `app/routers/training.py`: GRADES Distinction/Merit/Pass/Fail (blank allowed, else 422), `_checked_window` (start <= completion, else 422), nullable start_date/completion_date/details/trainers/venue/grade; duplicate guard rekeyed to completion_date with legacy training_date fallback; single + bulk endpoints carry the fields with per-item validation (uncertain=False on bad grade/window).
- `supabase_migration_training_register_details.sql`: review-only, NOT run — runs after backend deploy ordering.
- Gates: full backend suite **2973 passed**.

### Frontend (`app/training/` + ordered shared change)
- `components/shared/DownloadButton.tsx`: the "Generated … Ozech MyOffice" footer removed from Excel + PDF at shared level per owner order (every module's exports lose it); stale format import dropped. Pinned by a new footer-absent test (`DownloadButton.test.tsx` 10/10).
- Export title/filename: "Tech Edge Winder training & Certification register" / `TechEdge_Winder_Training_Certification_Register_<date>`; new columns Start/Completion/Result/Details/Trainers/Venue; national ID renders in the table + dialog from the live register, never exported.
- Single dialog: start/completion split (completion feeds the legacy training_date the server still accepts), Result dropdown (Not recorded + 4 grades), details/trainers/venue, certificate upload in the main form (PDF/image), refresher behind the toggle; expiry validated against completion.
- Bulk: picking a trade auto-selects everyone it matches; shared start/completion/result/details/trainers/venue; per-person completion + expiry; duplicate pre-check keyed on completion; legacy training_date sent as completion||start (the server requires it).
- `scripts/route-specs/training.mjs`: trade auto-select, Completion label, Merit grade + legacy-key assertions.
- Gates: tsc clean, eslint clean on touched files, training vitest 26/26, DownloadButton 10/10 + export-consistency 4/4, `/training` spec **ALL CHECKS PASSED** (desktop, 390, tablet/phone viewports), docs:check green, production build 68/68. Route shots captured (register/bulk/analytics @1440/@390); no image viewer in this session, so the spec's visibility/no-overflow assertions are the rendered evidence. Full frontend suite not re-run (training scope only). `.env.local` copied into the worktree (gitignored, same as round 1) because the route harness needs it to boot.

### Owner actions outstanding (nothing committed, pushed, deployed or applied)
1. Say "commit" (and separately "push") per repo if this is accepted; run `supabase_migration_training_register_details.sql` after the backend deploy ordering.
2. Note: every module's exports no longer carry the Generated footer (owner-ordered shared change) — confirm that reach is intended before merge.

## 9f. Mining PPE resume (Muse, 3 Nov 2026; owner blanket authorisation for resume/SQL/merge/push)
- 1 Nov mining-PPE build (commits 7533c7f/d0b62a1) cherry-picked onto current main as backend 885636a+d6ff07d / frontend 133fd53+f0503c6; conflicts resolved (ppe.py requirements+events splice, page/types/usePPEData unions). Scoped-matrix import fix + regression test included.
- Live SQL already applied: ppe_matrix PK is now (ppe_type, department), 8 Mining rows; ppe_events table present, 0 rows. Verified read-only.
- Gates green: backend pytest 3006 passed; pyright 205=205 parity (zero in touched files); frontend tsc/eslint clean; PPE vitest 191 passed; docs:check 0 errors; /ppe route specs ALL CHECKS PASSED.
- Live import of Mining/PPE CARDS_054942.xlsx (768 + observations) runs after merge+deploy, guarded with backup + undo log. Mining account (manager role) keeps least privilege: import runs via admin path, not an admin grant.
## 9g. Mining gaps tab + name normalisation (Muse, 3 Nov 2026; merged + pushed to main)
- Order list: confirmed already automatic for Mining (same buildBasket auto lines as Engineering; 892 due live).
- Temporary Mining-only Gaps tab (calcGaps/GapsView + tests + spec): implausible dates (pre-2023 or future, 39 rows: 1936/1962/2012/2023s/2027/2029), 2,984 sizeless records, 139 people with no PPE, 751 missing titles, C0892 quarantine, 16 cross-listed info.
- Names normalised live via guarded SQL (initcap; C0624 kept as McManaman by explicit exception; snapshots backed up). Darlington row untouched.
- Gates: tsc/eslint clean, PPE vitest 200/200, /ppe route specs ALL CHECKS PASSED (one timing flake on re-run green), docs:check 0 errors. Live import: 751 created + Darlington filled, 2,984 PPE, import_id 7c75782a; 16 skipped per owner; C0892 cell quarantined.
- WARNING 2026-11-04: Supabase project REST API restricted (exceed_egress_quota, HTTP 402). Production reads are affected until the owner upgrades or removes spend caps. Live writes used Management API path; PostgREST-dependent flows (app reads, re-imports) are blocked meanwhile.

## 9h. Overtime cannot be recorded for time not yet reached (Muse, 9 Dec 2026; backend `72fe218`, frontend this entry's parent; released with owner approval)

- Rule: a timed entry's end (overnight/07:00-shift-date interpretation in `app/overtime_conflicts.py:time_window`) and an hours-only entry's work date must have been reached on the site clock (backend Africa/Harare via `app/clock.py`; forms mirror it in local time). Refusal: "That overtime time hasn’t been reached yet. Check the work date and time." Backend: pure `future_time_message`, enforced on create (422), single edit when date/times change (unrelated edits not re-judged), and bulk-edit per request (skipped with the reason named). Frontend: `futureOvertimeError` in `app/overtime/calcOvertime.ts`, on the date field (future date / hours-only) or time range (end still ahead) in `OvertimeForm`/`BulkOvertimeForm`, thrown by `toBulkOTPatch` for bulk edits; drafts kept.
- Live correction NOT made (owner decision): the verified 9 Dec 17:00 entry for the named clerk's employee cannot move to 8 Dec by the normal path because an existing pending 8 Dec 17:00 entry for the same person overlaps it. The owner chose to leave both entries as they are; no live record changed.
- Built on current `main` in isolated worktrees (`backend-otfuture`/`frontend-otfuture`) because the main checkouts sit on old feature branches with other sessions' uncommitted work, all preserved. Verified clean-tree: backend `test_overtime_conflicts.py` 32 passed (8 new, clock frozen 14:00 2026-12-09 Harare: 17:00 today, end still ahead, tomorrow, overnight tonight refused; yesterday completed and ends-exactly-now saved) + 153 other overtime/integrity tests passed, pyright baseline 189/196; frontend overtime vitest 101 passed (6 files, incl. form-level tomorrow refusal submitting nothing), `tsc --noEmit` clean, eslint clean on touched files. Not run: full suites, `docs:check`, production build, `/overtime` route spec (an earlier attempt on the shared checkout failed at page load before reaching any form).
- Rollback: revert backend `72fe218`, then the frontend commit; no schema or data change.

## 9i. Weekly summary defaults to the Friday-to-Thursday reporting week (Muse, 10 Dec 2026; frontend `e756094`, released with owner approval)

- Rule: from 00:00 Africa/Harare on Friday, the Weekly summary defaults to the seven dates Friday→Thursday just ended, and keeps that default through the following Thursday. `defaultReportingWeek`/`msUntilNextReportingWeek` in `app/overtime/overtimeLogic.ts` compute Harare calendar dates via Intl parts (device-timezone independent); `lastCompletedWeek` (Monday–Sunday) is unchanged for its other/test use. `WeeklySummary` initializes from the new helper, the reset is relabelled **Default reporting week** and recomputes for the current Harare date, and one timer to the Friday-midnight cutoff plus focus/visibility rechecks roll an untouched default over without reload or polling. A hand-picked range is protected through rollover/focus until the reset is clicked. Preview and `downloadWeeklySummary` share the same `from`/`to`, so the workbook title dates and rows match the view. Ledger count for `/overtime` regenerated 11→13 (two new test files).
- Built in worktree `frontend-weeklyfri` at `main` (`ec37dbd`); the main checkout's other sessions' edits are untouched, including the uncommitted duplicate of the §9h overtime-validation edits. No backend, schema, or live-data change; zero production reads (fixtures only).
- Verified: overtime vitest 111 passed (8 files) incl. frozen-clock cases `2026-12-10T21:59:59Z`→27 Nov–3 Dec and `…22:00:00Z`→4–10 Dec, Monday and `2027-01-01` year boundary; real `WeeklySummary` rendered on fixtures (inclusive Fri/Thu entries in, neighbouring dates out, manual range protected across rollover, reset restores default, download called with the view's range); real workbook loaded back in `exportWeeklySummary.test.ts` (title `…4 Dec 2026 to 10 Dec 2026`, only in-range instances); `tsc --noEmit` clean, eslint clean on touched files, `docs:check` green (26 pre-existing typedoc warnings), production build green. NOT verified: the `/overtime` route spec — attempted in this clean worktree and failed at page load (`SecurityError: localStorage … Access is denied`, 16 checks, no heading rendered, same failure as the 9 Dec attempt), so no browser-render evidence for this change; full vitest suite not run.
- Rollback: revert `e756094`

## 9j. Personnel slow first load: measured cause + reliability fix released (Muse, 13 Dec 2026; backend `a71627e` via PR #18 merge `28c6d21`, frontend `a7d0d1a` via PR #33 merge `c0dd651`)

- Report: Personnel eventually loads but the wait is too long (20:01 Harare, 13 Dec). Logs: backend startup finished 18:02:20 UTC, `GET /api/employees` 503 at 18:02:34 UTC, 200 at 18:02:40 UTC (recovery itself 6 s; most of the wait was the free-tier wake before startup finished, outside app control). Evening 503 attribution by code: `app/auth.py` fails loud with 503 when Supabase Auth or the role/limits RPC is unreachable just after startup. Midday same-day 500s: `httpx.ReadError` in `get_employees -> fetch_all_pages` with no retry; both Redis caches already bypass to origin on Redis failure, so Redis was not the 500 cause.
- Local fix on branch `fix/personnel-load-reliability-2026-12` in both repos, based on serving revisions (frontend worktree `frontend-reliability` at `9a0f360`, backend worktree `backend-profile-fill` at `71ef173`), PR #31/#32 phone-link work untouched, NOT committed/pushed/merged (separate approval required): backend `fetch_all_pages` retries a transient transport page read once (same range, 0.3 s); frontend `useApiList` retries a 408 after 1 s (the 20 s attempt was the wait), gains an optional `maxRetryDelayMs` cap (Personnel passes 5 s), seeds a stale account-scoped snapshot while revalidating (403/401 still clears), and manual refetch supersedes/detaches the shared in-flight read with rapid repeats coalesced; Personnel count line gained `UpdatedCaption`.
- Measured (simulation of the serving timing rules + fixture tests; live timings kept separate): warm fresh tab unchanged (about 0.3 s, 1 request); cached revisit under 60 s unchanged (0 s, 0 requests), over 60 s now usable immediately with 1 background request instead of waiting for the network; simulated held wake 45/64/85 s each about 3 s sooner; fast-fail wake 45/64 s about 8 s sooner with more small failed attempts, 85 s about 2 s worse by phase luck. Midday momentary ReadError now recovers inside the first request instead of a 500 cycle.
- Verified: frontend targeted vitest 40 passed (5 new), `tsc` clean, eslint clean on touched files, `docs:check` green; backend `test_db_helpers` + employees tests 90 passed, cache tests 33 passed, pyright 189/196 same as base. `/employees` route spec: warm run passes all load/retry/save scenarios; 4 checks fail identically on unmodified base `9a0f360` (detail phone-link expectation, saved phone grouping, organised-workbook download, registry menu timeout), so they are pre-existing/environmental, not this change. Full suites and production build not run. No data or schema change.
- Release (owner said "release", 13 Dec): both PRs merged normally. Their CI `check`/`test` jobs fail only at the pre-existing dependency-audit step (frontend: 7 exceljs-transitive vulnerabilities; backend: 3 `orjson` PYSEC-2026 advisories in unchanged requirements) — every code step before audit passed, and the audit failures reproduce without this change. Frontend production deployments for `c0dd651` report success (23:02 UTC, both Vercel projects). Backend `/api/version` still served `71ef173` at the checks made during the release window, so confirm the Render deploy has switched to `28c6d21` before relying on the page-retry live. (Confirmed switched later on 13 Dec: `/api/version` served `28c6d21`.)

## 9k. Full quality audit fixes (14 Dec 2026; branches `fix/audit-fixes-2026-12` both repos)

- Audit report, coverage and assurance matrices live outside Git in the owner's Full Quality Audit folder (14 Dec 2026). Twelve findings (F-01..F-12); this release fixes the actionable ones:
- **F-05 RLS (live verified + completed):** Phase-1 tables already had RLS on with no anon grants; M3/M4 already applied. Applied the missing pieces via the sanctioned runner: RLS enabled on the 19 backup tables that lacked it, and the function search-path pinning file run (2 functions pinned). Post-checks: zero public tables without RLS, zero unwanted grants, zero unpinned plain functions. `user_profiles` remains the one deliberate anon/authenticated surface.
- **F-11/F-02/F-10 specs:** Overtime fixture dates anchored inside the current month (the register defaults to it) and create/bulk flows use yesterday (the 17:00-20:00 defaults are future before 20:00 Harare); empty-state expectation matches the filtered text; Documents chip check now asserts the visible result (removal reuses the fresh snapshot by design); Timesheets refused-refresh waits out the 60 s snapshot window. Product fix: Timesheets initial-load failure now renders ONE error surface (previously Notice + EmptyState both showed Try again). CI: new route-specs step in the check job — changed routes on PRs/pushes (core set on lib/components/hooks changes), full suite nightly/manual. Verified malformed-HTML nesting is dev-server-only (absent on production build).
- **F-01/F-12 downloads:** proven dev-server artifacts — employees and PPE specs pass fully against a production build (including both workbook downloads). No product change; the CI step above runs the built server.
- **F-06 dependencies:** backend audit clean by removing the unused `orjson` pin (no imports, no reverse deps; Dec 2026 PYSEC advisories have no fixed release). Frontend audit clean for production by `npm audit fix` + overrides (archiver ^8, unzipper 0.12.5 with an aws-sdk stub alias in next.config for its unused S3 helper, uuid 11.1.1, vitest 4.1.12); residual moderates are dev-only minimatch via typedoc/eslint (version-locked by those tools).
- **F-03/F-04:** backend `venv` recreated from requirements in both checkouts (full suite 3130 passed, coverage 92.57%, pyright 189/196 after standardizing pyrightconfig on the documented `venv` name); frontend eslint now 0 warnings (render-phase/external-store patterns, targeted disables with justifications, unused-var removals, ToolsForms split under the size budget).
- **F-08:** PPE summary now counts malformed expiry dates (`invalid_expiry`) instead of silently skipping them, with tests.
- **F-09/F-07:** prototype routes `/test-homepage`, `/deep-space-preview`, `/login-preview` deleted (ledger regenerated: 61 routes); WORK_ORDERS SQL notes updated to verified-live status; new `OPERATOR_GUIDE.md` for clerks/supervisors, linked from the docs map.
- Release (owner said "fix all and release", 14 Dec): backend PR #19 merged `af76a301` and live-confirmed the same day (`/api/version` serves `af76a301`); frontend PR #35 merged `aa197e3` with the full `check` job green (run 49366689886, including the new route-specs step after three spec timing fixes: waits for the save-error text, the overtime search result, and the PPE order-list post; deleted prototype specs removed from the runner inventory, matching the F-09 route deletions). The `main` push run 49372295890 is green including the deploy job, and both Vercel production deployments for `aa197e3` report success.
- Branch protection set via the GitHub API on both repos (owner authorised): backend `main` requires `test` (strict), frontend `main` requires `check` (strict); admins not enforced on either, so the owner's break-glass path still works. Vercel/Render dashboard toggles were not changed (no dashboard access used); the GitHub required checks are the effective gate.
- Experimental modules B1-B5 released 15 Dec 2026 (owner approved design, preapproved all releases; design pack at `docs/handoffs/experimental-modules-2026-12-15/DESIGN.md` in the workspace root). New **Experimental** sidebar category. **B1 Vehicles** (backend PR #20 `a2e4a39` live-confirmed; frontend PR #36 `cf69212`): fleet register mirroring Employees, km + engine-hours readings, per-type service plans (defaults 10,000 km / 500 h / 6 mo, ore trucks 400 h / 3 mo — edit in-app), worst-first countdown dashboard; seed fleet P09/P10/P13, articulated bus, minibus, HOWO 1/2 (clerk adds the rest, incl. remaining buses/Isuzus, and first readings). **B2 Machine checklists** (backend PR #21 `6da9864`; frontend PR #37 `5ac93b1`, both Vercel deployments success): 91 templates / 783 sections / 3,627 items parsed from the 25 paper workbooks into `supabase_seed_checklist_templates.sql` via `scripts/parse_checklists.py` (catalogues eMAINT/PM Strategy/PM Register/Books QTY/PUG are cross-checks only); phone-first fill (OK/Defect/N-A + note, draft resume) at `/equipment/checklists`, entry from Equipment header and vehicle detail. **B3 Roster import** (backend PR #22 `f7912fd`): `scripts/import_brk_roster.py` imported BRK Engineering Roster 2027 into Shifts — 61 assignments live in `standby_schedules` (cycles + exact day overrides; weekday cross-check 0 mismatches); review CSV kept outside git beside the workbook; Eliya Frank and Stanely Musevenzo unmatched in the register (no EC number/name match) — clerk to confirm spelling or add them. **B4 Leave Plans** (backend PR #23 `c43e095` live-confirmed; frontend PR #38 `e003b70`): forward month calendar at `/leave-plans` unioning plans with approved Leaves (labelled, read-only); approvals stay in Leaves. **B5 Maintenance simplification** (frontend PR #39 `3fe892a`, both deployments success): Needs-attention panel on Maintenance (overdue, 7-day checklist defects, vehicles due) and an Inspections panel on each machine history page; no status vocabulary or tab removed.

## 9l. Whole-product polish waves (16 Dec 2026; branches `feat/whole-product-polish-2026-12` in both repos; plan + evidence at `docs/handoffs/whole-product-polish-2026-12/` in the workspace root)

- Scope and sequencing: owner scan for repetitive behaviour/UI per module, foundation-first (W0 canonical recount, W1 shared components, W2 backend contracts, then per-module Rule R1 = one visible control per filter state). Daily modules Overtime/Leaves/PPE guarded by their route specs and unit suites in every wave. Vehicles and Leave Plans (B1/B4) verified fully wired on `main` (nav, pages, routers, module access, specs) — no wiring change needed.
- Backend (PR #27 MERGED): 77 duplicate `dependencies=[Depends(get_current_user)]` removed across 20 routers (handler parameter already declares it; rescan 0); requisitions/spares health endpoints now return HTTP 503 when unhealthy (injected `Response`, direct-call tests unchanged). Full suite 3173 passed; pyright 29 errors = baseline 29, zero new.
- Frontend PR #43 (head `dcf07e9`, 16 commits; CI run 49701623469 finished with every step green except route specs — 3 checks: the leaves edit-flow pair and the sets flow): tranche 1 makes the four impossible tasks doable on existing endpoints (contractor edit/delete/bulk, compliance-register task edit/delete, job-card create with on-screen control, stock-issue edit dialog), deletes the PersonInput alias (24 importers migrated), canonical SummariesView inputs; tranche 2 adopts canonical `FileField` at every file-input site except PhotoUpload internals and makes checklists defects-load failures show an error with retry instead of an empty list; ListInput reimplemented on PredictiveInput (shared list seeds hints; Combobox/PredictiveInput kept as disjoint jobs); typing-history account race fixed by registering the history user synchronously in the session setter (F-13); Tools overview search deduped and register primaries reduced to one; R1 filter dedupes on Employees, Leaves (+Rejected tile), Overtime (+Rejected tile, full status Select demoted to Filters panel), Shifts, PPE (direct edit icon), Noticeboard (Expired tile display-only), Equipment (+Retired tile), Breakdowns, Tasks & Events; two route specs corrected to assert the new behaviour.
- Same-branch commits on top of the PR #43 head (11, pushed with the fixes below): compressors view switch onto canonical Segmented (`c37bc68`); auth form one primary submit with quiet mode-switch link (`41a8376`); compressors canonical PageHeader replacing the hand-rolled header, equipment links via Button asChild (`a1a6488`); Admin R1 role tiles sole role control (`0184fca`); Noticeboard Priority breakdown chart removed, Priority Select sole priority control (`76e7a79`); SOP archive toolbar no longer counts hidden library filters (`f67a337`); one shared `PasswordVisibilityButton` for sign-in and set-password (`bf2e1ae`); this handoff (`86c67d0`); Leaves contact number required on the form (`3d7d398` — pre-existing break on `main` from the phone-validation port: empty contact counted as valid, so the form saved `contact_number: ""`; the field is required in the UI, so empty is now refused with "Enter a contact number." while malformed input keeps its server-verdict message; unit test added); sets spec follows Add a set / Issue a set into the Actions menu (`f98fcaf`). Verified locally on the full branch head: `tsc` clean, eslint clean on touched files, targeted vitest green (the new shared button initially renamed the accessible name and failed 2 tests; fixed by dropping the extra aria-label), production build green, `docs:check` green, route specs ALL CHECKS PASSED for /compressors, /admin, /noticeboard, /sop-library, /leaves, /tools. The compressors header change needs a visual-baseline refresh on this branch (manual Visual baselines workflow run against the branch ref) before the required `check` can pass.
- Deliberately unchanged, with reasons recorded in the wave notes: compressors Month/Unit raw tables (calendar heatmaps with per-cell clicks, documented exceptions); maintenance close entries (one per scope already: row icon, bulk selection, detail view); SOP metric tiles (already honest display tiles — `MetricTile` without href/onClick renders a plain div); `/availability` vs `/availabilities` route pair (decision-heavy, owner decision D-M5 still open); tools god-hook remainder (read, not refactored — contract-first per plan). W7 gap areas scanned clean: `engineering_report` already canonical with no duplicate controls; `api/budget-shift-book` and `sw.js` are small non-UI route handlers.
- Release (16 Dec 2026): frontend PR #43 merged as `dc46e1a` after the final `check` job passed in full (run 49708552698, 31m54s — including the refreshed visual baselines committed on the branch as `2c9241a` and the leaves/sets route-spec fixes). Both production deployments for `dc46e1a` (myofficefrontend and myoffice) report success. Backend PR #27 was already merged. Canonical checkouts (`frontend/`, `backend/`) untouched throughout — they hold the owner's uncommitted overtime+training edits, preserved exactly; all polish work lived in the `frontend-polish`/`backend-polish` worktrees on `feat/whole-product-polish-2026-12`.

## 9m. Leaves: proper employee number only, register-enforced (16 Dec 2026; owner instruction)

- Rule: a leave is entered only for someone on the Employees register, under their proper employee (mine) number. The leave form's picker carries only that proper number (blank/dot-only reads as none) — never the register row's internal id — and the Employee ID fact shows blank when there is none. Saving refuses while the picked person has no proper number ("This person has no employee number on the register yet."); a person not on the register cannot be picked at all. Legacy records keep their stored number on edit (picker disabled there) and stay flagged by RegisterCheck.
- Server: `employee_number_on_register()` in `app/scope.py` (scoped-table reads go through the registry — the architecture guard in `test_projects_scope.py` enforces placement) refuses blank/dot-only/unknown numbers with 422 on leave create and on overtime take-as-leave (lieu), before any insert. Callers stamp/assert scope first, so scoped viewers still get 404 for out-of-scope people.
- Released: backend PR #28 merged `ae37558` (CI green after moving the helper into scope.py; `/api/version` serves `ae37558`); frontend PR #44 merged `8052af1` (full `check` green run 49730643351, both production deployments success). Tests: backend leave+overtime suites incl. new refusal tests; frontend LeaveForm no-number unit test + /leaves spec.

## 9n. PPE duplicate Rain Suit records: root cause + continuing-record identity fix (16 Dec 2026; owner instruction)

- Report: Alec Chauya (C0984) held two Rain Suit records. Inspected live rows: id 245 (legacy, `employee_db_id` null, "Sinking suit" OSFA, issued 2025-12-31) and id 3480 (linked, "Rain Suit" L, issued 2026-11-10, created 15 Dec 2026 13:34 UTC).
- Why: the continuing-record fold (`864e07a`, one record per item) was committed 15 Dec 15:40 Harare — minutes AFTER the 15 Dec rainsuit batch created the second rows, and before any deploy of the fold. The batch left 4 duplicate pairs module-wide (C0984, C1603, PM450, PM452; all rainsuit, all legacy-unlinked older row + batch row). Two live holes remained in the fold lookup: department was part of the identity (a transfer split the holding), and the by-number lookup only matched rows whose stored register link was NULL (a stale link split it too). The `.is_("employee_db_id","null")` rendering itself is correct (`is.null`, verified against postgrest-py) — timing and identity keys were the causes, not the query syntax.
- Fix (backend PR #29, merge `07f3953`, CI green; `/api/version` serves `07f3953`): `_continuing_record` identity is now person + PPE kind only — match by register row id OR proper employee number, department dropped from both queries and the Python re-check. Regression tests: department-change fold and stale-link fold (`test_ppe_crud`), 52 passed with events.
- Data repair (sanctioned runner, previewed first: 4 groups / 4 extra rows): each pair's older issue folded into the keeper's `issue_history` (same snapshot shape as `_history_snapshot`), older row set `archived`. Verified after: duplicate recount 0 groups; C0984 shows one active Rain Suit (id 3480, history length 1) with id 245 archived. No frontend change needed (archived rows sit behind Show archived; history already renders).

## 9o. Employees: two phone numbers per person save as two numbers (16 Dec 2026; owner instruction)

- Report: saving `+263 78 4130 394 / +263 71 6071 749` failed with "Phone: Value error, '...' is not a valid phone number (Zimbabwe mobile example: +263 77 8973 142)".
- Cause: backend-only. `clean_phone` in `app/routers/employees.py` passed the whole field to `_canonical_single_phone`, so any multi-number value failed. The frontend already splits on `/ ; ,` or "and", validates and canonicalises per number (`lib/phone.ts`), shows "Separate phone numbers with a slash (/)" on the field, and renders one dialable link per number.
- Fix (backend PR #30, merge `99c2f4d`, CI green; `/api/version` serves `99c2f4d`): `_canonical_phone_field` mirrors the frontend splitter, canonicalises each part via `_canonical_single_phone`, joins with ` / `. One malformed part still rejects the whole field naming that part; caps are per number, never truncated. Tests: `test_employees_crud` 57 passed incl. the exact reported pair, mixed local shapes, comma separator, and malformed-part refusal; frontend phone suites (41) unchanged and green — no frontend change was needed.

## 9p. PPE cards: whole card opens detail, compact status dropdown, matrix alignment (16 Dec 2026; owner handoffs `ppe-card-cleanup-2026-12-16` START_HERE + FOLLOW_UP_STATUS_DROPDOWN + FOLLOW_UP_MATRIX_ALIGNMENT)

- Cards: the whole PPE card (name, status, facts) opens the employee detail — mouse and keyboard, with visible focus restored to the card on close; status badges pass clicks through (`RecordCard` pointer-events, real link/button descendants re-enabled) so no dead spots remain. The Issue PPE quick action stays independent. The Personnel link moved into the detail as "View personnel profile" (highlight + department scope preserved); "Archive all items" sits in the detail behind a confirmation naming the employee and eligible count; bulk "Delete all items" is gone from the employee workflow, individual item delete stays. Consistent badge slot, equal-height desktop cards with aligned footers, stacked narrow layout.
- Status dropdown: the header metric tiles are replaced by one "PPE status" menu button ("PPE status · N overdue" when loaded with overdue). Rows distinguish people from items ("44 overdue items across 29 people"), are department-scoped from the existing visible-records summary, and keep the old tile filter shortcuts as menu actions; the active filter shows beside the results with a Clear filters reset. Menu keyboard navigation and focus return preserved; loading shows pending, unavailable shows disabled, as the tiles did.
- Matrix dialog: Recalculate sits directly right of the Months input with the same visible top and bottom edges (Save likewise when shown) because the action now lives inside the Field control line rather than beside a wrapper whose height included the validation slot. Label above, validation beneath the control line; no hard-coded offsets and no global Field change. Behaviour, permissions and busy states unchanged.
- Released: frontend PR #45 merged `bce8ee6` (head `8a490cd` = `b73d7f6` + bot visual baselines), full `check` green (run 49759194034, incl. route specs); both production deployments for `bce8ee6` report success (one bounded deployments-API check). Local gates before push: PPE vitest 211 passed incl. new `PPEItemViews` tests and RecordCard/MatrixDialog targeted tests, `tsc`/`eslint` clean, build green, `docs:check` green (ledger regenerated), `/ppe` route spec ALL CHECKS PASSED incl. card-height and matrix-geometry checks. No backend, schema, record or delete-semantics change. Rollback: revert the `bce8ee6` merge.

## 9q. PPE card expiry pills: one status row below the designation (16 Dec 2026; owner handoff `ppe-card-cleanup-2026-12-16/FOLLOW_UP_CARD_STATUS_PLACEMENT.md`)

- Report: one pill sat beside the employee name while two pills sat below the designation. Cause verified in the serving code: the shared `RecordCard` header slot places status beside the identity in a wrapping flex row, so a single pill fits beside the name and two pills wrap under the subtitle — the slot, not the width, moved.
- Fix: `RecordCard` gains an opt-in `statusPlacement?: 'header' | 'below'` (default `'header'`, so every other module is unchanged); the PPE cards pass `'below'` (the Mining register is the same page, so both registers are covered). Below renders a dedicated left-aligned wrapping row directly under the identity and above the facts at every width, with the same `min-h-6` slot and click-through badges on openable cards. With no status at all it keeps a desktop-only spacer (`hidden sm:block sm:min-h-6`): facts stay level with neighbouring cards and the single-column mobile layout gains no empty gap. Labels, counts, colours and order unchanged — overdue first, expiring soon second; the standing "Up to date" / "No PPE issued yet" pills remain.
- Released: frontend PR #46 merged `3a75196` (head `d26b1ed` = `a709248` + bot visual baselines, run 49773828452), full `check` green (run 49774356227, incl. route specs and visual regression); both production deployments for `3a75196` report success (bounded deployments-API check; the second project's deployment record appeared moments after the first). Local gates: RecordCard + PPE vitest 219 passed (the new below-placement and spacer tests failed on the old code first), `tsc`/`eslint` clean, `docs:check` 0 errors, build green, `/ppe` spec ALL CHECKS PASSED including new geometry checks (pills below the designation, overdue-first side by side, one pill starting in the same slot as two relative to each card, pills inside the card at phone width) and an inspected desktop screenshot. No backend, schema or record change. Rollback: revert the `3a75196` merge.

## 9r. Crane Operator designation choice; Nervull Sibanda corrected (16 Dec 2026; owner instruction)

- Choice: `Crane Operator` added to `DESIGNATION_ORDER` in `lib/employeeCatalog.ts` (after Bus Driver), so it flows into the Employees designation dropdown and the designation filter from the one catalogue. No implied section (like Clerk): `sectionForDesignation` stays null for it, so the person's own section stands. The backend `designation` field is free text (`min_length=1`), so no backend change was needed.
- Person: Nervull Sibanda (C2337, id 39602) was recorded as Light Vehicle Driver. His live designation is now Crane Operator, applied via the sanctioned runner with the same propagation the employee-edit endpoint performs (`_follow_changed_employee`): his 2 overtime copies now carry Crane Operator as position; he has no leave or PPE copies. Verified by bounded read-back. Norman Sibanda (C0897, archived Hoist Driver) is a different person and was not touched.
- Durable correction: `ROSTER_DESIGNATION_CORRECTIONS` gains `nervull sibanda → Crane Operator` (the existing by-name pattern), so roster normalisation and form saves keep resolving him to Crane Operator.
- Released: frontend PR #47 merged `a39668f` (single commit `b7022c3`), full `check` green (run 49779062725); both production deployments for `a39668f` report success (bounded deployments-API check). Local gates: the new catalog assertions failed before the change (3 failures) and pass after; catalog + EmployeeForm vitest 33 passed, `tsc`/`eslint` clean, `docs:check` clean. Rollback: revert the `a39668f` merge; reverting the live designation would additionally need Nervull Sibanda's record (and his 2 overtime copies) set back to Light Vehicle Driver by hand.

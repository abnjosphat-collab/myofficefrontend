# NEC Timesheets handoff — 2026-12-02

Work is **uncommitted** in both repos. Review before commit/push.

- Frontend `73923af` · branch `tools-overview-issue-set-2026-11`
- Backend `141de95`
- Baseline before: frontend `app/timesheets` 166 tests green, backend timesheets 21 green, `probe.cjs` reproduces N02/N03/N05 defects.
- After: frontend `app/timesheets` 22 files / 195 tests green; `npx tsc --noEmit` clean; backend 177 tests green; e2e 12/12 (`e2e/timesheets-{grid,writes,states}.spec.ts`).

## Verified defect fixes (bug fix, not new feature)

| Item | Defect | Verified behavior |
|---|---|---|
| N02 | Predicted OT/leave投影 was being saved to the base row | Writes carry only the saved base (`overtime_hours: 0`, empty periods/notes); projected evidence stays read-only; source removal clears overlay without duplicating rows. Dialog form no longer inherits projected OT taglines into editable Notes when opening a projected-but-unsaved day (`entryForm.ts`) — found by the N01 browser test. |
| N03 | Drag fill could overwrite Off/absent/holiday rows; Off-fill onto saved leave cells (no id) slipped past the leave guard | `checkedNormalFill`/`checkedOffFill` gate: Off→Work needs consent; leave (saved *and* projected), absent, worked-holiday blocked; Off fill on projected leave blocked (ordering bug fixed, regression test included). |
| N04 | Stale writers could overwrite a row changed by someone else; lost-response retries could double-write; Undo could roll back a row someone else updated | POST create-if-absent (`200 {action:'created'|'duplicate'}` / `409 {detail, current}`); atomic version-qualified PATCH (`expected_updated_at` in the write filter; zero-row re-read → 404 vs 409); dialog save shows three states — conflict (comparison, keep mine/use theirs), unknown (checked retry), saved; Undo-of-create verifies the created row is unchanged before deleting. |
| N05 | Roster = NEC-mapped only; inactive people still included | `necRosterIds` = NEC && !archived && `is_active !== false`; verified exclusions `C0952, C0393, C0537, C0717, C1096` (register lookup 24 Nov: C0952 is an active Clerk; the others are four archived Lamp Room Attendants; active attendant **C0226 retained** — no title-based inference). Export scopes: Entire-eligible / Matching / Selected, both exporters withhold the same IDs without erasing history; PDF path no longer bypasses the filter. |
| N07 | Full-register refetch every 60s; all pages fetched then filtered in browser; leaves/OT fetched unscoped | Employees `?employment_type=NEC`, timesheets/leaves/OT bounded by period (`start_date`/`end_date`); background tick reloads only timesheets; auto-refresh paused while unsaved edits exist; conditional freshness instead of full reload. |

## Test and evidence notes

- New unit coverage: `writeGuards.test.ts` (N02–N04 gates, undo guard), export/roster test additions, `tests/test_timesheets_writes.py` (N04 server), plus a 177-test backend run and 195-test frontend run.
- e2e harness: `e2e/timesheetsAuth.ts` seeds a fake Supabase session (aal1, no verified MFA factors) so the real app renders behind its actual auth gate with zero live traffic; existing grid spec repaired (stale selectors `data-slot`, `getByRole('alert')` matching the Next route announcer, strict-mode name collisions).
- Screenshots: `backend/docs/artifacts/screenshots/nec-grid-desktop.png`, `nec-grid-mobile.png` (390px + reduced motion), `nec-save-recovery.png` (real conflict dialog).
- Fakes mirror the real backend contract; **no production data, no network testing**, no commits/migrations.

## Precise next steps for the owner

1. Review diffs in frontend `app/timesheets/**` + `e2e/**` and backend `app/routers/{timesheets,leaves,overtime,employees}.py`, `tests/test_timesheets_writes.py`, `tests/test_timesheets_crud.py`.
2. Migration 027 in dallaglioerp was deliberately left unapplied for MyOffice — decide whether the version-qualified write needs schema support here (Supabase `updated_at` handling is already in play).
3. Commit per repo, then push.

## Open gates / decisions needed

- **Roster-four lamp-room exclusions**: four archived attendants included by stable code only; same-role retention covered by test. If HR supplies different IDs, update `ROSTER_EXCLUSIONS` in `timesheetMeta.ts` only.
- **Dallaglioerp duplicate work**: intentionally left untouched as instructed (frontend branch `22f7b13`, backend `874a1a8`, migration 027 applied there). The `.tscheck-wt` worktree under dallaglioerp/frontend is leftover scratch from that episode — safe to remove (`git worktree remove .tscheck-wt` after breaking the `node_modules` junction) whenever you choose.

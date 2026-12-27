# ERP map — modules, functions, duplication and gaps (27 Dec 2026 scan)

Full-ERP scan (frontend routes, backend routers, tests) done 27 Dec 2026.
Source revisions: frontend `6c69852fc0` (`origin/main`), backend
`cf6f942fbe` (`origin/main`). Snapshot — re-scan before relying on counts.
Counts: 72 frontend pages (`app/**/page.tsx`), 70 backend router files,
8 sidebar categories / 55 modules, 67 route specs. CrudRouter files show
zero route decorators in grep but expose GET/POST/PATCH/DELETE
(`app/crud_router.py`).

## Module map (sidebar category → module → backend)

- **Core:** employees → `employees.py` · equipment (+checklists, history) →
  `equipment.py` + `checklists.py` · inventory → `inventory.py` · documents,
  sop-library → `documents.py` + `document_folders.py` + `sops.py` · issues →
  `issues.py` · quotations → `saved_quotations.py` · drivers → `drivers.py` ·
  contractors → `contractors.py` · competency → `competency.py` · admin →
  `admin.py` + `lookup_lists.py`
- **Manager tools:** tasks-events → `tasks_events.py` (manager+ gated) ·
  recently-deleted → `recently_deleted.py` (search + restore only) ·
  tools → `tools_workspace.py` + `set_types.py` — full module but deliberately
  **absent from the sidebar** (owner decision, kept), duplicates
  spares/inventory/employees surfaces
- **Operations:** maintenance (+import, print) → `maintenance.py` +
  `emaint_import.py` + `schedules.py` · breakdowns (+analytics, read-only) →
  `breakdowns.py` · spares (+import) → `spares.py` + `requisitions.py` ·
  compressors → `compressors.py` · requisitions → `requisitions.py` ·
  services → `services.py` · condition-monitoring → `condition_monitoring.py` ·
  reliability (read-only, derived; no router) · job-cards → `job_cards.py`
- **Time:** timesheets, artisan-timesheets → `timesheets.py` +
  `nec_timesheet_import.py` + `artisan_timesheets.py` · overtime →
  `overtime.py` · leaves → `leaves.py`, leave-plans → `leave_plans.py` ·
  shifts → `schedules.py` · standby → `standby.py` + rotations/covers ·
  availabilities → `availability.py` (shared with derived `/availability`)
- **Safety:** ppe → `ppe.py` + `ppe_order_list.py` + `ppe_budget.py` ·
  sheq-inspection → `sheq_inspections.py` · near-miss → `near_miss.py` ·
  work-stoppage → `work_stoppage.py` · vfl → `vfl.py` · pto → `pto.py` ·
  pachedu → `pachedu.py` · safety-complaints → `safety_complaints.py` ·
  sheq (read-only hub) · compliance-register → `compliance.py` · training →
  `training.py`
- **Analytics:** noticeboard → `notices.py` · engineering-dashboard
  (read-only, no router) · engineering-report (read-only + export) →
  aggregator incl. lubrication · usage-analyzer → `usage.py`
- **Experimental:** vehicles → `vehicles.py` · experimental employees /
  nec-timesheets / person-record prototypes duplicate the live modules —
  graduate or retire (open decision)
- **CMMS:** `cmms.py` single router for assets | parts | contacts |
  assignments | scheduled-work-orders (server-paged, XLSX export)

Shell-only surfaces (no module page): notifications, push, settings,
signatures, photos, audit, search (`GET /api/search`).

Backend orphans built but unexposed — expose-or-delete decisions pending:
`daily_reports.py`, `failure_modes.py`, `handover.py`, `production.py`
(report-only), `lubrication.py` (via report only).

Redirects (keep): `/av` → `/availabilities`, `/leave-management` → `/leaves`,
`/employees-preview`, `/ppe/allocate` → `/ppe`.

## Function coverage (create / edit / delete / detail / search / export / print)

Present almost everywhere via CrudRouter or hand-rolled equivalents.
Known gaps found by the scan, fixed 27 Dec 2026 where marked:

- **Search added:** quotations (saved list), contractors, compliance-register.
- **Still missing (backlog, by value):** condition-monitoring edit/delete/
  detail/search (backend CRUD exists, frontend is create-only) · compressors
  search + delete · competency search/delete/detail · leave-plans export ·
  standby export · services main export button · checklists delete/export/
  search · vehicles export · admin users export · CMMS PDF/print (XLSX only).
- **Read-only by design — do not build CRUD:** reliability, sheq hub,
  engineering-dashboard, breakdowns/analytics, availability overview,
  equipment history, recently-deleted (restore-only).

## Duplication → single definition

Done 27 Dec 2026: currency formatters moved to `lib/format.ts` (re-exported
from `components/shared/utils.ts` for existing importers); entity search
fetch defined once in `lib/useGlobalSearch.ts` behind both search surfaces.
Verified not duplication: `standbyRoster` UTC date math is a documented,
sanctioned exception (cycle math in UTC), and `fmtDate`/`fmtDateTime` already
delegate to `lib/format.ts`.

Backlog, in order: `useCrudList`/`useCrudResource` data hooks replacing
cloned per-module hooks (8 safety modules) · `ToolbarSearch` for the CMMS×5
boilerplate · promote `DownloadButton` into ui-system patterns + one
`buildTableWorkbook/Pdf` (delete bespoke `export*.ts`; employees page wires
two registry exports) · ToolsDialog → ui-system `FormDialog` · a
`RecordRegister` pattern piloted on one safety module before migrating the
other seven · backend: migrate hand-rolled CRUD routers onto CrudRouter
incrementally behind parity tests.

## Test coverage

Layered: ~3,000 frontend unit tests, 67 route specs (render + create +
failing-load scenarios), ~3,300 backend tests. The 27 Dec 2026 pass added
the untested paths found by audit: tasks-events blank-date contract (the
"Could not save" bug — empty strings into DATE columns), tokenized search
(full name either order, archived crowd-out, Mining parity), push
subscribe/config flow (client + router + service worker), admin linking
(router + route spec), settings endpoints + ShellSettings sections,
report-targets client, budget price-import file wiring (route spec),
RouteFade, and POST→GET→PATCH→DELETE round-trips for the smoke-only routers
(competency, condition-monitoring, failure_modes, handover, job-cards,
production, drivers, leave-plans, vehicles, ppe-order-list, saved quotations,
notification reads).

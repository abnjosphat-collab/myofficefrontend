# Work order artisan entries — requirements and design (2026-12-16)

Owner: "the maintenance work orders seem not to have provision for artisans or
whoever to open it and detail what he did — if not, build."

## Audit finding (what already exists)
- Work order drawer → **Artisan report**: work done, cause, delays, started/
  finished times (durations computed), spares used, artisan name + signature +
  date, one Save. Any signed-in account may save it (backend gates only the
  foreman sign-off block to managers).
- **Done** fast-close (list check icon + drawer button): work done + times,
  server-stamped completed/progress, audit event. Breakdowns also need
  Problem/Cause/Action codes.
- Foreman sign-off section after the report; printed job card shows work done;
  Excel export carries Work Done / Cause columns.

## Gaps found
1. **Discoverability**: the report is the second long section of a long drawer;
   classification/admin fields come before "Work done". On a phone the artisan
   scrolls a lot to reach their one job.
2. **One artisan per job**: a single name/report/signature slot. A second
   artisan on the same job overwrites the first artisan's account.
3. No structured per-artisan history (who did what, when) for the record.

## Design
Append-only **artisan entries**: each artisan adds their own entry (name, what
they did, optional cause, started/finished, date, signature) without touching
anyone else's. The existing single Artisan report stays as the job's summary
record (measures/foreman flow unchanged).

- New table `work_order_artisan_entries` (migration
  `supabase_m_work_order_artisan_entries.sql` in the backend repo, applied via MCP).
- API: `GET`/`POST /api/maintenance/work-orders/{id}/artisan-entries`
  (same access pattern as work order comments: any signed-in user above viewer
  may add; viewer-scope visibility enforced; audit event per entry).
- UI: "Artisan entries" section at the top of the work order drawer, right
  after the request/downtime: entries list (oldest first) + a short
  "Add my entry" form (name prefilled from the allocated artisan / last used).
- Print: job card lists the entries under Work done.
- No change to statuses, measures, sign-off rules, or exports (v1).

## Workflow
```mermaid
flowchart LR
  A[Artisan opens work order] --> B[Artisan entries: add my entry]
  B --> C[Entry saved, listed for everyone]
  C --> D[Artisan report summary / Done close]
  D --> E[Foreman sign-off]
```

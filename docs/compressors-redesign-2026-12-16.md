# Compressors rebuild — requirements, model, workflow (2026-12-16)

Owner: "the compressors module isn't as straightforward to use — start it from scratch:
requirements analysis, plan/model, workflow diagram, then build."

## 1. Requirements analysis

### What the module is for (the daily job)
1. See the fleet at a glance: which compressors exist, where they are, running or not.
2. Record today's meter readings: cumulative running hours + loaded hours per unit.
3. Know what service is coming: next service interval and hours left, per unit.
4. Record a completed service when it is done.
5. Occasionally: add a compressor to tracking, change its status, fix a reading,
   remove a unit that no longer exists, export the register.

### Who uses it
- The person doing the daily round (reads meters, records readings on phone/desktop).
- Supervisors checking services due and fleet state.

### What was wrong with the old module (from the audit)
- Five parallel views (Floor / Month / Services / Analytics / Fleet) plus a separate
  Unit view and a drawer — six ways to move around for three jobs.
- A bespoke "floor" presentation (3D-ish pods, fan animations, chimes, floor signals)
  unlike every other module; a pods/list layout toggle added another choice.
- No text search; filtering was location + status only.
- "Add compressor" bounced the user to the Equipment register with no explanation.
- No delete in the UI although the backend supports it.
- Status filtering was hidden inside metric tiles.
- The data hook fetched analytics/management sections on every visit and fetched
  every unit's full reading history up front (one request per compressor).

### Constraints that stay
- Identity (name, model, capacity, location) is owned by the Equipment register;
  a tracked compressor extends a register unit (`equipment_id`, `equipment_code`).
  Updates to register-owned fields are ignored by the backend.
- Readings are cumulative meter totals per date; the backend validates them and
  the frontend re-checks (loaded ≤ running, never below the previous reading).
- Service intervals: 400 / 800 / 1000 / 2000 / 4000 / 8000 running hours.
- Backend is already complete (register CRUD incl. delete, cumulative daily
  readings, service records, service-due list, import/export). **No backend
  change is needed**; this rebuild is frontend-only.

## 2. Data model (existing backend — unchanged)

```
Equipment register unit ──(equipment_id)──► Compressor (tracked)
  name, model, capacity, location            status: running|standby|maintenance…
  equipment_code (e.g. "CMP 01")             total_running_hours, total_loaded_hours
                                             initial_total_running/loaded, color

Compressor ──1..n──► Daily reading (per date)
                       total_running_hours, total_loaded_hours (cumulative)
                       pressure, temperature, notes

Compressor ──1..n──► Service record
                       service_type ("2000 Hour Service"), service_date,
                       running_hours_at_service, description, is_completed
```

Endpoints used by the new UI:
`GET /compressors`, `POST /compressors {equipment_id,…}`, `PUT /compressors/{id}`,
`PATCH /compressors/{id}/status`, `DELETE /compressors/{id}`,
`POST /daily-entries/cumulative`, `GET /readings/date/{date}`,
`GET /readings/{id}/detailed`, `GET /service-due`, `POST /service-records`,
plus `GET /api/equipment` for the add dialog's unit list.

## 3. Workflow diagram

```mermaid
flowchart TD
  A[Open Compressors] --> B{Register loaded?}
  B -->|no, loading| B1[Calm loading state]
  B -->|failed| B2[Error panel + Retry — never an empty list]
  B -->|yes| C[Register: search + status filter + date]
  C --> D[Services due strip if any]
  C --> E[Click a compressor]
  E --> F[Detail drawer]
  F --> G[Record reading for the chosen date]
  F --> H[Change status]
  F --> I[Record service at current meter]
  F --> J[Edit tracking details / Remove]
  C --> K[Add compressor]
  K --> L[Choose an untracked Equipment unit]
  L --> M[Initial hours + status → tracking starts]
  G --> N[Register refreshes: meters, today state, next service]
  I --> N
  H --> N
```

## 4. UX plan (ultra-simple, one page)

One screen, the same register pattern as Employees/Equipment:
- Header: title + count, date picker (default today), Excel download, **Add compressor**.
- Toolbar: search (name/code/model/location), status filter (All/Running/Standby/Maintenance),
  cards/table toggle.
- Table columns: Compressor · Location · Status · Running h · Loaded h · Next service · Today.
  Mobile: the same information as stacked cards.
- A single quiet "Services due" strip appears only when services are due within 30 days.
- Row click opens the detail drawer (the app's standard sheet): facts, reading form
  (running, loaded, pressure, temperature, notes) with the previous reading shown,
  status segmented control, "Record service" for the next interval, recent readings,
  edit tracking details, remove (confirmed).
- Add dialog: searchable list of Equipment units not yet tracked → initial hours + status.

### Removed by design
Floor pods and floor CSS, fan/chime signals, layout toggle, Month/Analytics/Fleet/
Services tabs (backend analytics endpoints remain available), metric-tile filters,
per-unit history preload (history loads when a drawer opens; the page asks for
today's readings in one call).

## 5. Verification
Unit tests for the hook and drawer; route spec rewritten for the new flows
(search, drawer reading save, status, add-from-register, delete, services strip);
tsc/eslint/docs/build gates; rendered check at desktop and mobile widths.

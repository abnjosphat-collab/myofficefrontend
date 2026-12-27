# NEC timesheet payroll rules — pointer

The canonical copy of this document lives in the **backend** repository:
[docs/NEC_TIMESHEET_RULES.md](https://github.com/abnjosphat-collab/myofficebackend/blob/main/docs/NEC_TIMESHEET_RULES.md)
(backend repo path: `docs/NEC_TIMESHEET_RULES.md`).

It covers the 13th–12th cycle, source inclusion of non-rejected leave and
overtime, night allowance (rostered hours plus qualifying extension
overtime), standby periods, worked holidays, and the 208h period totals.
Frontend implementation: `app/timesheets/calcTotals.ts`
(`calcEmployeeTotals`, `rosterNightAllowanceHours`) and
`mergeEffectiveTimesheets.ts` — change the rules there and in the backend
document together.

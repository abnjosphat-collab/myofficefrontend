# NEC timesheets UI — audit and redesign plan (2026-12-27)

Owner: "look at the NEC timesheet module — is the UI perfected? is it working
correctly? Rethink the UI from scratch, plan and build."

## Audit verdict (rendered evidence: route spec desktop + 390px screenshots)

**Working: yes.** The full `/timesheets` route spec passes (grid entry,
quick add/remove, drag-fill, bulk assign, entry dialog incl. validation and
callouts, person quick-view/cards, downloads, scan import, period notes,
empty/failed states, no page scroll at 390/820/844/1180).

**Perfected: no.** Measured defects:

1. **Phone toolbar collision (real bug).** At 390px the period block
   overlaps the trailing "Period notes" / "Download" actions ("31 days,
   13th to the 12th" runs under "Period notes"; "Current period" sits on
   Download). Cause: Toolbar inline=1 keeps the wide period block visible
   while trailing actions compete for the same row.
2. **Footer per-day sums disagree with the totals.** The "Period totals"
   row sums raw `regular + overtime` per day, which diverges from the
   bucket math (double-time days, holiday mirroring) shown in the totals
   columns directly above it.
3. **Day-header bulk assign is invisible.** Clicking a date header bulk-
   assigns the whole day, but the header looks like a static label.
4. **Permanent legend row** ("Leaves and overtime ✓ Approved ⏰ Pending")
   spends a full row above the grid on every visit.
5. **Stale rule wording** after the 2026-12-27 NEC rule confirmation:
   entry dialog holiday text, grid Night column title, and cell
   accessible titles still describe the old holiday/night rules.
6. **Toolbar chrome density.** Sort select, manual "Clear search", spacer
   and status text all compete in one row; search is truncated at desktop
   widths ("Search name, pos…").

What is already right and stays: the grid itself (sticky person column,
status cells with words not just colour, hover/touch affordances, drag-fill
with keyboard path), the person quick-view dialog (wide work surface with
day cards + quick-view table), the entry dialog structure, and the honest
loading/error states.

## Redesign (same surfaces, quieter frame — no engine change)

- **Header:** Bulk assign stays the one primary action. Import scans and
  Period notes move into the "More" menu (one menu, two quiet items).
- **Toolbar:** period navigation + search stay inline on phones
  (`inline={2}`); sort moves behind the Filters button on small screens;
  the manual clear button becomes the Toolbar's own filtered/clear pair.
  Trailing is Download only — nothing left to collide.
- **Status caption:** one quiet line under the toolbar carries the payable
  headline, fill progress, and the approval legend (moved out of the grid).
- **Grid:** footer per-day sums removed (period totals stay); day headers
  gain a small bulk-assign icon (hover/focus on desktop, always subtly
  present on touch, matching day-cell affordances); Night title and cell
  titles describe the confirmed rules.
- **Entry dialog:** wording updated for worked holidays (Normal retained
  plus 2.0×) and night extension overtime.
- **Person dialog stays a wide Dialog** (justified: 10-column quick-view
  table and day cards are a work surface, not a facts sheet; Drawer would
  cramp both).

## Verification

Route spec updated for the menu move and caption text; desktop + 390px
screenshots re-inspected; vitest (`app/timesheets`), tsc, eslint, build.

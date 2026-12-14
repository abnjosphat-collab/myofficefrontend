# Operator guide — using MyOffice day to day

For mine clerks, supervisors, artisans, and stores staff. This guide explains
what to do in the app. It does not cover changing the system itself — that
lives in the engineering docs (see [docs map](./README.md)).

## Signing in and out

- Use your work email and password. If you forget the password, use the
  forgot-password link on the sign-in screen. If you are locked out or your
  role looks wrong, ask an administrator; roles are assigned by management,
  not by you.
- Use **Sign out** when you hand the device over. The app keeps you signed in
  on this device until you sign out.

## Dates, times, and departments

- All dates and times are Zimbabwe (Harare) time, whatever the device clock
  says. Overtime for a future time cannot be saved — check the date and times.
- Your account is scoped to your department or cost centre. You only see your
  scope's registers. If something you expect is missing, ask an administrator
  about your scope before assuming it was deleted.

## When something does not load

- A spinner with "Still trying to reach the server" means the app is retrying
  on its own. Wait for it, or press **Try again**.
- "Could not load" with a Try again button means the list did not load. The
  figures already on screen stay up and are marked as possibly out of date.
  Press **Try again** when the connection is back.
- An empty list is different from a failed load: empty means the server
  answered and there is nothing there yet. A failure is never shown as empty.
- If a save is refused, the dialog stays open and says why (for example a
  missing required field, or staff missing from the register). Fix the reason
  and save again; your typed work is kept.

## Work orders and breakdowns

- Raise breakdowns as work orders with the outage times; raise planned work
  as planned jobs. Breakdown jobs need Problem, Cause, and Action codes to
  close.
- Artisans close their own jobs. A foreman signs off afterwards — closing and
  signing off are separate steps, and bulk-close skips jobs with no sign-off
  account, saying so per job.
- The in-app **Guide** tab inside Maintenance explains the flow step by step.
  Full rules: [WORK_ORDERS.md](./WORK_ORDERS.md).

## People, leave, and overtime

- Personnel holds the register: names, departments, employee numbers, trade
  sections, phone numbers, and work emails. Tap a phone number to dial it;
  tap an email to write to it.
- Overtime goes in by person and date. Bulk entry submits each person
  separately: if one person is refused (for example missing role or section),
  the others still save and the refused person stays listed for a retry.
- Time taken in lieu is recorded against the overtime it came from.

## PPE, tools, and stock

- PPE issue records the employee, item, quantity, and date; the matrix holds
  months-until-expiry per item. Expiring and expired items are counted on the
  PPE screen; a record with a broken expiry date now shows in the invalid
  count so it can be repaired.
- Tools move only through the Tools workspace: issue, return, and transfer
  are recorded against a person. A person who cannot take a tool (missing
  requirements) is refused with the reason on screen. Keep custody yours:
  record every move the same day.
- Stock issues and requisitions reference the item and quantity; keep the
  register and the physical stock in step.

## Downloads and printouts

- **Download** buttons produce Excel workbooks (register, by-section roster,
  timesheets, weekly summary). They are made in your browser from what is on
  screen, so filter first if you only need part of the register.
- If a download does not start, wait a few seconds and try again; on a slow
  connection the first workbook can take a while to build.

## Installing and updates (phones and tablets)

- The app can be added to a phone home screen from the browser menu. When a
  new version is available the app shows an update prompt; accept it and the
  app reloads into the new version. See [PWA_UPDATES.md](./PWA_UPDATES.md).

## Who helps when the app itself is wrong

- Note the screen, the date/time, and what you pressed. Screenshot the error
  message if there is one. Send that to the administrator — "it does not work"
  without the screen name is hard to trace.

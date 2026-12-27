// /timesheets: the NEC roster grid, leave and overtime laid over entered days, entering a day in the side panel, quick add and
// remove, bulk entry, fill across days (keyboard and tap-to-choose range), Next missing day, the register-only roster (no copy,
// no add-by-hand, the unclassified named), per-period notes, the person view on the same page (day cards or a quick-view table),
// downloads, and honest failure.
// Mock shapes mirror the real routers.
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = new Date();
// The NEC cycle the page opens on: up to the 16th, the 13th of last month to the 12th of this one; from the 17th, the next cycle (defaultPeriodMonth).
const opensOn = new Date(now.getFullYear(), now.getMonth() + (now.getDate() > 16 ? 1 : 0), 1);
const start = new Date(opensOn.getFullYear(), opensOn.getMonth() - 1, 13);
const end = new Date(opensOn.getFullYear(), opensOn.getMonth(), 12);
const days = []; for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) days.push(new Date(d));
const weekdays = days.map((d, i) => ({ d, i })).filter(x => x.d.getDay() >= 1 && x.d.getDay() <= 5);
const D = i => iso(days[i]);
const [w0, w1, w2, w3, w4, _w5] = weekdays.map(x => x.i);
const prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 13);

const EMP = [
  { id: 1, employee_id: 'C100', first_name: 'Ann', last_name: 'Alpha', designation: 'Fitter Class 1', department: 'Maintenance', employment_type: 'NEC' },
  { id: 2, employee_id: 'C200', first_name: 'Bob', last_name: 'Beta', designation: 'Electrician Class 1', department: 'Maintenance', employment_type: 'NEC' },
  { id: 3, employee_id: 'C300', first_name: 'Cy', last_name: 'Gamma', designation: 'Lamp Room Attendant', department: 'Lamp Room', employment_type: 'NEC' },
  { id: 4, employee_id: 'C400', first_name: 'Dee', last_name: 'Delta', designation: 'Foreman', department: 'Maintenance', employment_type: 'SALARIED' },
  { id: 5, employee_id: 'C500', first_name: 'Eve', last_name: 'Epsilon', designation: 'Welder', department: 'Workshop' },
  { id: 6, employee_id: 'C600', first_name: 'Gail', last_name: 'Greer', designation: 'Hoist Driver', department: 'Shaft', employment_type: 'NEC', archived: true },
];
const entry = (id, employee_id, date, over = {}) => ({ id, employee_id, date, status: 'work', start_time: '07:00', end_time: '17:00', regular_hours: 10, overtime_hours: 0, holiday_overtime_hours: 0, nightshift_hours: 0, standby_allowance: false, nightshift_allowance: false, total_hours: 10, notes: '', overtime_periods: [], callout_overtime_hours: 0, callout_count: 0, ...over });
const CURRENT = [entry(501, 1, D(w0)), entry(502, 1, D(w4), { callout_overtime_hours: 2.5, callout_count: 2 })];
const PREVIOUS = [entry(700, 1, iso(new Date(prevStart.getFullYear(), prevStart.getMonth(), prevStart.getDate() + w0))), entry(701, 1, iso(new Date(prevStart.getFullYear(), prevStart.getMonth(), prevStart.getDate() + w1)))];
let created = 0; let refuseEmployees = false; let concurrentRow = null;

const spec = {
  route: '/timesheets',
  h1: 'NEC timesheets',
  data: {
    '/api/employees': () => (refuseEmployees ? { __status: 403, body: { detail: 'Not allowed (fixture)' } } : EMP),
    '/api/timesheets': request => {
      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        if (body.expected_updated_at === null && concurrentRow && body.employee_id === concurrentRow.employee_id && body.date === concurrentRow.date) return { __status: 409, body: { detail: 'Someone else filled this day since you opened it. Reload to see their entry, then make yours again.' } };
        return { id: 900 + (created += 1), ...body };
      }
      const q = new URL(request.url()).searchParams;
      return q.get('start_date') === iso(prevStart) ? PREVIOUS : concurrentRow ? [...CURRENT, concurrentRow] : CURRENT;
    },
    'PATCH /api/timesheets/501': request => ({ ...CURRENT[0], ...request.postDataJSON() }),
    'PATCH /api/timesheets/502': request => ({ ...CURRENT[1], ...request.postDataJSON() }),
    'DELETE /api/timesheets/501': {},
    '/api/leaves': [{ id: 1, employee_id: 'C200', leave_type: 'annual', start_date: D(w2), end_date: D(w3), status: 'approved', reason: 'Family visit' }],
    '/api/overtime': [{ id: 1, employee_id: 'C100', overtime_type: 'regular', date: D(w1), start_time: '17:00', end_time: '19:00', hours: 2, status: 'pending', reason: 'Pump callout' }],
    '/api/standby': [],
    '/api/nec-timesheet-import/config': { requires_review_json_upload: true, extraction_provider: 'none' },
  },
  async ready(page, calls, { check, shot }) {
    const grid = page.getByRole('table', { name: /one row for each person/ });
    const cellOf = (who, i) => page.getByRole('button', { name: new RegExp(`^${who}, ${D(i)}`) });
    await grid.waitFor({ timeout: 10000 });
    check(await grid.getByRole('row').count() === 3 + 2, 'three NEC people, the header and the period totals row', String(await grid.getByRole('row').count()));
    check(await grid.getByText('Ann Alpha').isVisible() && !(await grid.getByText('Dee Delta').isVisible().catch(() => false)), 'the NEC roster shows its people only');
    check(/Leave/.test(await cellOf('Bob Beta', w2).textContent()) && /8/.test(await cellOf('Bob Beta', w2).textContent()), 'approved leave is laid over the grid as 8 hours of leave');
    check(await cellOf('Ann Alpha', w1).getByText('Pending').isVisible(), 'pending overtime is shown with its status in words');
    check(/10/.test(await cellOf('Ann Alpha', w0).textContent()), 'an entered day shows its hours');
    check(!(await page.getByText(/days filled/).isVisible().catch(() => false)), 'the roster header carries no payable or days-filled headline');
    await shot(page, 'grid@1440');

    // Next missing day jumps to the first arrived working day with no entry, naming the person and date, and opens its editor
    {
      const covered = new Set([`1:${D(w0)}`, `1:${D(w1)}`, `1:${D(w4)}`, `2:${D(w2)}`, `2:${D(w3)}`]);
      const todayStr = iso(new Date());
      const missingInOrder = EMP.slice(0, 3).flatMap(e => weekdays.map(x => ({ e, i: x.i }))).filter(({ e, i }) => D(i) <= todayStr && !covered.has(`${e.id}:${D(i)}`));
      if (missingInOrder.length > 0) {
        const first = missingInOrder[0];
        await page.getByRole('button', { name: 'Next missing day' }).click();
        const panel = page.getByRole('region', { name: 'Timesheet entry' });
        await panel.waitFor({ timeout: 5000 });
        check(await page.getByText(`Next missing: ${first.e.first_name} ${first.e.last_name},`).isVisible(), 'next missing names the person and date');
        check(await panel.getByText(first.e.first_name).first().isVisible(), 'next missing opens that person\'s day', `${first.e.first_name} ${D(first.i)}`);
        await panel.getByRole('button', { name: 'Close day editor' }).click();
        await panel.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
      } else {
        await page.getByRole('button', { name: 'Next missing day' }).click();
        check(await page.getByText(/No missing working days/).isVisible(), 'with every arrived day covered, next missing says so');
      }
    }

    // NEC only: no roster toggle, and salaried people are never listed
    check(!(await page.getByRole('button', { name: 'Salaried', exact: true }).isVisible().catch(() => false)), 'there is no salaried roster to switch to');
    check(!(await grid.getByText('Dee Delta').isVisible().catch(() => false)), 'a salaried person never appears on the NEC roster');
    await page.getByRole('searchbox').fill('cy');
    check(await grid.getByRole('row').count() === 1 + 2, 'search narrows the roster', String(await grid.getByRole('row').count()));
    await page.getByRole('searchbox').fill('');

    // the roster is the register: no add-by-hand, archived stays off, the unclassified are named
    check(!(await page.getByRole('button', { name: 'Add employees' }).isVisible().catch(() => false)), 'there is no add-by-hand escape hatch');
    check(!(await grid.getByText('Gail Greer').isVisible().catch(() => false)), 'an archived person never appears on the roster');
    check(!(await grid.getByText('Eve Epsilon').isVisible().catch(() => false)), 'a person with no employment type is on no roster');
    check(await page.getByText('1 person has no employment type').isVisible(), 'the unclassified are named in a notice');
    check(await page.getByText(/Eve Epsilon/).first().isVisible(), 'the notice names Eve Epsilon');
    await page.getByRole('button', { name: 'Dismiss the employment-type notice' }).click();
    check(!(await page.getByText('1 person has no employment type').isVisible().catch(() => false)), 'the notice dismisses');
    check(!(await page.getByText(/could not be matched to Personnel/).isVisible().catch(() => false)), 'fully matched module records raise no unmatched-records notice (F-6)');
    await shot(page, 'roster-register@1440');

    // enter a day
    await cellOf('Bob Beta', w0).click();
    const dlg = page.getByRole('region', { name: 'Timesheet entry' });
    await dlg.waitFor({ timeout: 5000 });
    check(await dlg.getByRole('button', { name: 'Standard shift', exact: true }).getAttribute('aria-pressed') === 'true', 'the day opens with its standard shift selected');
    check(!(await dlg.getByText('Callout overtime').isVisible().catch(() => false)), 'a day without callouts shows no callout section');
    await shot(page, 'entry@1440');
    const startBox = await dlg.getByLabel('Start time').boundingBox();
    check(!!startBox && startBox.width > 160, 'shift times have room to render in the panel (no clipped values)', startBox ? `${Math.round(startBox.width)}px` : 'no box');
    await dlg.getByRole('button', { name: 'Save entry' }).click();
    await dlg.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const post = calls.filter(c => c.method === 'POST' && c.pathname === '/api/timesheets').pop();
    check(post?.body.employee_id === 2 && post.body.date === D(w0) && post.body.status === 'work' && post.body.regular_hours === 10, 'saving a day sends the person, the date and the hours', JSON.stringify(post?.body).slice(0, 120));

    // Off is one tap, no dropdown hunt
    await cellOf('Bob Beta', w0).click();
    await dlg.waitFor({ timeout: 5000 });
    await dlg.getByRole('button', { name: 'Off', exact: true }).click();
    await dlg.getByText('0.00h', { exact: true }).waitFor({ timeout: 3000 });
    check(await dlg.getByText('0.00h', { exact: true }).isVisible(), 'Off zeroes the day at once');
    await dlg.getByRole('button', { name: 'Save entry' }).click();
    await dlg.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const offPost = calls.filter(c => (c.method === 'POST' || c.method === 'PATCH') && c.pathname.startsWith('/api/timesheets')).pop();
    check(offPost?.body.status === 'off' && offPost.body.regular_hours === 0, 'saving Off sends a zero-hour off entry', JSON.stringify(offPost?.body).slice(0, 120));

    // Save and next moves to this person's next missing day without closing
    await cellOf('Cy Gamma', w0).click();
    const nextPanel = page.getByRole('region', { name: 'Timesheet entry' });
    await nextPanel.waitFor({ timeout: 5000 });
    await nextPanel.getByRole('button', { name: 'Save and next' }).click();
    await page.waitForTimeout(600);
    const snPost = calls.filter(c => c.method === 'POST' && c.pathname === '/api/timesheets').pop();
    check(snPost?.body.employee_id === 3 && snPost.body.date === D(w0), 'Save and next writes the day it started from', JSON.stringify(snPost?.body).slice(0, 120));
    check(await nextPanel.getByText('Cy Gamma').first().isVisible().catch(() => false) || await page.getByText(/No more missing working days for Cy/).isVisible().catch(() => false), 'Save and next lands on the next missing day (or says there is none)');
    await nextPanel.getByRole('button', { name: 'Close day editor' }).click().catch(() => {});
    await nextPanel.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});

    // stored callouts show read-only and are kept on save
    await cellOf('Ann Alpha', w4).click();
    const co = page.getByRole('region', { name: 'Timesheet entry' });
    await co.waitFor({ timeout: 5000 });
    check(!(await co.getByLabel('Callout hours').isVisible().catch(() => false)), 'a day with callouts offers no callout inputs');
    check(await co.getByText('2.50h', { exact: true }).isVisible(), 'stored callout hours show read-only');
    await shot(page, 'entry-callouts@1440');
    await co.getByRole('button', { name: 'Save entry' }).click();
    await co.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const copatch = calls.filter(c => c.method === 'PATCH' && c.pathname === '/api/timesheets/502').pop();
    check(copatch?.body.callout_overtime_hours === 2.5 && copatch.body.callout_count === 2, 'saving keeps the stored callout values', JSON.stringify(copatch?.body).slice(0, 160));

    // quick add and quick remove
    await page.getByRole('button', { name: `Quick add a shift for Cy Gamma on ${D(w4)}` }).click({ force: true });
    await page.waitForTimeout(500);
    const quick = calls.filter(c => c.method === 'POST' && c.pathname === '/api/timesheets').pop();
    check(quick?.body.employee_id === 3 && quick.body.date === D(w4) && quick.body.regular_hours === 8, 'quick add writes the role\'s normal shift (8 hours for a lamp room attendant)', JSON.stringify(quick?.body).slice(0, 120));
    check(await page.getByText(/Saved 1 entry/).first().isVisible().catch(() => false), 'a write can be undone from its toast');
    await page.getByRole('button', { name: `Remove the entry for Ann Alpha on ${D(w0)}` }).click({ force: true });
    await page.waitForTimeout(500);
    check(calls.some(c => c.method === 'DELETE' && c.pathname === '/api/timesheets/501'), 'quick remove deletes that day\'s entry');

    // fill across days from the keyboard: Enter, two arrows, Enter
    const fill = page.getByRole('row').filter({ hasText: 'Cy Gamma' }).getByRole('button', { name: `Fill from ${D(w4)}` });
    const before = calls.filter(c => (c.method === 'POST' || c.method === 'PATCH') && c.pathname.startsWith('/api/timesheets')).length;
    await fill.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    check(await page.getByText(/Fill: 8h to 2 days/).isVisible(), 'the keyboard fill says what it will do');
    await shot(page, 'fill@1440');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const after = calls.filter(c => (c.method === 'POST' || c.method === 'PATCH') && c.pathname.startsWith('/api/timesheets')).length;
    check(after - before === 2, 'filling two days writes two entries', String(after - before));

    // tap (not drag) on a fill handle offers the range dialog; only missing days are written, entered/derived days are kept
    {
      const grip = page.getByRole('row').filter({ hasText: 'Ann Alpha' }).getByRole('button', { name: `Fill from ${D(w0)}` });
      await grip.click({ force: true });
      const range = page.getByRole('dialog', { name: 'Fill days for Ann Alpha' });
      await range.waitFor({ timeout: 5000 });
      await range.getByLabel('Fill through').click();
      const dayNum = `${days[w2].getDate()} `;
      const opts = page.getByRole('option');
      await opts.first().waitFor({ timeout: 5000 });
      for (let i = 0; i < await opts.count(); i++) {
        if ((await opts.nth(i).textContent())?.includes(dayNum)) { await opts.nth(i).click(); break; }
      }
      check(await range.getByText(/to fill/).isVisible(), 'the range dialog summarises the plan before applying');
      const rangeBefore = calls.filter(c => c.method === 'POST' && c.pathname === '/api/timesheets').length;
      await range.getByRole('button', { name: 'Fill missing days' }).click();
      await page.waitForTimeout(700);
      const rangePosts = calls.filter(c => c.method === 'POST' && c.pathname === '/api/timesheets').slice(rangeBefore);
      check(rangePosts.every(c => c.body.date !== D(w1)), 'a derived day in the range is kept, not overwritten');
      check(rangePosts.some(c => c.body.date === D(w2) && c.body.employee_id === 1), 'the missing day in the range is filled', JSON.stringify(rangePosts.map(c => c.body.date)));
      check(await page.getByText(/Filled \d+ day/).first().isVisible().catch(() => false), 'the range fill can be undone from its toast');
    }

    // one bulk assign action on the page; rows and the selection bar stay contextual
    check(await page.getByRole('button', { name: 'Bulk assign shifts' }).count() === 1, 'bulk assign is named once');
    check(await grid.getByRole('button', { name: /^Assign shifts for/ }).first().isVisible(), 'each row keeps its assign shortcut');
    check(!(await page.getByText('Entering the same shift for many people?').isVisible().catch(() => false)), 'no hint notice repeats the bulk action');
    await grid.getByRole('checkbox', { name: /Select Ann Alpha/ }).check();
    check(await page.getByText('1 employee selected').isVisible(), 'ticking a row raises the selection bar');
    await page.getByRole('button', { name: 'Assign or clear shifts' }).click();
    const selBulk = page.getByRole('dialog', { name: 'Bulk assign or clear shifts' });
    await selBulk.waitFor({ timeout: 5000 });
    check(await selBulk.getByText('Ann Alpha').isVisible(), 'the bar opens the dialog with the ticked person');
    await page.keyboard.press('Escape');
    await selBulk.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    await page.getByRole('button', { name: 'Clear selection' }).click();

    // bulk entry
    await page.getByRole('button', { name: 'Bulk assign shifts' }).first().click();
    const bulk = page.getByRole('dialog', { name: 'Bulk assign or clear shifts' });
    await bulk.waitFor({ timeout: 5000 });
    check(await bulk.getByText(/People \(\d+ selected\)/).isVisible(), 'the dialog opens on the people already in scope');
    check(await bulk.getByRole('heading', { name: 'Shift', exact: true }).isVisible(), 'the shift choice follows people and days');
    check(await bulk.getByText('Days').first().isVisible(), 'the days follow the people in one column');
    check(!(await bulk.getByText('Start time').first().isVisible().catch(() => false)), 'custom times stay hidden until Same times is chosen');
    await bulk.getByRole('button', { name: "Standard shift for each person's role" }).click();
    check(await bulk.getByText('1 person × 10 h').isVisible(), 'the role choice shows the live shift summary');
    await bulk.getByRole('button', { name: 'Same times for everyone' }).click();
    await bulk.getByRole('button', { name: 'Weekdays' }).click();
    check(await bulk.getByText(/already entered \(replaced\)|from Leave\/Overtime|empty \(created\)/).first().isVisible(), 'the scope summary breaks the targets down before Apply');
    if (await bulk.getByRole('button', { name: /^Clear \d+ entered/ }).count() > 0) {
      await bulk.getByRole('button', { name: /^Clear \d+ entered/ }).click();
      await bulk.getByText(/entered days?\?/).waitFor({ timeout: 5000 });
      check(await bulk.getByText(/entered days?\?/).isVisible(), 'Clear asks first and names the entered days it will delete');
      check(await bulk.getByText(/are kept\./).isVisible(), 'the confirmation says Leave/Overtime days are kept');
      await bulk.getByRole('button', { name: 'Keep them' }).click();
    }
    const applyBtn = bulk.getByRole('button', { name: /^Apply \d+ entries$/ });
    check(await applyBtn.isVisible(), 'choosing the weekdays prepares the entries');
    await shot(page, 'bulk@1440');
    const wd = weekdays.length;
    check((await applyBtn.textContent()).includes(String(wd)), `one entry for each weekday for the one person selected (${wd})`, await applyBtn.textContent());
    check(await bulk.getByText(`${wd} entries = 1 person × ${wd} days`).isVisible(), 'the footer explains the count as people × days');
    const bulkBefore = calls.filter(c => (c.method === 'POST' || c.method === 'PATCH') && c.pathname.startsWith('/api/timesheets')).length;
    await applyBtn.click();
    await page.waitForTimeout(900);
    const bulkAfter = calls.filter(c => (c.method === 'POST' || c.method === 'PATCH') && c.pathname.startsWith('/api/timesheets')).length;
    check(bulkAfter - bulkBefore >= wd - 1, 'applying writes the entries (days that already exist are updated)', String(bulkAfter - bulkBefore));
    await page.keyboard.press('Escape');
    await bulk.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});

    // the single-day panel points at bulk too
    await cellOf('Cy Gamma', w3).click();
    const entryDlg = page.getByRole('region', { name: 'Timesheet entry' });
    await entryDlg.waitFor({ timeout: 5000 });
    await entryDlg.getByRole('button', { name: 'Assign shifts in bulk instead' }).click();
    const linkBulk = page.getByRole('dialog', { name: 'Bulk assign or clear shifts' });
    await linkBulk.waitFor({ timeout: 5000 });
    check(await linkBulk.getByText('Cy Gamma').isVisible(), 'the entry link opens bulk for that person');
    await page.keyboard.press('Escape');
    await linkBulk.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});

    // period notes belong to their period (edited inside their dialog)
    const notesDlg = page.getByRole('dialog', { name: 'Period notes' });
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Period notes' }).click();
    await notesDlg.waitFor({ timeout: 5000 });
    await notesDlg.getByRole('textbox', { name: /^Ann Alpha/ }).fill('Covering for Bob');
    await page.keyboard.press('Escape');
    await notesDlg.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    await page.getByRole('button', { name: 'Previous period', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Period notes' }).click();
    await notesDlg.waitFor({ timeout: 5000 });
    check((await notesDlg.getByRole('textbox', { name: /^Ann Alpha/ }).inputValue().catch(() => '')) === '', 'the next period starts without the last period\'s notes');
    await page.keyboard.press('Escape');
    await notesDlg.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    await page.getByRole('button', { name: 'Next period', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Period notes' }).click();
    await notesDlg.waitFor({ timeout: 5000 });
    check((await notesDlg.getByRole('textbox', { name: /^Ann Alpha/ }).inputValue().catch(() => '')) === 'Covering for Bob', 'and the note is still there when you come back');
    await page.keyboard.press('Escape');
    await notesDlg.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});

    // copy previous is gone: periods differ, so each period is entered on its own
    check(!(await page.getByRole('button', { name: 'Copy previous period' }).isVisible().catch(() => false)), 'there is no copy-previous escape hatch');

    // download
    await page.getByRole('button', { name: 'Download' }).click();
    const dl = page.getByRole('dialog', { name: 'Download timesheet' });
    await dl.waitFor({ timeout: 5000 });
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), dl.getByRole('button', { name: 'Download' }).click()]);
    check(!!file && /^timesheet-nec-.*\.xlsx$/.test(file.suggestedFilename()), 'the Excel workbook downloads', file?.suggestedFilename());
    await file?.saveAs('node_modules/.cache/mo-audit/timesheet-export.xlsx').catch(() => {});

    // NEC import opens
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Import scans' }).click();
    const imp = page.getByRole('dialog', { name: 'Import scanned NEC timesheets' });
    await imp.waitFor({ timeout: 5000 });
    check(await imp.getByRole('button', { name: 'Start import for this period' }).isVisible(), 'the scan import opens on its first step');
    await shot(page, 'import@1440');
    await page.keyboard.press('Escape');
    await imp.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});

    // opening a person switches the same page to their view on the shared timesheet shells; Crew switches back
    await grid.getByRole('button', { name: "Open Ann Alpha's period" }).click();
    const perTable = page.getByRole('table', { name: "Ann Alpha's days" });
    await perTable.waitFor({ timeout: 5000 });
    check(await perTable.isVisible(), 'their days open as a quick-view table in the person view');
    await page.getByRole('tab', { name: 'Day cards' }).click();
    check(await page.getByRole('article').first().isVisible(), 'and as day cards');
    await shot(page, 'person@1440');
    // the day editor opens beside the person view, not stacked over a dialog
    await page.getByRole('tab', { name: 'Quick view' }).click();
    await perTable.getByRole('button', { name: /Edit|Add an entry/ }).first().click();
    const besidePanel = page.getByRole('region', { name: 'Timesheet entry' });
    check(await besidePanel.isVisible().catch(() => false), 'the editor opens beside the person view');
    await besidePanel.getByRole('button', { name: 'Close day editor' }).click().catch(() => {});
    await page.getByRole('button', { name: 'Crew', exact: true }).click();
    await grid.waitFor({ timeout: 5000 });
    check(await grid.isVisible(), 'Crew switches back to the roster grid');

    // F-4: a day opened empty, then filled by someone else meanwhile — saving must be
    // refused with the conflict reason (draft intact), not silently overwrite it.
    await cellOf('Ann Alpha', w2).click();
    const stalePanel = page.getByRole('region', { name: 'Timesheet entry' });
    await stalePanel.getByRole('button', { name: 'Save entry' }).waitFor({ timeout: 8000 });
    concurrentRow = entry(901, 1, D(w2), { regular_hours: 4, total_hours: 4, updated_at: '2026-12-13T09:00:00Z' });
    await stalePanel.getByRole('button', { name: 'Save entry' }).click();
    await stalePanel.getByText(/filled this day since you opened it/).waitFor({ timeout: 8000 });
    check(await stalePanel.getByText(/filled this day since you opened it/).isVisible(), 'a stale save on a meanwhile-filled day is refused with the reason');
    check(await stalePanel.getByRole('button', { name: 'Save entry' }).isVisible(), 'the draft stays open after the refusal');
    const stalePost = [...calls].reverse().find(c => c.method === 'POST' && c.pathname === '/api/timesheets');
    check(!!stalePost && 'expected_updated_at' in (stalePost.body || {}) && stalePost.body.expected_updated_at === null, 'the save carried the open-time expectation (null: day was empty at open)');
    concurrentRow = null;
    await stalePanel.getByRole('button', { name: 'Close day editor' }).click();

    // a refused background refresh says so and keeps the grid it already has (silent once, stated twice; a server outage is retried automatically instead)
    refuseEmployees = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(800);
    check(!(await page.getByText('The roster is unavailable').isVisible().catch(() => false)), 'the first failed background tick stays silent');
    // A background tick reuses the fresh snapshot for up to a minute (apiListCache), so the
    // refused refresh only fetches once that snapshot ages out; keep ticking until it does.
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline && !(await page.getByText('The roster is unavailable').isVisible().catch(() => false))) {
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await page.waitForTimeout(5000);
    }
    await page.getByText('The roster is unavailable').waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('The roster is unavailable').isVisible() && await page.getByText('Not allowed (fixture)').first().isVisible(), 'a refused refresh shows the reason');
    check(!(await grid.isVisible().catch(() => false)), 'and the grid the account may no longer see is cleared');
    refuseEmployees = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.waitForTimeout(800);
    check(!(await page.getByText('The roster is unavailable').isVisible().catch(() => false)), 'Try again clears it');
  },
  // F-1 regression: at 390px the person Quick view table must scroll inside its own
  // region, never widen the page. The narrow default is day cards, so open the
  // table explicitly rather than only testing the default view.
  async mobile(page, { check, shot }) {
    // Narrow opens on the person list with an Employee selector; pick Ann explicitly,
    // then choose the Quick view table (the narrow default tab is day cards).
    const empBox = page.getByRole('combobox', { name: 'Employee' });
    if (await empBox.isVisible().catch(() => false)) {
      await empBox.click();
      await page.getByRole('option', { name: /Ann Alpha/ }).click();
    } else {
      await page.getByRole('button', { name: "Open Ann Alpha's period" }).click();
    }
    await page.getByRole('tab', { name: 'Quick view' }).click();
    const table = page.getByRole('table', { name: "Ann Alpha's days" });
    await table.waitFor({ timeout: 5000 });
    check(await table.isVisible(), 'the Quick view table opens at 390px');
    const m = await page.evaluate(() => {
      const region = document.querySelector('table')?.closest('[role="region"]');
      return {
        overflowPx: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        regionScroll: region ? region.scrollWidth : 0,
        regionClient: region ? region.clientWidth : 0,
      };
    });
    check(m.overflowPx <= 0, 'opening the person table at 390px does not widen the page', `${m.overflowPx}px`);
    check(m.regionScroll > m.regionClient, 'the table itself scrolls inside its region at 390px', JSON.stringify(m));
    await shot(page, 'person-table@390');
  },
  empty: { data: { '/api/employees': [] }, text: 'No employees on this roster' },
};
export default spec;

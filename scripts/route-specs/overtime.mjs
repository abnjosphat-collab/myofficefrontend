// /overtime: requests (cards, table, filters, month and employee scope), detail, create/edit/bulk, delete, the signature step,
// insights (overview, analytics, patterns with the heatmap, causes) and the weekly summary. Mock shapes mirror the real router.
const pad = n => String(n).padStart(2, '0');
// The browser clock is pinned to this date (see `clock` below): the register defaults to the
// current month and edit saves refuse future-dated entries, so run-relative fixtures broke
// whenever the run day fell before a seeded day-of-month. Fixtures sit in frozen December 2026.
const SPEC_TODAY = new Date(2026, 11, 20);
const local = offset => { const d = new Date(SPEC_TODAY); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const inMonth = day => `2026-12-${pad(day)}`;
const row = (id, over = {}) => ({ id, employee_name: 'Jane Doe', employee_id: 'C1', position: 'Fitter', department: 'Mining', cost_centre: 'Engineering', overtime_type: 'regular', planning_status: 'planned', payout_method: 'cash', date: inMonth(2), start_time: '17:00', end_time: '20:00', hours: null, reason: 'Burnet daily checks', status: 'pending', contact_number: '', spares_used: [], created_at: `${inMonth(2)}T08:00:00Z`, ...over });
const RECORDS = [
  row(1),
  row(2, { employee_name: 'Bo Ng', employee_id: 'C2', overtime_type: 'weekend', date: inMonth(3), start_time: null, end_time: null, hours: 4, reason: '', status: 'approved', payout_method: 'lieu' }),
  // A legacy type the form no longer offers, unclassified planning, time in lieu, charged to another department.
  row(3, { employee_name: 'Cy Wu', employee_id: 'C3', overtime_type: 'emergency', planning_status: null, payout_method: 'lieu', cost_centre: 'Projects', date: inMonth(5), reason: 'Crusher breakdown' }),
  // A legacy record with no times, no hours and an unknown type must render rather than crash.
  { id: 4, employee_name: 'Dee Delta', employee_id: 'C4', position: 'Welder', overtime_type: 'mystery', date: inMonth(6), status: 'pending' },
];
const EMPLOYEES = [
  { id: 11, employee_id: 'C1', first_name: 'Jane', last_name: 'Doe', designation: 'Fitter', department: 'Mining', section: 'Mechanical', phone: '0771111111' },
  { id: 12, employee_id: 'C2', first_name: 'Bo', last_name: 'Ng', designation: 'Electrician', department: 'Mining', section: 'Electrical', phone: '0772222222', employment_type: 'NEC' },
  { id: 15, employee_id: 'C5', first_name: 'Eve', last_name: 'Epsilon', designation: 'Welder', department: 'Plant', section: 'Civil', phone: '0775555555' },
  { id: 16, employee_id: 'C6', first_name: 'Fay', last_name: 'Zeta', designation: 'Fitter', department: 'Plant', section: 'Mechanical', phone: '0776666666' },
];
const GRID = Array.from({ length: 24 }, () => Array(7).fill(0)); GRID[17][0] = 3; GRID[8][5] = 1.5;
const ANALYSIS = {
  summary: 'Most overtime is routine daily checks after the day shift.', total_hours: 7, total_instances: 3, employees_involved: 3, sections_involved: 2, avg_hours_per_instance: 2.3, avg_hours_per_employee: 2.3, double_time_pct: 57,
  top_reasons: [{ phrase: 'daily checks', count: 2, hours: 5 }, { phrase: 'crusher breakdown', count: 1, hours: 3 }],
  category_detail: [{ category: 'daily checks', instances: 2, hours: 5, avg_hours: 2.5, pct_of_total: 70, top_weekday: 'Mon', top_employee: 'Jane Doe', top_spare: null, records: [{ employee_name: 'Jane Doe', date: local(-2), hours: 3, reason: 'Burnet daily checks' }] }],
  top_machines: [{ name: 'Crusher', count: 1, hours: 3 }], top_employees: [], top_sections: [],
  weekly_series: [{ week: 'W1', hours: 2 }, { week: 'W2', hours: 5 }], trend_direction: 'worsening', trends: [{ metric: 'hours', direction: 'worsening', insight: 'Hours are rising week on week.', older_hours: 2, newer_hours: 5 }],
  hour_weekday_hours: GRID, weekday_labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], punch_records: { '17-0': [{ employee_name: 'Jane Doe', hours: 3, reason: 'Burnet daily checks', date: local(-2) }] },
  possible_causes: [{ title: 'Recurring after-shift checks', description: 'The same task is logged as overtime every week.', severity: 'high' }],
  recommendations: [{ priority: 'immediate', action: 'Roster the daily checks into the shift', rationale: 'It recurs on most days', target: 'Mechanical section' }],
  _records_analysed: 3, generated_at: '2026-12-20T08:00:00.000Z',
};
let failSave = false; let failAnalysis = false; let refuseFor = null; let takenLieu = null;

const spec = {
  route: '/overtime',
  h1: 'Overtime',
  clock: '2026-12-20T08:00:00',
  data: {
    '/api/overtime': request => (request.method() === 'POST'
      ? (refuseFor && request.postData()?.includes(refuseFor) ? { __status: 422, body: { detail: 'Position is required (fixture)' } } : { id: 99, ...request.postDataJSON() })
      : RECORDS),
    'POST /api/overtime/bulk-create': request => {
      const body = request.postDataJSON();
      const outcomes = body.people.map((p, i) => (refuseFor && p.employee_name === refuseFor)
        ? { ref: p.ref, employee_name: p.employee_name, outcome: 'failed', record: null, existing: null, reason: 'Position is required (fixture)' }
        : { ref: p.ref, employee_name: p.employee_name, outcome: 'saved', record: { id: 90 + i, employee_id: p.employee_id, employee_name: p.employee_name, position: p.position, department: p.department, overtime_type: body.overtime_type, date: body.date, start_time: body.start_time ?? null, end_time: body.end_time ?? null, hours: body.hours ?? null, reason: body.reason ?? '', status: 'pending' }, existing: null, reason: null });
      const counts = { saved: 0, already_saved: 0, needs_review: 0, failed: 0, uncertain: 0 };
      outcomes.forEach(o => { counts[o.outcome] += 1; });
      return { outcomes, counts };
    },
    'PATCH /api/overtime/2': request => (failSave ? { __status: 403, body: { detail: 'Manager role required (fixture)' } } : { ...RECORDS[1], ...request.postDataJSON() }),
    'DELETE /api/overtime/4': { __status: 403, body: { detail: 'Manager role required (fixture)' } },
    'DELETE /api/overtime/3': {},
    'POST /api/overtime/analyze': () => (failAnalysis ? { __status: 500, body: { detail: 'Analysis is down (fixture)' } } : ANALYSIS),
    'POST /api/overtime/bulk-edit': { succeeded: 4, failed: 0, errors: [], updated: RECORDS },
    '/api/leaves': () => (takenLieu ? [takenLieu] : []),
    'POST /api/overtime/2/take-as-leave': request => {
      const body = request.postDataJSON();
      takenLieu = { id: 9, overtime_id: 2, status: 'approved', start_date: body.start_date, end_date: body.end_date };
      return { created: true, leave: takenLieu };
    },
    '/api/employees': EMPLOYEES,
    '/api/signatures/my-levels': { designation: 'Engineering Manager', levels: [1, 2, 3] },
    '/api/spares': [{ id: 1, description: 'Bearing 6204', stock_code: 'B-6204', unit_price: 12.5, current_quantity: 4, category: 'Bearings' }],
  },
  async ready(page, calls, { check, shot }) {
    const dialog = name => page.getByRole('dialog', { name });
    const cards = page.getByRole('list', { name: 'Overtime requests' }).getByRole('button', { name: /^Open the request/ });
    check(await cards.count() === 4, 'four request cards (a legacy record with no times, hours or known type does not crash)', String(await cards.count()));
    check(await page.getByText('4.0h').first().isVisible() && await page.getByText('Hours only').first().isVisible(), 'an hours-only request shows its hours, and one with neither shows "Hours only"');
    await page.getByText('do not match the employee register').waitFor({ timeout: 5000 });
    check(await page.getByRole('button', { name: /^Delete \d+ unmatched/ }).isVisible(), 'the register notice offers to delete the unmatched requests');
    await shot(page, 'cards@1440');

    await page.getByRole('button', { name: /Overtime status.*\d+ pending/ }).click();
    await page.getByRole('menuitem', { name: /Pending/ }).click();
    for (let i = 0; i < 25 && (await cards.count()) !== 3; i += 1) await page.waitForTimeout(200);
    check(await cards.count() === 3, 'the status menu Pending row filters the register');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByRole('searchbox').fill('burnet');
    for (let i = 0; i < 25 && (await cards.count()) !== 1; i += 1) await page.waitForTimeout(200);
    check(await cards.count() === 1, 'search matches the reason');
    await page.getByRole('searchbox').fill('');

    // table: hours column uses the same hours as the detail, bulk bar counts pending, the signature step names what it will approve
    await page.getByRole('button', { name: 'Table view' }).click();
    const table = page.getByRole('table', { name: 'Overtime requests' });
    check(await table.getByRole('row').count() === 5 && await table.getByText('4.0h').isVisible(), 'the table lists the requests and shows hours-only records\' hours (it used to show a dash)');
    check((await table.getByRole('checkbox').count()) === 0, 'no tick boxes before select mode');
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await table.getByRole('checkbox', { name: 'Select all rows on this page' }).check();
    const bulk = page.getByRole('region', { name: 'Bulk actions' });
    const bulkText = (await bulk.textContent()) ?? '';
    check(bulkText.includes('4 selected') && bulkText.includes('3 pending'), 'the bulk bar says how many are pending');
    await bulk.getByRole('button', { name: 'Sign next level' }).click();
    await page.getByText(/Sign next level on 3 overtime requests/).first().waitFor({ timeout: 5000 });
    check(await page.getByText(/Sign next level on 3 overtime requests/).first().isVisible(), 'the signature step says what is being signed');
    await page.keyboard.press('Escape');
    check(!calls.some(c => c.pathname === '/api/overtime/bulk-status'), 'dismissing the signature step approves nothing');
    await bulk.getByRole('button', { name: 'Clear', exact: true }).click();

    // bulk edit: locked fields are never sent, decided records warn they need a manager
    await table.getByRole('checkbox', { name: 'Select all rows on this page' }).check();
    await bulk.getByRole('button', { name: 'Edit' }).click();
    const be = dialog('Edit 4 requests');
    await be.waitFor({ timeout: 5000 });
    check(await be.getByText('Some need a manager').isVisible(), 'the bulk editor warns that decided records need a manager');
    await be.getByRole('button', { name: 'Apply to selected' }).click();
    check(await be.getByText(/Unlock at least one field/).isVisible(), 'submitting fully locked explains itself');
    await be.getByRole('button', { name: 'Unlock Cost centre' }).click();
    await be.getByRole('combobox', { name: 'Cost centre' }).click();
    await page.getByRole('option', { name: 'Projects' }).click();
    await be.getByRole('button', { name: 'Apply to selected' }).click();
    await page.getByText('Updated 4 requests.').waitFor({ timeout: 5000 });
    await bulk.getByRole('button', { name: 'Done' }).click();
    const editCall = calls.filter(c => c.method === 'POST' && c.pathname === '/api/overtime/bulk-edit').pop();
    check(editCall?.body.cost_centre === 'Projects' && editCall?.body.ids.length === 4 && !('reason' in (editCall?.body ?? {})), 'bulk edit posts only the unlocked field for every selected id', JSON.stringify(editCall?.body).slice(0, 120));
    await page.getByRole('button', { name: 'Card view' }).click();

    // month and employee scope
    const monthPick = page.getByRole('combobox', { name: 'Filter by month' });
    await monthPick.click();
    await page.getByRole('option').nth(1).click();
    check(await page.getByRole('button', { name: 'Filters, 2 active' }).isVisible(), 'the month dropdown scopes the dates');
    await monthPick.click();
    await page.getByRole('option', { name: 'All months' }).click();
    check(await page.getByRole('button', { name: 'Filters' }).isVisible(), 'All months clears the dates');
    const empFilter = page.getByRole('combobox', { name: 'Employee' });
    await empFilter.click();
    await empFilter.fill('Bo');
    await page.getByRole('option', { name: /Bo Ng/ }).click();
    for (let i = 0; i < 25 && (await cards.count()) !== 1; i += 1) await page.waitForTimeout(200);
    check(await cards.count() === 1, 'choosing an employee shows only their requests');
    check(await page.getByRole('combobox', { name: 'Employee' }).count() === 0, 'only one employee can be filtered at a time');
    const stats = page.getByRole('region', { name: 'Quick stats for Bo Ng' });
    check(await stats.getByText('4.0h').first().isVisible() && await stats.getByText('Planned', { exact: true }).isVisible(), 'the pick shows quick stats for that person');

    // monthly overtime download: Bo Ng is NEC on the register, so his cycle opens automatically on the
    // NEC 13th–12th period (ending on the 12th) — no switch click needed. The buttons say "this person"
    // so the slip cannot be confused with the toolbar's all-overtime Excel.
    const monthly = page.getByRole('region', { name: 'Monthly overtime download' });
    check(await monthly.isVisible(), 'the picked person gets the monthly overtime download');
    check(await monthly.getByText(/– 12 /).first().isVisible(), 'an NEC employee opens automatically on the 13th-to-12th cycle', await monthly.innerText());
    check(await page.getByRole('button', { name: 'All overtime (Excel)' }).isVisible(), 'the toolbar download says it covers all overtime');
    // prev/next period stepping walks the NEC cycles (13th–12th) one month at a time, both ways.
    const periodText = async () => (await monthly.getByRole('status').innerText()).trim();
    const autoPeriod = await periodText();
    await monthly.getByRole('button', { name: 'Previous period' }).click();
    const prevPeriod = await periodText();
    check(prevPeriod !== autoPeriod && /13 [A-Z][a-z]{2} \d{4} – 12 [A-Z][a-z]{2} \d{4}/.test(prevPeriod), 'Previous period steps to the earlier 13th–12th cycle', `${autoPeriod} -> ${prevPeriod}`);
    await monthly.getByRole('button', { name: 'Previous period' }).click();
    const prev2Period = await periodText();
    check(prev2Period !== prevPeriod && /13 [A-Z][a-z]{2} \d{4} – 12 [A-Z][a-z]{2} \d{4}/.test(prev2Period), 'Previous period steps back again', prev2Period);
    await monthly.getByRole('button', { name: 'Next period' }).click();
    await monthly.getByRole('button', { name: 'Next period' }).click();
    check((await periodText()) === autoPeriod, 'Next period twice returns to the automatic period', await periodText());
    const [pdfDl] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      monthly.getByRole('button', { name: /PDF · this person/ }).click(),
    ]);
    check(pdfDl.suggestedFilename().endsWith('.pdf') && pdfDl.suggestedFilename().includes('C2'), 'the NEC-cycle PDF downloads for Bo Ng', pdfDl.suggestedFilename());
    await monthly.getByRole('group', { name: 'Overtime cycle' }).getByRole('button', { name: /NEC/ }).click();
    await monthly.getByLabel('Month').fill('2026-12');
    check(await monthly.getByText(/NEC cycle \(13th–12th\)|to the 12th|–/).first().isVisible(), 'the NEC cycle names its 13th-to-12th period');
    const [xlsDl] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      monthly.getByRole('button', { name: /Excel · this person/ }).click(),
    ]);
    check(xlsDl.suggestedFilename().endsWith('.xlsx') && xlsDl.suggestedFilename().includes('C2'), 'the NEC-cycle Excel downloads for Bo Ng', xlsDl.suggestedFilename());
    await page.getByRole('button', { name: 'Clear filters' }).click();

    // detail
    await page.getByRole('button', { name: /^Open the request from Jane Doe/ }).click();
    const det = dialog('Jane Doe');
    await det.waitFor({ timeout: 5000 });
    check(await det.getByText('3.0 hours').isVisible() && await det.getByText('17:00 to 20:00').isVisible() && await det.getByRole('button', { name: 'Sign Foreman signature' }).isVisible(), 'the detail shows the time, duration and the pending actions');
    await shot(page, 'detail@1440');
    await page.keyboard.press('Escape');

    // edit: switching an hours-only request to times must clear the stored hours; a refusal shows its reason
    await page.getByRole('button', { name: /^Edit the request from Bo Ng/ }).click();
    const ed = dialog('Edit overtime request');
    await ed.waitFor({ timeout: 5000 });
    check(await ed.getByRole('checkbox', { name: /Just enter the hours/ }).isChecked(), 'an hours-only request reopens in hours mode');
    check(await ed.getByText(/needs a manager/).isVisible(), 'editing an approved request says it needs a manager');
    await ed.getByRole('checkbox', { name: /Just enter the hours/ }).uncheck();
    failSave = true;
    await ed.getByRole('button', { name: 'Save changes' }).click();
    await ed.getByText('Manager role required (fixture)').waitFor({ timeout: 5000 }).catch(() => {});
    check(await ed.getByText('Manager role required (fixture)').isVisible(), 'a refused save shows the server\'s reason and keeps the dialog');
    failSave = false;
    await ed.getByRole('button', { name: 'Save changes' }).click();
    await ed.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const patch = calls.filter(c => c.method === 'PATCH' && c.pathname === '/api/overtime/2').pop();
    check(patch?.body.hours === null && patch.body.start_time === '17:00' && patch.body.end_time === '20:00', 'saving times clears the old hours, so they cannot win over the times', JSON.stringify(patch?.body).slice(0, 160));

    // delete confirms; a refusal shows the reason
    await page.getByRole('button', { name: /^Delete the request from Dee Delta/ }).click();
    const c1 = page.getByRole('alertdialog');
    await c1.waitFor({ timeout: 5000 });
    await c1.getByRole('button', { name: 'Cancel' }).click();
    check(!calls.some(c => c.method === 'DELETE'), 'cancelling the confirmation deletes nothing');
    await page.getByRole('button', { name: /^Delete the request from Dee Delta/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText(/Manager role required/).first().waitFor({ timeout: 5000 }).catch(() => {});
    check(await page.getByText(/The request was not deleted: Manager role required/).isVisible(), 'a refused delete shows the server\'s reason');

    // lieu: an approved lieu request offers mark-as-taken; the taken leave links back and the button is gone
    await page.getByRole('button', { name: /^Open the request from Bo Ng/ }).click();
    const lieu = dialog('Bo Ng');
    await lieu.waitFor({ timeout: 5000 });
    check(await lieu.getByText('To be taken as leave').isVisible(), 'an approved lieu request says it is still to be taken');
    check(await lieu.getByRole('button', { name: 'Mark as leave taken' }).isVisible(), 'and offers to mark the leave taken');
    await lieu.getByRole('button', { name: 'Mark as leave taken' }).click();
    const take = dialog('Mark as leave taken');
    await take.waitFor({ timeout: 5000 });
    check((await take.getByLabel('First day').inputValue()) === inMonth(3) && (await take.getByLabel('Last day').inputValue()) === inMonth(3), 'the taken days default to the overtime date');
    await take.getByLabel('First day').fill(local(-1));
    await take.getByLabel('Last day').fill(local(-1));
    await take.getByRole('button', { name: 'Record leave taken' }).click();
    await page.getByText('Leave recorded in the Leaves module.').waitFor({ timeout: 5000 });
    const takeCall = calls.filter(c => c.method === 'POST' && c.pathname === '/api/overtime/2/take-as-leave').pop();
    check(takeCall?.body.start_date === local(-1) && takeCall?.body.end_date === local(-1), 'marking taken posts the taken range', JSON.stringify(takeCall?.body));
    await take.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    check(await lieu.getByText(/Leave taken/).isVisible() && await lieu.getByRole('button', { name: 'Mark as leave taken' }).count() === 0, 'the detail then shows the taken leave instead of the button');
    await shot(page, 'lieu-taken@1440');
    await page.keyboard.press('Escape');

    // bulk entry: one reconciling submit; the refused person stays with the reason, the saved one leaves the list
    await page.getByRole('button', { name: 'Overtime for several people' }).click();
    const bk = dialog('Overtime for several people');
    await bk.waitFor({ timeout: 5000 });
    await bk.getByRole('button', { name: 'Submit' }).click();
    check(await bk.getByText('Add at least one employee.').isVisible(), 'submitting with nobody chosen is explained');
    for (const who of [/Eve Epsilon/, /Fay Zeta/]) { await bk.getByRole('checkbox', { name: who }).click(); }
    check(await bk.getByText(/2 picked\./).isVisible(), 'ticked names show a picked count');
    await bk.getByLabel('Date').fill(local(-1)); // yesterday: today's default 17:00-20:00 may still be in the future
    refuseFor = 'Fay Zeta';
    await bk.getByRole('button', { name: 'Submit 2 requests' }).click();
    await bk.getByText(/1 saved · 1 not saved/).waitFor({ timeout: 8000 }).catch(() => {});
    check(await bk.getByText(/Fay Zeta — not saved: Position is required \(fixture\)/).isVisible() && await bk.getByRole('button', { name: 'Submit 1 request' }).isVisible(), 'the bulk summary is compact and the refused person is named with the reason, only they stay for a retry');
    await shot(page, 'bulk-error@1440');
    refuseFor = null;
    await bk.getByRole('button', { name: 'Cancel' }).click();
    check(await page.getByRole('alertdialog').isVisible(), 'cancelling with an unsaved refused person asks first');
    await page.getByRole('button', { name: 'Discard changes' }).click();

    // insights
    await page.getByRole('tab', { name: 'Insights' }).click();
    check(await page.getByText('Total hours').first().isVisible() && await page.getByRole('heading', { name: 'Top employees' }).isVisible(), 'the overview shows the headline numbers and top employees');
    await shot(page, 'insights@1440');
    await page.getByRole('tab', { name: 'Analytics' }).click();
    check(await page.getByRole('heading', { name: 'By overtime type' }).isVisible() && await page.getByRole('heading', { name: 'By weekday' }).isVisible(), 'analytics lists types, statuses, sections and weekdays');
    await page.getByRole('tab', { name: 'Patterns' }).click();
    await page.getByRole('heading', { name: 'Most common reasons' }).waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('Most overtime is routine').isVisible() && await page.getByRole('heading', { name: 'When overtime happens' }).isVisible(), 'patterns show the analysis summary and the heatmap');
    await page.getByRole('button', { name: /^Mon 17:00, 3\.0 hours/ }).click();
    check(await page.getByRole('region', { name: 'Entries for the chosen cell' }).getByText('Jane Doe').isVisible(), 'choosing a heatmap cell lists the entries behind it');
    await shot(page, 'patterns@1440');
    await page.getByRole('tab', { name: 'Causes and actions' }).click();
    check(await page.getByText('Recurring after-shift checks').isVisible() && await page.getByText('Roster the daily checks into the shift').isVisible(), 'causes and actions are listed with their severity and priority in words');
    failAnalysis = true;
    await page.getByRole('button', { name: 'Run the analysis again' }).click();
    await page.getByText(/The analysis could not be refreshed/).waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText(/Analysis is down \(fixture\)/).isVisible(), 'a failed re-run keeps the last result and says why');
    failAnalysis = false;

    // weekly summary
    await page.getByRole('tab', { name: 'Weekly summary' }).click();
    await page.getByLabel('From', { exact: true }).fill(local(-30));
    await page.getByLabel('To', { exact: true }).fill(local(0));
    const grid = page.getByRole('table', { name: /^Overtime hours per person per day/ });
    await grid.waitFor({ timeout: 5000 });
    check(await page.getByText(/leaves out 1 record charged to another department/).isVisible(), 'other cost centres are left out and the summary says so');
    check(await page.getByRole('heading', { name: 'Main reason, by person' }).isVisible() && await page.getByRole('heading', { name: 'Overtime by person' }).isVisible(), 'each person\'s main reason and entries are listed');
    await shot(page, 'weekly@1440');
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), page.getByRole('button', { name: 'Download Excel' }).click()]);
    check(!!download && /OT_Weekly_Summary/.test(download.suggestedFilename()), 'Download Excel produces the workbook', download?.suggestedFilename());
  },
  async extra(page, calls, { check, shot }) {
    await page.getByRole('tab', { name: 'Records', exact: true }).click();
    let deletes = 0; let detailReads = 0;
    await page.route('**/api/overtime/3', async route => {
      if (route.request().method() === 'DELETE') { deletes += 1; await route.abort('failed'); }
      else { detailReads += 1; await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ detail: 'Overtime not found' }) }); }
    });
    const before = calls.filter(c => c.method === 'GET' && c.pathname === '/api/overtime').length;
    await page.getByRole('button', { name: /^Delete the request from Cy Wu/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByText('Request deleted.', { exact: true }).waitFor();
    check(deletes === 1 && detailReads === 1, 'a lost delete response is reconciled by one detail read, without repeating DELETE');
    check(await page.getByRole('button', { name: /^Delete the request from Cy Wu/ }).count() === 0, 'a confirmed missing request leaves the screen');
    check(calls.filter(c => c.method === 'GET' && c.pathname === '/api/overtime').length === before, 'deletion needs no whole-register reload');
    await shot(page, 'reconciled-delete@1440');
  },
  create: {
    confirmedLocal: true,
    open: 'New request', dialog: 'New overtime request', path: '/api/overtime', submit: 'Submit request',
    requiredText: 'Enter the employee name.',
    async fill(dialog, page) {
      const pickBox = dialog.getByRole('combobox', { name: /^Pick an employee/ });
      await pickBox.click();
      await pickBox.fill('Eve');
      await page.getByRole('option', { name: /Eve Epsilon/ }).click();
      await dialog.getByLabel('Date').fill(local(-1));
      // The run day varies: on a public holiday the form opens preset to Holiday 07:00-17:00, so set
      // the type and times this check asserts explicitly instead of inheriting the day's preset.
      const typeBox = dialog.getByRole('combobox', { name: 'Overtime type' });
      await typeBox.click();
      await page.getByRole('option', { name: 'Regular', exact: true }).click();
      await dialog.getByLabel(/^Start time/).fill('17:00');
      await dialog.getByLabel(/^End time/).fill('20:00');
      await dialog.getByLabel(/^Reason/).fill('Replace conveyor belt');
    },
    async kept(dialog) { return (await dialog.getByLabel(/^Employee ID/).inputValue()) === 'C5' && (await dialog.getByLabel(/^Reason/).inputValue()) === 'Replace conveyor belt'; },
    body: b => b.employee_id === 'C5' && b.employee_name === 'Eve Epsilon' && b.position === 'Welder' && b.reason === 'Replace conveyor belt' && b.start_time === '17:00' && b.end_time === '20:00' && !('hours' in b) && b.planning_status === 'planned' && b.payout_method === 'cash' && b.cost_centre === 'Engineering' && !('status' in b) && !('applied_date' in b),
  },
  empty: { data: { '/api/overtime': [] }, text: 'No overtime requests match' },
  failing: { paths: ['/api/overtime'], text: 'Overtime requests could not be loaded', notShown: ['No overtime requests yet'], async recovered(page, { check }) { check(await page.getByRole('list', { name: 'Overtime requests' }).getByRole('button').first().isVisible(), 'Try again loads the register'); } },
};
export default spec;

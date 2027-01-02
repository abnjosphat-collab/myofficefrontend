// /compressors: the rebuilt register — table rows for the fleet (a legacy record with no totals included),
// search and status filtering, the services-due strip, the detail drawer (invalid reading refused, valid one
// saved for the chosen day, status change, record a service), add-from-register, and removal.
const pad = n => String(n).padStart(2, '0');
const local = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const TODAY = local(0);
const COMPRESSORS = [
  { id: 1, name: 'Compressor One', model: 'GA37', capacity: '37 kW', location: 'Main Plant', status: 'running', total_running_hours: 990, total_loaded_hours: 700, initial_total_running: 0, initial_total_loaded: 0, equipment_id: 11, equipment_code: 'CMP 01' },
  { id: 2, name: 'Compressor Two', model: 'GA55', capacity: '55 kW', location: 'Plant B', status: 'standby', total_running_hours: 2500, total_loaded_hours: 1800, initial_total_running: 0, initial_total_loaded: 0, equipment_id: 12, equipment_code: 'CMP 02' },
  { id: 3, name: 'Compressor Legacy', model: 'Old', capacity: '', location: 'Plant B', status: 'offline', total_running_hours: null, total_loaded_hours: null, equipment_id: 13, equipment_code: 'CMP 03' },
];
const readings = (date, run, load, daily) => ({ success: true, data: [{ date, total_running_hours: run, total_loaded_hours: load, ...(daily ? { daily_running_hours: daily[0], daily_loaded_hours: daily[1] } : {}) }] });
const spec = {
  route: '/compressors',
  h1: 'Compressors',
  data: {
    '/api/compressors/compressors': COMPRESSORS,
    'PATCH /api/compressors/compressors/2/status': {},
    '/api/compressors/readings/1/detailed': readings(local(-1), 980, 695),
    '/api/compressors/readings/2/detailed': readings(TODAY, 2500, 1800, [15, 10]),
    '/api/compressors/readings/3/detailed': { __status: 500, body: { detail: 'History unavailable' } },
    [`/api/compressors/readings/date/${TODAY}`]: { success: true, data: [{ compressor_id: 2, date: TODAY, total_running_hours: 2500, total_loaded_hours: 1800 }], count: 1 },
    '/api/compressors/service-due': [{ compressor_id: 1, compressor_name: 'Compressor One', service_interval: 1000, current_hours: 990, next_service_hours: 1000, hours_remaining: 10, days_remaining: 2, urgency: 'high' }],
    'POST /api/compressors/daily-entries/cumulative': { data: { total_running_hours: 995, total_loaded_hours: 702 } },
    '/api/compressors/readings/month': {
      month: TODAY.slice(0, 7), days_in_month: 31, milestones: [400, 800, 1000, 2000, 4000, 8000],
      units: [
        { compressor_id: 1, name: 'Compressor One', status: 'running', initial_running: 0, initial_loaded: 0, predecessor: { date: local(-1), total_running_hours: 980, total_loaded_hours: 695 }, readings: [], completions: [] },
        { compressor_id: 2, name: 'Compressor Two', status: 'standby', initial_running: 0, initial_loaded: 0, predecessor: { date: local(-1), total_running_hours: 2485, total_loaded_hours: 1790 }, readings: [{ date: TODAY, total_running_hours: 2500, total_loaded_hours: 1800, updated_at: 'stamp-today' }], completions: [{ at_hours: 2000, service_type: '2000 Hour Service' }] },
        { compressor_id: 3, name: 'Compressor Legacy', status: 'offline', initial_running: null, initial_loaded: null, predecessor: null, readings: [], completions: [] },
      ],
    },
    'POST /api/compressors/readings/day/batch': () => ({ success: true, date: TODAY, outcomes: [{ compressor_id: 1, status: 'saved', running: 995, loaded: 702 }] }),
    'POST /api/compressors/service-records': {},
    'POST /api/compressors/compressors': c => ({ id: 9, name: 'Compressor Nine', ...JSON.parse(c.postData()) }),
    'DELETE /api/compressors/compressors/3': {},
    '/api/equipment': [
      { id: 11, name: 'Compressor One', equipment_id: 'CMP 01', category: 'Compressors', location: 'Main Plant' },
      { id: 21, name: 'Compressor Nine', equipment_id: 'CMP 09', category: 'Compressors', model: 'GA75', location: 'Main Plant' },
      { id: 22, name: 'Booster Pump', equipment_id: 'PMP 22', category: 'Pumps', location: 'Plant B' },
    ],
  },
  async ready(page, calls, { check, shot }) {
    const table = page.getByRole('table', { name: 'Compressors' });
    await table.waitFor({ timeout: 5000 }).catch(() => {});
    check(await table.getByRole('row').count() === 4, 'the register lists three compressors (a legacy record with no totals does not crash it)');
    check(await table.getByText('Reading due').count() === 2, 'units without a reading for the day say Reading due');
    check(await table.getByText('Recorded', { exact: true }).count() === 1, 'only the unit already recorded today is marked recorded');
    check(await page.getByText(/1000 h service in 10 h/).isVisible(), 'the services-due strip names the next service and how far away it is');
    await shot(page, 'register@1440');

    // search narrows by name/code/model, and clearing restores
    await page.getByRole('searchbox').fill('ga55');
    check(await table.getByRole('row').count() === 2, 'search by model narrows the register');
    await page.getByRole('searchbox').fill('');
    check(await table.getByRole('row').count() === 4, 'clearing the search restores the register');
    // status filter narrows to running units
    await page.getByRole('button', { name: 'Running' }).click();
    check(await table.getByRole('row').count() === 2, 'the Running filter narrows the register');
    await page.getByRole('button', { name: 'All', exact: true }).click();

    // a legacy unit whose history fails says so in its drawer and cannot save
    await table.getByRole('row', { name: /Compressor Legacy/ }).click();
    const legacy = page.getByRole('dialog', { name: 'Compressor Legacy' });
    await legacy.waitFor({ timeout: 5000 });
    check(await legacy.getByText(/could not be loaded, so this reading cannot be checked yet/).isVisible(), 'a failed history load is stated in that compressor\'s drawer');
    check(await legacy.getByRole('button', { name: /Save reading/ }).isDisabled(), 'saving is blocked while the previous reading is unknown');
    await page.keyboard.press('Escape');
    await legacy.waitFor({ state: 'hidden' }).catch(() => {});

    // the daily reading: an invalid total is refused with the reason, a valid one is posted for the chosen day
    await table.getByRole('row', { name: /Compressor One/ }).click();
    const drawer = page.getByRole('dialog', { name: 'Compressor One' });
    await drawer.waitFor({ timeout: 5000 });
    check(await drawer.getByText('Previous 980.0 h').isVisible(), 'the drawer shows the previous reading to check against');
    await drawer.getByLabel('Running hours').fill('970');
    await drawer.getByRole('button', { name: /Save reading/ }).click();
    check(await drawer.getByText('Cannot be below the previous total of 980.0 h.').isVisible(), 'a total below the previous one is explained');
    check(!calls.some(c => c.method === 'POST' && c.pathname.includes('daily-entries')), 'an invalid reading is not sent');
    await drawer.getByLabel('Running hours').fill('995');
    await drawer.getByLabel('Loaded hours').fill('702');
    check(await drawer.getByText('+15.0', { exact: true }).isVisible(), 'the day\'s running hours are shown as they are typed');
    await shot(page, 'drawer@1440');
    await drawer.getByRole('button', { name: /Save reading/ }).click();
    await drawer.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const post = calls.filter(c => c.method === 'POST' && c.pathname.includes('daily-entries')).pop();
    check(post?.body.compressor_id === 1 && post.body.date === TODAY && post.body.current_total_running === 995 && post.body.current_total_loaded === 702, 'saving sends the cumulative totals for the chosen day', JSON.stringify(post?.body));
    check(!(await drawer.isVisible().catch(() => false)), 'the drawer closes after a save');

    // status change from the drawer
    await table.getByRole('row', { name: /Compressor Two/ }).click();
    const two = page.getByRole('dialog', { name: 'Compressor Two' });
    await two.waitFor({ timeout: 5000 });
    await two.getByRole('button', { name: 'Maintenance' }).click();
    await page.waitForTimeout(500);
    check(calls.some(c => c.method === 'PATCH' && c.pathname === '/api/compressors/compressors/2/status' && c.body?.status === 'maintenance'), 'a status change is sent');
    // record the next service at the current meter
    await two.getByRole('button', { name: /Record 4000 h service/ }).click();
    await page.waitForTimeout(500);
    const svc = calls.filter(c => c.method === 'POST' && c.pathname === '/api/compressors/service-records').pop();
    check(svc?.body?.compressor_id === 2 && svc?.body?.running_hours_at_service === 2500, 'recording a service stamps the current meter reading', JSON.stringify(svc?.body));
    await page.keyboard.press('Escape');
    await two.waitFor({ state: 'hidden' }).catch(() => {});

    // add: pick an untracked register unit, give starting hours, tracking starts
    await page.getByRole('button', { name: 'Add compressor' }).click();
    const add = page.getByRole('dialog', { name: 'Add compressor' });
    await add.waitFor({ timeout: 5000 });
    check(await add.getByText('Compressor Nine').isVisible(), 'the add dialog offers the untracked unit');
    check((await add.getByText('Compressor One').count()) === 0, 'already-tracked units are not offered again');
    await add.getByRole('radio', { name: /Compressor Nine/ }).click();
    await add.getByLabel('Starting running hours').fill('120');
    await add.getByLabel('Starting loaded hours').fill('80');
    await add.getByRole('button', { name: 'Start tracking' }).click();
    await add.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const added = calls.filter(c => c.method === 'POST' && c.pathname === '/api/compressors/compressors').pop();
    check(added?.body?.equipment_id === 21 && added.body.initial_total_running === 120 && added.body.status === 'standby', 'adding sends the chosen unit and its starting hours', JSON.stringify(added?.body));

    // remove: confirmed, one DELETE, gone from the register
    await table.getByRole('row', { name: /Compressor Legacy/ }).click();
    const leg2 = page.getByRole('dialog', { name: 'Compressor Legacy' });
    await leg2.waitFor({ timeout: 5000 });
    await leg2.getByText('Tracking details and removal').click();
    await leg2.getByRole('button', { name: 'Remove from tracking' }).click();
    const confirm = page.getByRole('alertdialog');
    await confirm.waitFor({ timeout: 5000 });
    await confirm.getByRole('button', { name: /Remove|Delete/ }).first().click();
    await page.waitForTimeout(600);
    check(calls.some(c => c.method === 'DELETE' && c.pathname === '/api/compressors/compressors/3'), 'removing sends one DELETE for that compressor');

    // Month view: type today's meters for one unit and save the day once — only the changed row is sent
    await page.getByRole('button', { name: 'Month view' }).click();
    await page.getByRole('button', { name: /Edit Compressor One readings/ }).first().waitFor({ timeout: 5000 });
    check(await page.getByText('Compressor Two').first().isVisible(), 'month shows the fleet');
    await page.getByRole('button', { name: /Edit Compressor One readings/ }).first().click();
    await page.getByLabel(/Compressor One running meter/).first().fill('995');
    await page.getByLabel(/Compressor One loaded meter/).first().fill('702');
    await page.getByRole('button', { name: /Save readings/ }).click();
    await page.waitForTimeout(600);
    const batch = calls.filter(c => c.method === 'POST' && c.pathname === '/api/compressors/readings/day/batch').pop();
    check(batch?.body?.date?.startsWith(TODAY.slice(0, 7)) && batch.body.readings?.length === 1
      && batch.body.readings[0].compressor_id === 1 && batch.body.readings[0].running === 995 && batch.body.readings[0].loaded === 702,
      'one save sends only the changed row for the chosen day', JSON.stringify(batch?.body));
    await shot(page, 'month@1440');
  },
};
export default spec;

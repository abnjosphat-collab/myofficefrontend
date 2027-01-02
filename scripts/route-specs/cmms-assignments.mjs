// /cmms/assignments: assignment register with person/contact/asset detail links.
const ASSIGNMENTS = [
  {
    id: 1, assignment_number: 54, contact_id: 1, employee_db_id: 1, employee_id: 'C1001',
    asset_id: 1, asset_text: 'Primary Crusher - Weekly PM - Fitter',
    work_order_text: 'Primary Crusher - Weekly PM - Fitter',
    starts_at: '2026-12-09T11:27:21+00:00', ends_at: '2026-12-09T12:27:21+00:00',
    assignment_status: 'Assigned', status_code: 'P',
  },
];
const paged = items => ({ items, total: items.length, page: 1, page_size: 25 });
const DETAIL = {
  assignment: ASSIGNMENTS[0],
  contact: { id: 1, employee_db_id: 1, employee_id: 'C1001', contact_code: 'PAM', emaint_number: 55, calendar: 'Default', category: 'Fitter', company: 'BRECKRIDGE' },
  asset: {
    id: 1, emaint_number: 901, asset_code: 'D-PP-44-CRU-001', description: 'Primary Crusher',
    asset_type: 'CRU', model_number: null, manufacturer: null, criticality: '1',
    department: 'Engineering', parent_asset_text: null, parent_asset_id: null,
    process_area: '44', available_status: 'Available', available_for_service: true,
    planned_production_time: '24', drive_size: null, equipment_id: 'EQ-CRUS', section: 'Projects',
  },
  employee: {
    id: 1, employee_id: 'C1001', employee_id_string: '', first_name: 'Pam', last_name: 'Moyo',
    designation: 'Fitter', department: 'Engineering', section: 'Projects',
    phone: '+263 77 111 111', email: 'pam.moyo@dallaglio.co.zw', archived: false,
  },
  scheduled_work_orders: [{ id: 1, emaint_number: 380, description: 'Primary Crusher - Weekly PM - Fitter', task_text: 'Primary Crusher - Weekly PM - Fitter', type_code: 'P', enabled: true, has_projections: true, projection_length: '30', projection_interval: 'd', suppression_days: '1', populate_children_assets: false, copy_custom_fields: true, schedule_interval: 'Week', schedule_interval_amount: '1', is_shadow: false, lead_time: null, align_based_on: null, start_time: null, asset_id: 1, asset_text: 'Primary Crusher' }],
};

const spec = {
  route: '/cmms/assignments',
  h1: 'CMMS Assignments',
  data: {
    '/api/cmms/assignments': request => (request.method() === 'POST' ? { id: 99 } : paged(ASSIGNMENTS)),
    '/api/cmms/assignments/1': DETAIL,
    '/api/cmms/filters': { asset_types: [], available_statuses: [], departments: [], manufacturers: [], criticalities: [], assignment_statuses: ['Assigned'] },
    '/api/cmms/summary': { assets: 2, parts: 1, contacts: 1, assignments: 1, scheduled_work_orders: 2, assignments_without_asset: 1 },
  },
  async ready(page, calls, { check }) {
    check(await page.getByText(/Weekly PM - Fitter/).first().isVisible(), 'assignment rows render');
    check(await page.getByRole('button', { name: /download/i }).first().isVisible(), 'XLSX download button renders');
    await page.getByRole('table', { name: 'CMMS assignments' }).getByRole('row', { name: /Weekly PM/ }).click();
    const drawer = page.getByRole('dialog', { name: /Weekly PM/ });
    await drawer.waitFor({ timeout: 5000 }).catch(() => {});
    check(await drawer.getByText('Pam Moyo').isVisible(), 'detail shows the person');
    check(await drawer.getByText('Open the CMMS asset').isVisible(), 'detail links the asset');
    await page.keyboard.press('Escape');
    // the without-an-asset filter (moved here from the old assets summary strip)
    const filtersBtn = page.getByRole('button', { name: /filters/i }).first();
    if ((await filtersBtn.count()) > 0) await filtersBtn.click().catch(() => {});
    const assetMatch = page.getByLabel('Filter by asset match');
    check((await assetMatch.count()) > 0 && (await assetMatch.innerText()).includes('Without an asset (1)'), 'without-an-asset filter shows its count');
    await assetMatch.selectOption('without');
    await page.waitForTimeout(500);
    check(calls.some(c => c.method === 'GET' && c.pathname === '/api/cmms/assignments' && String(c.search || '').includes('without_asset=true')), 'the filter asks the server for assignments without an asset');
  },
  empty: { data: { '/api/cmms/assignments': paged([]) }, text: 'No CMMS assignments yet' },
  failing: {
    paths: ['/api/cmms/assignments'], text: 'CMMS assignments could not be loaded', notShown: ['No CMMS assignments yet'],
    async recovered(page, { check }) { check(await page.getByText(/Weekly PM - Fitter/).first().isVisible(), 'Try again loads the assignments'); },
  },
};
export default spec;

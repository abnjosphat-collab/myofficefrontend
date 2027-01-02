// /cmms/assets: CMMS asset register (server-paged), detail drawer with
// children, fitted parts, assignments and the live equipment link.
const ASSETS = [
  {
    id: 1, emaint_number: 901, asset_code: 'D-PP-44-CRU-001', description: 'Primary Crusher',
    asset_type: 'CRU', model_number: null, manufacturer: null, criticality: '1',
    department: 'Engineering', parent_asset_text: null, parent_asset_id: null,
    process_area: '44', available_status: 'Available', available_for_service: true,
    planned_production_time: '24', drive_size: null, equipment_id: 'EQ-CRUS', section: 'Projects',
  },
  {
    id: 2, emaint_number: 902, asset_code: 'D-PP-44-CRU-002', description: 'Crusher Drive Motor',
    asset_type: 'MOT', model_number: null, manufacturer: null, criticality: null,
    department: 'Engineering', parent_asset_text: 'Primary Crusher', parent_asset_id: 1,
    process_area: '44', available_status: 'Available', available_for_service: null,
    planned_production_time: '24', drive_size: null, equipment_id: null, section: 'Mechanical',
  },
];
const paged = items => ({ items, total: items.length, page: 1, page_size: 25 });
const DETAIL = {
  asset: ASSETS[0],
  children: [{ id: 2, asset_code: 'D-PP-44-CRU-002', description: 'Crusher Drive Motor', asset_type: 'MOT', available_status: 'Available' }],
  parts: [{ link_id: 1, quantity: 2, note: 'wear set', part: { id: 1, emaint_number: 12875, part_number: 'MA1100032', description: 'Liner plate', unit_of_measure: 'EA', stock_item: true, critical: true, include_in_reorder: false, disable_part_adjustments: false, stocksite: null, stock_code: 'MA1100032' } }],
  assignments: [{ id: 1, assignment_number: 54, contact_id: 1, employee_db_id: 1, employee_id: 'C1001', asset_id: 1, asset_text: 'Primary Crusher - Weekly PM', work_order_text: 'Primary Crusher - Weekly PM - Fitter', starts_at: '2026-12-09T11:27:21+00:00', ends_at: '2026-12-09T12:27:21+00:00', assignment_status: 'Assigned', status_code: 'P' }],
  equipment: { id: 9, equipment_id: 'EQ-CRUS', name: 'Primary Crusher', status: 'operational', location: '44' },
  scheduled_work_orders: [{ id: 1, emaint_number: 380, description: 'Primary Crusher - Weekly PM - Fitter', task_text: 'Primary Crusher - Weekly PM - Fitter', type_code: 'P', enabled: true, has_projections: true, projection_length: '30', projection_interval: 'd', suppression_days: '1', populate_children_assets: false, copy_custom_fields: true, schedule_interval: 'Week', schedule_interval_amount: '1', is_shadow: false, lead_time: null, align_based_on: null, start_time: null, asset_id: 1, asset_text: 'Primary Crusher' }],
};

const spec = {
  route: '/cmms/assets',
  h1: 'CMMS Assets',
  data: {
    '/api/cmms/assets': request => (request.method() === 'POST' ? { id: 99 } : paged(ASSETS)),
    '/api/cmms/assets/1': request => (request.method() === 'GET' ? DETAIL : {}),
    '/api/cmms/filters': { asset_types: ['CRU', 'MOT'], available_statuses: ['Available'], departments: ['Engineering'], manufacturers: [], criticalities: ['1'], assignment_statuses: ['Assigned'] },
  },
  async ready(page, calls, { check }) {
    check(await page.getByText('Primary Crusher').first().isVisible(), 'asset rows render');
    check(await page.getByRole('button', { name: /download/i }).first().isVisible(), 'XLSX download button renders');
    check(await page.getByRole('columnheader', { name: 'Manufacturer' }).count() === 0, 'manufacturer column hides when no maker differentiates rows');
    await page.getByRole('table', { name: 'CMMS assets' }).getByRole('row', { name: /Primary Crusher/ }).click();
    const drawer = page.getByRole('dialog', { name: /Primary Crusher/ });
    await drawer.waitFor({ timeout: 5000 }).catch(() => {});
    check(await drawer.getByText('Crusher Drive Motor').isVisible(), 'detail shows child assets');
    check(await drawer.getByText(/MA1100032/).first().isVisible(), 'detail shows fitted parts');
    check(await drawer.getByText('Live equipment register').isVisible(), 'detail shows the equipment link');
    await page.keyboard.press('Escape');
  },
  empty: { data: { '/api/cmms/assets': paged([]) }, text: 'No CMMS assets yet' },
  failing: {
    paths: ['/api/cmms/assets'], text: 'CMMS assets could not be loaded', notShown: ['No CMMS assets yet'],
    async recovered(page, { check }) { check(await page.getByText('Primary Crusher').first().isVisible(), 'Try again loads the register'); },
    // (table is the default view; cards stay available via the view toggle)
  },
};
export default spec;

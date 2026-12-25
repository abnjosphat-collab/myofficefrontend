// /cmms/scheduled-work-orders: planned PM templates with asset and assignment links.
const WOS = [
  {
    id: 1, emaint_number: 380, description: 'Primary Crusher - Weekly PM - Fitter',
    task_text: 'Primary Crusher - Weekly PM - Fitter', type_code: 'P', enabled: true,
    has_projections: true, projection_length: '30', projection_interval: 'd',
    suppression_days: '1', populate_children_assets: false, copy_custom_fields: true,
    schedule_interval: 'Week', schedule_interval_amount: '1', is_shadow: false,
    lead_time: null, align_based_on: null, start_time: null,
    asset_id: 1, asset_text: 'Primary Crusher',
  },
  {
    id: 2, emaint_number: 379, description: 'Compressor Service every 4000hrs',
    task_text: 'Compressor Service every 4000hrs', type_code: 'P', enabled: true,
    has_projections: true, projection_length: '30', projection_interval: 'd',
    suppression_days: '1', populate_children_assets: false, copy_custom_fields: true,
    schedule_interval: 'Custom', schedule_interval_amount: null, is_shadow: false,
    lead_time: null, align_based_on: null, start_time: null,
    asset_id: null, asset_text: null,
  },
];
const paged = items => ({ items, total: items.length, page: 1, page_size: 25 });
const DETAIL = {
  scheduled_work_order: WOS[0],
  asset: {
    id: 1, emaint_number: 901, asset_code: 'D-PP-44-CRU-001', description: 'Primary Crusher',
    asset_type: 'CRU', model_number: null, manufacturer: null, criticality: '1',
    department: 'Engineering', parent_asset_text: null, parent_asset_id: null,
    process_area: '44', available_status: 'Available', available_for_service: true,
    planned_production_time: '24', drive_size: null, equipment_id: 'EQ-CRUS', section: 'Projects',
  },
  assignments: [{ id: 1, assignment_number: 54, contact_id: 1, employee_db_id: 1, employee_id: 'C1001', asset_id: 1, asset_text: 'Primary Crusher - Weekly PM - Fitter', work_order_text: 'Primary Crusher - Weekly PM - Fitter', starts_at: '2026-12-09T11:27:21+00:00', ends_at: '2026-12-09T12:27:21+00:00', assignment_status: 'Assigned', status_code: 'P' }],
};

const spec = {
  route: '/cmms/scheduled-work-orders',
  h1: 'Scheduled Work Orders',
  data: {
    '/api/cmms/scheduled-work-orders': request => (request.method() === 'POST' ? { id: 99 } : paged(WOS)),
    '/api/cmms/scheduled-work-orders/1': DETAIL,
    '/api/cmms/summary': { assets: 2, parts: 1, contacts: 1, assignments: 1, scheduled_work_orders: 2, assignments_without_asset: 0 },
  },
  async ready(page, calls, { check }) {
    check(await page.getByText('Primary Crusher - Weekly PM - Fitter').first().isVisible(), 'scheduled work order cards render');
    check(await page.getByRole('button', { name: /download/i }).first().isVisible(), 'XLSX download button renders');
    await page.getByRole('button', { name: 'View Primary Crusher - Weekly PM - Fitter' }).click();
    const drawer = page.getByRole('dialog', { name: /Primary Crusher - Weekly PM - Fitter/ });
    await drawer.waitFor({ timeout: 5000 }).catch(() => {});
    check(await drawer.getByText('Open the CMMS asset').isVisible(), 'detail links the matched asset');
    check(await drawer.getByText('Assignments for this work').isVisible(), 'detail shows assignments for this work');
    await page.keyboard.press('Escape');
  },
  empty: { data: { '/api/cmms/scheduled-work-orders': paged([]) }, text: 'No scheduled work orders yet' },
  failing: {
    paths: ['/api/cmms/scheduled-work-orders'], text: 'Scheduled work orders could not be loaded', notShown: ['No scheduled work orders yet'],
    async recovered(page, { check }) { check(await page.getByText('Primary Crusher - Weekly PM - Fitter').first().isVisible(), 'Try again loads the register'); },
  },
};
export default spec;

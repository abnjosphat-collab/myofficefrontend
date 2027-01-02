// /cmms/parts: CMMS parts catalogue (server-paged), detail with fitted assets
// and the live spares stock link.
const PARTS = [
  {
    id: 1, emaint_number: 12875, part_number: 'MA1100032', description: 'Liner plate',
    unit_of_measure: 'EA', stock_item: true, critical: true, include_in_reorder: false,
    disable_part_adjustments: false, stocksite: null, stock_code: 'MA1100032',
  },
  {
    id: 2, emaint_number: 12876, part_number: 'MA7600001', description: 'ROTR',
    unit_of_measure: 'KG', stock_item: true, critical: false, include_in_reorder: false,
    disable_part_adjustments: false, stocksite: null, stock_code: null,
  },
];
const paged = items => ({ items, total: items.length, page: 1, page_size: 25 });
const DETAIL = {
  part: PARTS[0],
  assets: [{ link_id: 1, quantity: 2, note: 'wear set', asset: { id: 1, emaint_number: 901, asset_code: 'D-PP-44-CRU-001', description: 'Primary Crusher', asset_type: 'CRU', model_number: null, manufacturer: null, criticality: '1', department: 'Engineering', parent_asset_text: null, parent_asset_id: null, process_area: '44', available_status: 'Available', available_for_service: true, planned_production_time: '24', drive_size: null, equipment_id: 'EQ-CRUS', section: 'Projects' } }],
  spare: { id: 5, stock_code: 'MA1100032', description: 'Liner plate', current_quantity: 4, unit_of_measure: 'EA', storage_location: 'S1' },
};

const spec = {
  route: '/cmms/parts',
  h1: 'CMMS Parts',
  data: {
    '/api/cmms/parts': request => (request.method() === 'POST' ? { id: 99 } : paged(PARTS)),
    '/api/cmms/parts/1': DETAIL,
  },
  async ready(page, calls, { check }) {
    check(await page.getByText('Liner plate').first().isVisible(), 'part rows render');
    check(await page.getByRole('button', { name: /download/i }).first().isVisible(), 'XLSX download button renders');
    await page.getByRole('table', { name: 'CMMS parts' }).getByRole('row', { name: /Liner plate/ }).click();
    const drawer = page.getByRole('dialog', { name: /Liner plate/ });
    await drawer.waitFor({ timeout: 5000 }).catch(() => {});
    check(await drawer.getByText('Live spares stock').isVisible(), 'detail shows the spares link');
    check(await drawer.getByText('Primary Crusher').first().isVisible(), 'detail shows fitted assets');
    await page.keyboard.press('Escape');
  },
  empty: { data: { '/api/cmms/parts': paged([]) }, text: 'No CMMS parts yet' },
  failing: {
    paths: ['/api/cmms/parts'], text: 'CMMS parts could not be loaded', notShown: ['No CMMS parts yet'],
    async recovered(page, { check }) { check(await page.getByText('Liner plate').first().isVisible(), 'Try again loads the catalogue'); },
  },
};
export default spec;

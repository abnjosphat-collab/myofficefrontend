// /ppe Budget tab: tiles, forecast/charts/monthly/settings sub-tabs, downloads.
// Separate from ppe.mjs because that file's issue-picker flow predates the
// type-to-search NameTypeahead change and fails before any tab checks run.
const BUDGET_SETTINGS = {
  lines: [
    { key: 'dust_masks', item: 'Dust masks', rule: 'per_working_day', qty_per_person: 1, who: { kind: 'everyone', sections: [], text: '' }, unit_price: 2, buffer_pct: 0 },
    { key: 'dark_goggles', item: 'Dark goggles', rule: 'per_month', qty_per_person: 1, who: { kind: 'job_title', sections: [], text: 'Boilermaker' }, unit_price: 5, buffer_pct: 0 },
  ],
  confirmed: { count: 5, start_month: 1, boilermakers: 0 },
  provisional: { count: 5, start_month: 1, boilermakers: 0 },
  starter_kit: null,
  add_gaps_in_january: false,
  show_provisional: true,
};
const rec = (id, over = {}) => ({ id: String(id), employee_id: 'C100', employee_name: 'Ann Alpha', position: 'Fitter', department: 'Engineering', ppe_type: 'safety_shoes', item_name: 'Bata Industrial', size: '8', issue_date: '2026-08-10', expiry_date: '2027-02-10', condition: 'good', status: 'active', notes: '', issued_by: 'Store', location: 'Workshop', mine_section: 'Mechanical', ...over });
const RECS = [rec(1), rec(2, { ppe_type: 'helmet', item_name: 'MSA V-Gard', size: '' })];
const EMPLOYEES = [{ id: 101, employee_id: 'C100', first_name: 'Ann', last_name: 'Alpha', designation: 'Fitter', department: 'Engineering', section: 'Mechanical' }];

// The Budget tab opens on next year's forecast, so seed the year it will actually ask for
// (a fixed 2027 seed silently stopped matching every January).
const BUDGET_YEAR = new Date().getFullYear() + 1;
const spec = {
  route: '/ppe',
  h1: 'PPE',
  data: {
    '/api/ppe': RECS,
    '/api/ppe-order-list': [],
    '/api/ppe/matrix': { safety_shoes: 12, helmet: 24 },
    '/api/employees/': EMPLOYEES,
    '/api/employees': EMPLOYEES,
    [`/api/ppe/budget/${BUDGET_YEAR}`]: {
      year: BUDGET_YEAR,
      settings: BUDGET_SETTINGS,
      defaults: BUDGET_SETTINGS,
      calendar: { year: BUDGET_YEAR, months: [20, 20, 21, 22, 20, 22, 22, 20, 21, 21, 22, 22].map((working_days, i) => ({ month: i + 1, working_days, weeks: 4, holidays: [] })), total_working_days: 253, total_weeks: 52 },
      updated_at: null,
    },
  },
  async ready(page, calls, { check, shot }) {
    await page.getByRole('tab', { name: 'Budget' }).click();
    await page.getByText('Total cost').waitFor({ timeout: 8000 });
    check(await page.getByText('Total cost').isVisible(), 'the budget shows its tiles');
    // Forecast lands first: what we expect to use next year, by item.
    check(await page.getByRole('table', { name: 'Forecast by item' }).getByText('Dust masks').isVisible(), 'the forecast lists expected use by item');
    await shot(page, 'budget-forecast@1440');

    await page.getByRole('tab', { name: 'Settings' }).click();
    check(await page.getByRole('table', { name: 'Allocations' }).getByText('Dust masks').isVisible(), 'settings lists its allocation lines');
    check(await page.getByLabel('Dust masks per person per month').isVisible(), 'per-person-per-month rates are editable');

    // Supplier price-list import: a real .xlsx read in the browser fills the
    // matching line's unit price (unsaved until Save, like every edit here).
    const ExcelJS = (await import('exceljs')).default;
    const makePrices = async rows => {
      const wb = new ExcelJS.Workbook();
      wb.addWorksheet('Prices').addRows(rows);
      return wb.xlsx.writeBuffer();
    };
    const priceFile = page.getByLabel('Supplier price list file');
    await priceFile.setInputFiles({
      name: 'prices.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await makePrices([['Item', 'Unit Price (USD)'], ['Dust masks', 3.25], ['No Such Item', 9]]),
    });
    await page.getByText('1 unit price imported. Press Save to keep it.').waitFor({ timeout: 8000 });
    check((await page.getByLabel('Dust masks unit price').inputValue()) === '3.25', 'the imported price lands in the Dust masks line');
    // A list matching nothing is refused by name and changes nothing.
    await priceFile.setInputFiles({
      name: 'nomatch.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await makePrices([['Item', 'Price'], ['No Such Item', 9]]),
    });
    await page.getByText(/none matched a budget line name/).waitFor({ timeout: 8000 });
    check((await page.getByLabel('Dust masks unit price').inputValue()) === '3.25', 'a zero-match import leaves prices unchanged');

    await page.getByRole('tab', { name: 'Monthly detail' }).click();
    check(await page.getByRole('heading', { name: 'Month by month' }).isVisible(), 'monthly detail shows the month grid');
    check(await page.getByRole('button', { name: 'Download' }).isVisible(), 'the budget offers its downloads');
    await shot(page, 'budget-monthly@1440');

    await page.getByRole('tab', { name: 'Charts' }).click();
    check(await page.getByText('Lines ranked by cost').isVisible(), 'charts live in their own sub-tab');
    await shot(page, 'budget@1440');
  },
};
export default spec;

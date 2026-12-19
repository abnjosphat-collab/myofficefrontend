// /experimental/employees-status: the experimental fold-in preview — the live register list with the
// Employee dashboard's person view inside the register detail as a Status section. Fixtures mirror the
// employee-dashboard spec (same people and records); per-person reads are narrowed by employee_id
// exactly as personRecords requests them.
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const EMPLOYEES = [
  { id: 1, employee_id: 'C100', first_name: 'Ann', last_name: 'Alpha', designation: 'Fitter', section: 'Mechanical', department: 'Engineering', phone: '+263 77 111 1111', email: 'ann@example.test', supervisor: 'Sam Supervisor', employment_type: 'NEC', employee_class: 'Permanent', date_of_engagement: '2020-03-01', archived: false },
  { id: 2, employee_id: 'C200', first_name: 'Bob', last_name: 'Beta', designation: 'Electrician', section: 'Electrical', department: 'Engineering', phone: '', email: '', supervisor: '', employment_type: 'SALARIED', employee_class: 'Contract', date_of_engagement: '2021-06-01', archived: false },
  { id: 3, employee_id: '', first_name: 'Cy', last_name: 'Gamma', designation: 'Welder', section: 'Mechanical', department: 'Engineering', phone: '', email: '', supervisor: '', employment_type: '', employee_class: '', date_of_engagement: '', archived: false },
];
const PPE = [
  { id: '1', employee_id: 'C100', status: 'active', item_name: 'Bata Industrial', ppe_type: 'safety_shoes', expiry_date: day(-10) },
  { id: '2', employee_id: 'C100', status: 'active', item_name: 'MSA V-Gard', ppe_type: 'helmet', expiry_date: day(12) },
  { id: '3', employee_id: 'C200', status: 'active', item_name: 'Bata Industrial', ppe_type: 'safety_shoes', expiry_date: day(200) },
];
const LEAVES = [
  { id: 1, employee_id: 'C100', employee_name: 'Ann Alpha', leave_type: 'Annual', start_date: day(-20), end_date: day(-16), status: 'approved', total_days: 5 },
  { id: 2, employee_id: 'C100', employee_name: 'Ann Alpha', leave_type: 'Annual', start_date: day(20), end_date: day(22), status: 'approved', total_days: 3 },
  { id: 3, employee_id: 'C100', employee_name: 'Ann Alpha', leave_type: 'Annual', start_date: day(30), end_date: day(31), status: 'pending', total_days: 2 },
  { id: 4, employee_id: 'C200', employee_name: 'Bob Beta', leave_type: 'Annual', start_date: day(-2), end_date: day(1), status: 'approved', total_days: 4 },
];
const OVERTIME = [
  { id: '1', employee_id: 'C100', status: 'approved', date: day(0), hours: 2.5 },
  { id: '2', employee_id: 'C100', status: 'pending', date: day(0), hours: 1.5 },
  { id: '3', employee_id: 'C200', status: 'approved', date: day(0), hours: 3 },
];
const CERTS = [
  { id: '1', employee_id: 'C100', employee_name: 'Ann Alpha', certification_name: 'Working at Heights', status: 'Expired', expiry_date: day(-20) },
  { id: '2', employee_id: 'C100', employee_name: 'Ann Alpha', certification_name: 'First Aid', status: 'Due Soon', expiry_date: day(15) },
  { id: '3', employee_id: 'C100', employee_name: 'Ann Alpha', certification_name: 'Winding', status: 'Valid', expiry_date: day(300) },
  { id: '4', employee_id: 'C200', employee_name: 'Bob Beta', certification_name: 'Safety Induction', status: 'Valid', expiry_date: day(300) },
];
const ASSIGNMENTS = [
  { id: 1, employee_id: 'C100', employee_name: 'Ann Alpha', shift_type: '10-4', on_days: 10, off_days: 4, cycle_start_date: day(-1), is_active: true },
  { id: 2, employee_id: 'C200', employee_name: 'Bob Beta', shift_type: 'standby', on_days: 0, off_days: 0, cycle_start_date: day(-5), is_active: true },
];
const forPerson = (rows) => request => {
  const id = new URL(request.url()).searchParams.get('employee_id');
  return id ? rows.filter(r => r.employee_id === id) : rows;
};

const spec = {
  route: '/experimental/employees-status',
  h1: 'Employees + Status',
  data: {
    '/api/employees': EMPLOYEES,
    '/api/ppe': forPerson(PPE),
    '/api/leaves': forPerson(LEAVES),
    '/api/overtime': forPerson(OVERTIME),
    '/api/training/employee/C100': CERTS.filter(c => c.employee_id === 'C100'),
    '/api/training/employee/C200': CERTS.filter(c => c.employee_id === 'C200'),
    '/api/standby': ASSIGNMENTS,
  },
  async ready(page, calls, { check, shot }) {
    const table = page.getByRole('table', { name: 'Personnel' });
    await table.waitFor({ timeout: 8000 });
    check(await table.getByRole('row', { name: /Ann Alpha/ }).isVisible(), 'the preview register lists people in a table');

    // open Ann from the table: the register detail carries the folded-in Status section
    await table.getByRole('row', { name: /Ann Alpha/ }).click();
    const dialog = page.getByRole('dialog', { name: /Ann Alpha/ });
    await dialog.waitFor({ timeout: 8000 });
    check(await dialog.getByText('Sam Supervisor').isVisible(), 'the detail still shows the register facts (supervisor)');
    const status = dialog.getByRole('region', { name: 'Status' });
    await status.getByText('Bata Industrial').waitFor({ timeout: 8000 });
    check(await status.getByText('PPE overdue').isVisible() && await status.getByText('1 item held').isVisible(), 'the Status tiles show PPE held/overdue');
    check(await status.getByText('4 h this month · 1 waiting').first().isVisible(), 'the Status shows overtime this month and the waiting entry');
    check(await status.getByText('Bata Industrial').first().isVisible() && await status.getByText('Overdue').first().isVisible(), 'the Status names the overdue PPE item');
    check(await status.getByText('Working at Heights').isVisible() && await status.getByText('First Aid').isVisible(), 'the Status names training needing attention');
    check(await status.getByText(/On duty|Public holiday/).first().isVisible(), 'the Status shows today’s roster state');
    check(await dialog.getByRole('button', { name: 'Edit', exact: true }).count() === 0, 'the preview detail is read-only (no Edit action)');

    // the month switcher rescopes overtime inside the detail
    const MNAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const nowDate = new Date();
    const nextMonthLabel = `${MNAMES[(nowDate.getMonth() + 1) % 12]} ${nowDate.getFullYear() + (nowDate.getMonth() === 11 ? 1 : 0)}`;
    await status.getByRole('button', { name: 'Next month' }).click();
    check(await status.getByText(`0 h in ${nextMonthLabel}`).isVisible(), 'next month shows Ann’s overtime for that month');
    await shot(page, 'detail@1440');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);

    // cards view opens the same combined detail; search finds the numberless person
    await page.getByRole('button', { name: 'Card view' }).click();
    await page.getByRole('button', { name: 'Open Ann Alpha' }).waitFor({ timeout: 8000 });
    check(await page.getByRole('button', { name: 'Open Ann Alpha' }).isVisible(), 'card view lists Ann with an open button');
    await page.getByRole('searchbox').fill('cy');
    await page.getByRole('button', { name: 'Open Cy Gamma' }).click();
    const cyDialog = page.getByRole('dialog', { name: /Cy Gamma/ });
    await cyDialog.waitFor({ timeout: 8000 });
    check(await cyDialog.getByText(/has none yet, so there is no status/).isVisible(), 'a person with no mine number gets the honest status note');
  },
  empty: { data: { '/api/employees': [] }, text: 'No people yet' },
  failing: {
    paths: ['/api/employees'], text: 'Personnel could not be loaded', notShown: ['No people yet'],
    async recovered(page, { check }) { check(await page.getByRole('table', { name: 'Personnel' }).getByText('Ann Alpha').isVisible(), 'Try again loads the register'); },
  },
  mobile: async (page, { check, shot }) => {
    check(await page.getByRole('table', { name: 'Personnel' }).getByText('Ann Alpha').isVisible(), 'the preview register lists people on a phone');
    await shot(page, 'ready@390');
  },
};
export default spec;

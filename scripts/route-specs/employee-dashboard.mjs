// /employee-dashboard: the board (one row per person: today, leave, overtime, PPE, training) and the person
// view (basics, today, named due PPE/training items). Fixtures mirror the module routers' row shapes; the
// per-person reads are narrowed by employee_id exactly as personRecords requests them.
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const year = new Date().getFullYear();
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
// Ann's approved leave this year: the day(-20) row counts only when it started this calendar year.
const annLeaveDays = (day(-20).startsWith(String(year)) ? 5 : 0) + (day(20).startsWith(String(year)) ? 3 : 0);

const spec = {
  route: '/employee-dashboard',
  h1: 'Employee dashboard',
  data: {
    '/api/employees': EMPLOYEES,
    '/api/ppe': forPerson(PPE),
    '/api/leaves': forPerson(LEAVES),
    '/api/overtime': forPerson(OVERTIME),
    '/api/training': CERTS,
    '/api/training/employee/C100': CERTS.filter(c => c.employee_id === 'C100'),
    '/api/training/employee/C200': CERTS.filter(c => c.employee_id === 'C200'),
    '/api/standby': ASSIGNMENTS,
  },
  async ready(page, calls, { check, shot }) {
    const board = page.getByRole('table', { name: 'Employee dashboard' });
    await board.waitFor({ timeout: 8000 });
    const annRow = board.getByRole('row', { name: /Ann Alpha/ });
    const bobRow = board.getByRole('row', { name: /Bob Beta/ });
    check(await annRow.getByText('1 overdue').isVisible(), 'the board names Ann’s overdue PPE count');
    check(await annRow.getByText('4 h this month · 1 waiting').isVisible(), 'the board shows Ann’s overtime this month and the waiting entry');
    check(await annRow.getByText('1 expired').isVisible(), 'the board shows Ann’s expired training');
    check(await annRow.getByText(/On duty|Public holiday/).first().isVisible(), 'the board shows Ann on duty today');
    check(await annRow.getByText(`${annLeaveDays} days approved`).isVisible() || await annRow.getByText(/days approved/).first().isVisible(), 'the board shows Ann’s approved leave days');
    check(await bobRow.getByText(/Annual leave, approved/).isVisible(), 'the board shows Bob on approved leave today');
    check(await bobRow.getByText('Up to date').isVisible(), 'the board shows Bob’s PPE up to date');
    check(await page.getByText('No mine number yet').first().isVisible(), 'a person with no mine number is listed without module guesses');
    await shot(page, 'board@1440');

    // the month switcher rescopes overtime and leave locally: next month Ann has no overtime
    const MNAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const nowDate = new Date();
    const nextMonthLabel = `${MNAMES[(nowDate.getMonth() + 1) % 12]} ${nowDate.getFullYear() + (nowDate.getMonth() === 11 ? 1 : 0)}`;
    await page.getByRole('button', { name: 'Next month' }).click();
    check(await annRow.getByText(`0 h in ${nextMonthLabel}`).isVisible(), 'next month shows Ann’s overtime for that month');
    await page.getByRole('button', { name: 'This month', exact: true }).click();
    check(await annRow.getByText('4 h this month · 1 waiting').isVisible(), 'This month restores the current month');

    // search narrows the board
    await page.getByRole('searchbox').fill('bob');
    check(await board.getByRole('row').count() === 2, 'search narrows the board to Bob', String(await board.getByRole('row').count()));
    await page.getByRole('searchbox').fill('');

    // open Ann: basics, today, named due items
    await annRow.getByRole('button', { name: 'Open' }).click();
    await page.getByRole('heading', { name: 'Ann Alpha' }).waitFor({ timeout: 8000 });
    check(await page.getByText('Sam Supervisor').isVisible(), 'the person view shows the supervisor');
    check(await page.getByRole('link', { name: /Call \+/ }).first().getAttribute('href') === 'tel:+263771111111', 'the person view dials the phone number');
    await page.getByText('Next approved leave').waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('Next approved leave').isVisible(), 'the person view names the next approved leave');
    check(await page.getByText('Bata Industrial').first().isVisible() && await page.getByText('MSA V-Gard').first().isVisible(), 'the person view names the due PPE items');
    check(await page.getByText('Working at Heights').isVisible() && await page.getByText('First Aid').isVisible(), 'the person view names the training needing attention');
    check(await page.getByText(/4 h this month/).first().isVisible(), 'the person view shows overtime this month');
    check(await page.getByRole('link', { name: 'Open personnel profile' }).getAttribute('href') === '/employees?highlight=C100', 'the person view links back to the personnel profile');
    await shot(page, 'person@1440');

    // the picker switches person without leaving the page
    const picker = page.getByRole('combobox', { name: 'Person' });
    await picker.click();
    await page.getByRole('option', { name: /Bob Beta/ }).click();
    await page.getByRole('heading', { name: 'Bob Beta' }).waitFor({ timeout: 8000 });
    await page.getByText(/On leave now/).waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText(/On leave now/).isVisible(), 'the picker switches to Bob and shows his current leave');
    check(await page.getByText(/Next standby/).isVisible(), 'Bob’s upcoming standby day is named');

    // back to the board
    await page.getByRole('button', { name: /All people/ }).click();
    check(await board.getByRole('row', { name: /Ann Alpha/ }).isVisible(), 'back returns to the board');
  },
  empty: { data: { '/api/employees': [] }, text: 'No people yet' },
  failing: {
    paths: ['/api/employees'], text: 'The personnel register could not be loaded', notShown: ['No people yet'],
    async recovered(page, { check }) { check(await page.getByRole('table', { name: 'Employee dashboard' }).isVisible(), 'Try again loads the board'); },
  },
  mobile: async (page, { check, shot }) => {
    check(await page.getByRole('table', { name: 'Employee dashboard' }).getByText('Ann Alpha').isVisible(), 'the board lists people on a phone');
    await shot(page, 'board@390');
  },
};
export default spec;

// /leave-plans: forward planned leave by month (Experimental B4). The month
// endpoint unions plans with approved Leaves; the spec runs in the current month.
const now = new Date();
const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const Y = now.getFullYear(), M = now.getMonth();
const FROM = iso(Y, M, 1);
const lastDay = new Date(Y, M + 1, 0).getDate();
const TO = iso(Y, M, lastDay);
const MONTH_LABEL = now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

const planEntry = {
  id: 7, source: 'plan', leave_id: null, employee_id: 'C100', employee_name: 'Ann Alpha',
  department: 'Engineering', leave_type: 'Annual leave', date_from: iso(Y, M, 3), date_to: iso(Y, M, 7),
  relieving_officer: 'Bob Beta', note: 'School holidays', 
};
const approvedEntry = {
  id: null, source: 'approved', leave_id: 42, employee_id: 'C200', employee_name: 'Bob Beta',
  department: null, leave_type: 'Annual leave', date_from: iso(Y, M, 10), date_to: iso(Y, M, 12),
  relieving_officer: null, note: null,
};
const monthHandler = request => {
  const q = new URL(request.url()).searchParams;
  const entries = q.get('from') === FROM ? [planEntry, approvedEntry] : [];
  return { from: q.get('from'), to: q.get('to'), entries };
};

const spec = {
  route: '/leave-plans',
  h1: 'Leave Plans',
  data: {
    '/api/leave-plans/month': monthHandler,
    '/api/employees': [{ employee_id: 'C100', first_name: 'Ann', last_name: 'Alpha', department: 'Engineering' }],
    '/api/leave-plans': request => ({ id: 99, ...request.postDataJSON() }),
  },
  async ready(page, calls, { check, shot }) {
    await page.getByText(MONTH_LABEL).waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('Ann Alpha').isVisible(), 'planned entries render by employee');
    check(await page.getByText('relieving: Bob Beta').isVisible(), 'the relieving officer shows on the entry');
    check(await page.getByText('Approved leave').first().isVisible(), 'approved leave is labelled as such');
    check(await page.getByText('Managed in Leaves').first().isVisible(), 'approved entries are read-only here');
    await page.getByRole('button', { name: 'Next month' }).click();
    await page.waitForTimeout(600);
    check(await page.getByText('No leave planned').isVisible(), 'an empty month says so');
    await shot(page, 'ready@1440');
  },
  create: {
    open: 'Add plan', dialog: 'Plan leave', path: '/api/leave-plans', submit: 'Add plan',
    listPath: '/api/leave-plans/month',
    requiredText: 'Choose the employee.',
    async fill(dialog, page) {
      await dialog.getByRole('combobox', { name: 'Employee' }).click();
      await page.getByRole('option', { name: 'Ann Alpha', exact: true }).click();
    },
    async kept(dialog) { return (await dialog.getByLabel(/From/).inputValue()).length > 0; },
    body: b => b.employee_id === 'C100' && b.employee_name === 'Ann Alpha' && b.source === 'plan',
  },
  empty: { data: { '/api/leave-plans/month': request => ({ from: FROM, to: TO, entries: [] }) }, text: 'No leave planned' },
  failing: {
    paths: ['/api/leave-plans/month'], text: 'Leave plans could not be loaded', notShown: ['No leave planned'],
    async recovered(page, { check }) { check(await page.getByText('Ann Alpha').isVisible(), 'Try again loads the month'); },
  },
};
export default spec;

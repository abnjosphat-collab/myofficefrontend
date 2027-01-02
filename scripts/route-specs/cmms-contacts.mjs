// /cmms/contacts: personnel-only CMMS contacts with live register facts.
const EMPLOYEE = {
  id: 1, employee_id: 'C1001', employee_id_string: '', first_name: 'Pam', last_name: 'Moyo',
  designation: 'Fitter', department: 'Engineering', section: 'Projects',
  phone: '+263 77 111 111', email: 'pam.moyo@dallaglio.co.zw', archived: false,
};
const CONTACTS = [
  {
    id: 1, employee_db_id: 1, employee_id: 'C1001', contact_code: 'PAM', emaint_number: 55,
    calendar: 'Default', category: 'Fitter', company: 'BRECKRIDGE', employee: EMPLOYEE,
  },
];
const paged = items => ({ items, total: items.length, page: 1, page_size: 25 });
const DETAIL = {
  contact: CONTACTS[0],
  employee: EMPLOYEE,
  assignments: [{ id: 1, assignment_number: 54, contact_id: 1, employee_db_id: 1, employee_id: 'C1001', asset_id: 1, asset_text: 'Primary Crusher - Weekly PM', work_order_text: 'Primary Crusher - Weekly PM - Fitter', starts_at: '2026-12-09T11:27:21+00:00', ends_at: '2026-12-09T12:27:21+00:00', assignment_status: 'Assigned', status_code: 'P' }],
};

const spec = {
  route: '/cmms/contacts',
  h1: 'CMMS Contacts',
  data: {
    '/api/cmms/contacts': request => (request.method() === 'POST' ? { id: 99 } : paged(CONTACTS)),
    '/api/cmms/contacts/1': DETAIL,
    '/api/employees': [EMPLOYEE],
  },
  async ready(page, calls, { check }) {
    check(await page.getByText('Pam Moyo').first().isVisible(), 'contact rows render');
    check(await page.getByRole('button', { name: /download/i }).first().isVisible(), 'XLSX download button renders');
    check(await page.getByText('pam.moyo@dallaglio.co.zw').first().isVisible(), 'email comes from the register');
    await page.getByRole('table', { name: 'CMMS contacts' }).getByRole('row', { name: /Pam Moyo/ }).click();
    const drawer = page.getByRole('dialog', { name: /Pam Moyo/ });
    await drawer.waitFor({ timeout: 5000 }).catch(() => {});
    check(await drawer.getByText('Personnel record').isVisible(), 'detail shows personnel facts');
    check(await drawer.getByText(/Weekly PM/).first().isVisible(), 'detail shows assignments');
    await page.keyboard.press('Escape');
  },
  empty: { data: { '/api/cmms/contacts': paged([]) }, text: 'No CMMS contacts yet' },
  failing: {
    paths: ['/api/cmms/contacts'], text: 'CMMS contacts could not be loaded', notShown: ['No CMMS contacts yet'],
    async recovered(page, { check }) { check(await page.getByText('Pam Moyo').first().isVisible(), 'Try again loads the contacts'); },
  },
};
export default spec;

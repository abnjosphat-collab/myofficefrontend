// /experimental/person-record: the lifted-card person record over live register data (fixture rows).
// Checks the card renders the selected person's key status and details, the picker switches people
// (and updates ?id=), Edit hands over to the Employees register edit form, and the Activity and
// Documents tabs show the audit history and name-matched documents. The fixture user is a manager,
// so the audit log is enabled.
const employee = over => ({
  department: 'Engineering', employment_type: 'NEC', archived: false,
  ...over,
});
const spec = {
  route: '/experimental/person-record',
  h1: 'Ann Alpha',
  data: {
    '/api/employees': [
      employee({ id: 2, employee_id: 'X0002', first_name: 'Blessing', last_name: 'Beta', designation: 'Electrician', section: 'Surface', supervisor: 'R. Boss', phone: '+263711111111' }),
      employee({ id: 1, employee_id: 'X0001', first_name: 'Ann', last_name: 'Alpha', designation: 'Fitter', section: 'Underground', supervisor: 'S. Boss', phone: '+263722222222', email: 'ann@example.invalid' }),
    ],
    '/api/audit': [
      { id: 11, at: '2026-12-01T08:00:00', actor_name: 'Clerk One', action: 'update', changes: { phone: 'x' } },
      { id: 12, at: '2026-11-15T08:00:00', actor_name: 'Clerk Two', action: 'create' },
    ],
    '/api/documents/search': {
      items: [{ id: 'd1', name: 'Ann Alpha certificate.pdf', original_name: 'cert.pdf', updated_at: '2026-10-01T00:00:00' }],
      total: 1,
    },
  },
  async ready(page, calls, { check, shot }) {
    await page.getByRole('heading', { name: 'Ann Alpha' }).waitFor({ timeout: 8000 });
    check(await page.getByText('X0001', { exact: true }).isVisible(), 'the card shows the first active person by name (mine number)');
    check(await page.getByText('Underground').first().isVisible(), 'the card shows the section');
    check(await page.getByText('S. Boss').isVisible(), 'the card shows the supervisor');
    const sidebarLink = page.getByRole('link', { name: /Lifted person record/ });
    check(await sidebarLink.first().getAttribute('href') === '/experimental/person-record', 'the sidebar Experimental group links to the person record');
    const edit = page.getByRole('link', { name: 'Edit record' });
    check((await edit.getAttribute('href') ?? '').includes('edit=1'), 'Edit record hands over to the Employees register edit form', await edit.getAttribute('href'));
    check(await page.getByText('Recent activity').isVisible(), 'the overview shows recent activity for managers');
    check(await page.getByText('Edited').isVisible(), 'the latest audit entry is listed');
    await shot(page, 'record@1440');

    // Activity tab: the full audit list
    await page.getByRole('tab', { name: 'Activity' }).click();
    check(await page.getByText('Created').waitFor({ timeout: 8000 }).then(() => true).catch(() => false), 'the Activity tab lists the full history');

    // Documents tab: name-matched documents from the search stub
    await page.getByRole('tab', { name: 'Documents' }).click();
    check(await page.getByText('Ann Alpha certificate.pdf').waitFor({ timeout: 8000 }).then(() => true).catch(() => false), 'the Documents tab lists name-matched documents');

    // Picker: switch to the second person; the URL follows
    await page.getByRole('tab', { name: 'Overview' }).click();
    await page.getByText('Ann Alpha · X0001').click();
    await page.getByPlaceholder('Search name or mine number').fill('Beta');
    await page.getByRole('option', { name: /Blessing Beta/ }).click();
    check(await page.getByRole('heading', { name: 'Blessing Beta' }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false), 'the picker switches the record to Blessing Beta');
    check(page.url().includes('id=2'), 'the picker updates ?id= in the URL', page.url());
    check(await page.getByText('R. Boss').isVisible(), 'the switched record shows its own supervisor');
    await shot(page, 'switched@1440');
  },
  mobile: async (page, { check, shot }) => {
    check(await page.getByText('Mine number').isVisible(), 'the key-status cells stay readable on a phone');
    await shot(page, 'record@390');
  },
};
export default spec;

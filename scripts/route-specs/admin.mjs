// /admin: user directory (roles, deactivate, reset password, invite). The fixture session is an admin.
const SELF = '00000000-0000-4000-8000-000000000009';
const USERS = [
  { id: SELF, email: 'shell-check@example.invalid', full_name: 'Shell Check', avatar_url: null, role: 'admin', is_active: true, created_at: '2026-01-01' },
  { id: 'u-super', email: 'owner@example.invalid', full_name: 'Olga Owner', avatar_url: null, role: 'super_admin', is_active: true, created_at: '2026-01-01', designation: null, signable_levels: [], linked_employee_id: null },
  { id: 'u-mgr', email: 'mia@example.invalid', full_name: 'Mia Manager', avatar_url: null, role: 'manager', is_active: true, created_at: '2026-01-02', designation: 'Foreman', signable_levels: [1, 2], linked_employee_id: null },
  { id: 'u-view', email: 'vic@example.invalid', full_name: null, avatar_url: null, role: 'viewer', is_active: false, created_at: '2026-01-03', designation: 'Clerk', signable_levels: [], linked_employee_id: 'e-vic' },
];
const EMP_MIA = { id: 'e-mia', first_name: 'Mia', last_name: 'Manager', designation: 'Foreman', employee_id: 'C2001' };
const spec = {
  route: '/admin',
  h1: 'Admin panel',
  data: {
    '/api/admin/users': USERS,
    'PATCH /api/admin/users/u-mgr': {},
    'PATCH /api/admin/users/u-view/active': {},
    'POST /api/admin/users/u-mgr/reset-password': {},
    'POST /api/admin/users/invite': { ok: true },
    '/api/employees/search/Mia%20Manager': [EMP_MIA],
    '/api/employees/search/Mia Manager': [EMP_MIA],
    'POST /api/admin/users/u-mgr/link-employee': { ...USERS[2], linked_employee_id: 'e-mia' },
  },
  async ready(page, calls, { check, shot }) {
    const table = page.getByRole('table', { name: 'User accounts' });
    check(await table.getByRole('row').count() === 5, 'header plus four users');
    check(await table.getByText('(you)').isVisible(), 'the signed-in user is marked');
    check(await table.getByText('Deactivated').isVisible(), 'a deactivated account is labelled');
    check(await table.getByRole('row').filter({ hasText: 'Olga Owner' }).getByText('View only').isVisible(), 'an admin cannot manage a super admin');
    check(await table.getByRole('row').filter({ hasText: 'Shell Check' }).getByText('View only').isVisible(), 'an admin cannot manage their own account');
    check(await page.getByRole('link', { name: 'Manage shared lists' }).getAttribute('href') === '/admin/lists', 'the shared lists link is present');
    await shot(page, 'table@1440');
    await page.getByRole('button', { name: /^Manager\s*\d/ }).click();
    check(await table.getByRole('row').count() === 2, 'a role tile filters the directory');
    await page.getByRole('button', { name: 'Clear filters' }).click();

    // change a role
    await page.getByRole('button', { name: 'Manage Mia Manager' }).click();
    const dlg = page.getByRole('dialog', { name: 'Manage Mia Manager' });
    await dlg.waitFor({ timeout: 5000 });
    check(await dlg.getByRole('button', { name: 'Super Admin' }).count() === 0, 'an admin is not offered the Super Admin role');
    check(await dlg.getByRole('button', { name: 'Save role' }).isDisabled(), 'Save is disabled until the role changes');
    await dlg.getByRole('button', { name: 'Viewer', exact: true }).click();
    await shot(page, 'manage@1440');
    await dlg.getByRole('button', { name: 'Save role' }).click();
    await page.waitForTimeout(600);
    const patch = calls.filter(c => c.method === 'PATCH').pop();
    check(patch?.pathname === '/api/admin/users/u-mgr' && patch.body.role === 'viewer', 'saving sends the new role', JSON.stringify(patch?.body));
    // reset password needs confirmation
    await dlg.getByRole('button', { name: 'Reset password' }).click();
    const confirm = page.getByRole('alertdialog');
    await confirm.waitFor({ timeout: 5000 });
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    check(!calls.some(c => c.pathname.endsWith('/reset-password')), 'cancelling the confirmation sends no email');
    await dlg.getByRole('button', { name: 'Reset password' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Send email' }).click();
    await page.waitForTimeout(600);
    check(calls.some(c => c.method === 'POST' && c.pathname === '/api/admin/users/u-mgr/reset-password'), 'confirming sends the reset email');
    // Personnel link: Mia resolves by name but is not linked yet; searching her
    // full name queries both name parts and offers the register record.
    check(await dlg.getByText(/Resolves by name to Foreman/).isVisible(), 'the dialog shows the name-resolved designation');
    await dlg.getByLabel('Search personnel by name').fill('Mia Manager');
    await dlg.getByRole('button', { name: 'Search', exact: true }).click();
    // Wait for the result row itself (its Link button), not the dialog title,
    // which also contains her name and would satisfy the wait instantly.
    await dlg.getByRole('button', { name: 'Link', exact: true }).waitFor({ timeout: 8000 });
    check(calls.some(c => { try { return decodeURIComponent(c.pathname).includes('/api/employees/search/Mia Manager'); } catch { return c.pathname.includes('Mia'); } }), 'the linking search sends the full typed name in one tokenized call');
    await dlg.getByRole('button', { name: 'Link', exact: true }).click();
    await page.waitForTimeout(600);
    const link = calls.filter(c => c.method === 'POST' && c.pathname === '/api/admin/users/u-mgr/link-employee').pop();
    check(link?.body?.employee_id === 'e-mia', 'linking posts the register record id', JSON.stringify(link?.body));
    await dlg.getByRole('button', { name: 'Close', exact: true }).click();

    // reactivate (no confirmation needed); deactivate does need one
    await page.getByRole('button', { name: /^Manage vic/ }).click();
    const dlg2 = page.getByRole('dialog', { name: /^Manage vic/ });
    await dlg2.waitFor({ timeout: 5000 });
    await dlg2.getByRole('button', { name: 'Reactivate' }).click();
    await page.waitForTimeout(600);
    const act = calls.filter(c => c.method === 'PATCH' && c.pathname.endsWith('/active')).pop();
    check(act?.pathname === '/api/admin/users/u-view/active' && act.body.active === true, 'reactivating sends active: true without a confirmation', JSON.stringify(act?.body));
    // Vic is linked as a Clerk (cannot sign); cancelling the unlink sends nothing.
    check(await dlg2.getByText(/Designation:/).isVisible(), 'the linked designation is shown');
    check(await dlg2.getByText(/cannot sign requests/).isVisible(), 'a linked Clerk is shown as unable to sign');
    await dlg2.getByRole('button', { name: 'Unlink record' }).click();
    const unlinkConfirm = page.getByRole('alertdialog');
    await unlinkConfirm.waitFor({ timeout: 5000 });
    await unlinkConfirm.getByRole('button', { name: 'Cancel' }).click();
    check(!calls.some(c => c.pathname.endsWith('/unlink-employee')), 'cancelling the unlink sends nothing');
  },
  create: {
    open: 'Invite user', dialog: 'Invite user', path: '/api/admin/users/invite', listPath: '/api/admin/users', submit: 'Send invite',
    requiredText: 'Enter an email address.',
    async fill(dialog) { await dialog.getByLabel(/^Email/).fill('new.person@example.invalid'); },
    async kept(dialog) { return (await dialog.getByLabel(/^Email/).inputValue()) === 'new.person@example.invalid'; },
    body: b => b.email === 'new.person@example.invalid' && b.role === 'user',
  },
  empty: { data: { '/api/admin/users': [] }, text: 'No users found' },
  failing: { paths: ['/api/admin/users'], text: 'User accounts could not be loaded', notShown: ['No users found'], async recovered(page, { check }) { check(await page.getByRole('table', { name: 'User accounts' }).isVisible(), 'Try again loads the directory'); } },
};
export default spec;

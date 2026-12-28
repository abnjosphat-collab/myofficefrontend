// /visitor-passes — visitor gate passes (Annoyances). Mocked API; the real
// endpoint arrives with supabase_migration_visitor_passes_2026-12-28.sql.
const PASS = { id: 1, pass_ref: 'VP-2026-0001', visitor_name: 'John Visitor', visitor_company: 'Supplier Ltd', host_employee_db_id: 7, host_employee_id: 'E7', host_name: 'Ann Alpha', host_section: 'Electrical', purpose: 'Delivery of spares', visit_date: '2026-12-28', time_in: '08:00', time_out: '', status: 'draft', signed_copy_ref: '', revision_of: null, created_by: 'Clerk', created_at: '2026-12-28T07:00:00', updated_at: '2026-12-28T07:00:00' };
let passes = [{ ...PASS }];

const spec = {
  route: '/visitor-passes',
  h1: 'Visitor gate passes',
  data: {
    '/api/visitor-passes': request => {
      if (request.method() === 'POST') {
        const b = request.postDataJSON?.() ?? {};
        const created = { ...PASS, id: 2, pass_ref: 'VP-2026-0002', visitor_name: b.visitor_name ?? PASS.visitor_name, visitor_company: b.visitor_company ?? '', purpose: b.purpose ?? '', visit_date: b.visit_date ?? PASS.visit_date, time_in: b.time_in ?? '' };
        passes = [...passes, created];
        return created;
      }
      return passes;
    },
    'PATCH /api/visitor-passes/1': (request) => {
      const b = request.postDataJSON?.() ?? {};
      passes = passes.map(p => (p.id === 1 ? { ...p, ...b, id: 1 } : p));
      return passes.find(p => p.id === 1);
    },
    '/api/employees': { items: [{ id: 7, employee_id: 'E7', first_name: 'Ann', last_name: 'Alpha', name: 'Ann Alpha', section: 'Electrical', department: 'Engineering' }], total: 1 },
    '/api/employees/view': { items: [{ id: 7, employee_id: 'E7', first_name: 'Ann', last_name: 'Alpha', name: 'Ann Alpha', section: 'Electrical', department: 'Engineering' }], total: 1 },
  },
  async ready(page, calls, { check, shot }) {
    check(await page.getByRole('heading', { name: 'Visitor gate passes' }).isVisible(), 'heading over the register');
    check(await page.getByText('VP-2026-0001').isVisible(), 'the prepared pass is listed with its reference');
    check(await page.getByText('Draft').first().isVisible(), 'a new pass starts as a draft');
    await shot(page, 'register@1440');
    await page.getByRole('button', { name: 'New gate pass' }).first().click();
    check(await page.getByLabel(/Visitor name/).isVisible(), 'the new-pass dialog asks for the visitor');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Issue for signatures' }).click();
    await page.getByText('Issued — awaiting signatures').waitFor({ timeout: 5000 }).catch(() => {});
    check(await page.getByText('Issued — awaiting signatures').isVisible(), 'issuing moves the pass to awaiting signatures');
  },
};

export default spec;

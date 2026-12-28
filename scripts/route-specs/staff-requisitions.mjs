// /staff-requisitions — staff requisitions (Annoyances). Stateful mocked API;
// the real endpoints arrive with supabase_migration_staff_requisitions_2026-12-28.sql.
// All names are synthetic; nothing from the photographed form is reproduced.
const base = (over = {}) => ({
  id: 1, staff_ref: 'SRF-2026-0001', request_date: '2026-12-20', department: 'Mining', cost_centre: '',
  justification: 'Cover for the vacant crew position.', status: 'draft', gm_decision: null, version: 1,
  created_by: 'Clerk', created_at: '2026-12-20T07:00:00', updated_at: '2026-12-20T07:00:00',
  created_by_name: 'Clerk', locked_by: null,
  hos_name: '', hos_signed_date: null, hos_evidence_ref: '', hos_evidence_document_id: null,
  hod_name: '', hod_signed_date: null, hod_evidence_ref: '', hod_evidence_document_id: null,
  hrm_name: '', hrm_signed_date: null, hrm_evidence_ref: '', hrm_evidence_document_id: null,
  gm_name: '', gm_signed_date: null, gm_evidence_ref: '', gm_evidence_document_id: null,
  budget_lines: [{ position: 'Driller', budgeted: 6, employed: 5, vacancies: 1 }],
  requested_lines: [{ position: 'Driller', people_count: 1, job_grade: '', start_date: '2027-01-05', end_date: null, on_approved_budget: true, kind: 'NR' }],
  ...over,
});

function flattenSignatures(row, signatures) {
  if (!signatures) return row;
  const out = { ...row };
  for (const role of ['hos', 'hod', 'hrm', 'gm']) {
    const s = signatures[role];
    if (!s) continue;
    out[`${role}_name`] = s.name ?? '';
    out[`${role}_signed_date`] = s.signed_date ?? null;
    out[`${role}_evidence_ref`] = s.evidence_ref ?? '';
    out[`${role}_evidence_document_id`] = s.evidence_document_id ?? null;
  }
  return out;
}

const applyBody = (row, b) => {
  const next = { ...row, ...b };
  delete next.signatures;
  delete next.expected_version;
  if (b.budget_lines) next.budget_lines = b.budget_lines;
  if (b.requested_lines) next.requested_lines = b.requested_lines;
  return flattenSignatures(next, b.signatures);
};

function makeData(seed) {
  let store = seed.map(r => ({ ...r }));
  let nextId = 2;
  const find = id => store.find(r => String(r.id) === String(id));
  return {
    '/api/staff-requisitions': request => {
      if (request.method() === 'POST') {
        const b = request.postDataJSON?.() ?? {};
        const created = flattenSignatures({
          ...base(), id: nextId, staff_ref: `SRF-2026-${String(nextId).padStart(4, '0')}`,
          request_date: b.request_date ?? '', department: b.department ?? '', cost_centre: b.cost_centre ?? '',
          justification: b.justification ?? '', status: b.status ?? 'draft', gm_decision: b.gm_decision ?? null,
          budget_lines: b.budget_lines ?? [], requested_lines: b.requested_lines ?? [],
        }, b.signatures);
        nextId += 1;
        store = [...store, created];
        return created;
      }
      return store;
    },
    'GET /api/staff-requisitions/1': () => find(1) ?? base(),
    'GET /api/staff-requisitions/2': () => find(2),
    'PATCH /api/staff-requisitions/1': request => {
      const updated = applyBody(find(1) ?? base(), request.postDataJSON?.() ?? {});
      updated.version = (find(1)?.version ?? 1) + 1;
      store = store.map(r => (r.id === 1 ? updated : r));
      return updated;
    },
    'PATCH /api/staff-requisitions/2': request => {
      const current = find(2);
      if (!current) return { __status: 404, body: { detail: 'Not found (fixture)' } };
      const updated = applyBody(current, request.postDataJSON?.() ?? {});
      updated.version = current.version + 1;
      store = store.map(r => (r.id === 2 ? updated : r));
      return updated;
    },
    '/api/employees': [{ id: 7, employee_id: 'E7', first_name: 'Ann', last_name: 'Alpha', name: 'Ann Alpha', department: 'Mining', designation: 'Driller' }],
    '/api/lookup-lists/departments': [{ value: 'Mining' }, { value: 'Engineering' }],
  };
}

const spec = {
  route: '/staff-requisitions',
  h1: 'Staff requisitions',
  data: makeData([base()]),
  empty: { text: 'No staff requisitions', data: makeData([]) },
  failing: {
    paths: ['/api/staff-requisitions'],
    text: 'Staff requisitions could not be loaded',
    notShown: ['No staff requisitions'],
    async recovered(page, { check }) {
      await page.getByText('SRF-2026-0001').waitFor({ timeout: 8000 }).catch(() => {});
      check(await page.getByText('SRF-2026-0001').isVisible(), 'after Try again the register loads');
    },
  },
  async ready(page, calls, { check, shot }) {
    check(await page.getByRole('heading', { name: 'Staff requisitions' }).isVisible(), 'heading over the register');
    await page.getByText('SRF-2026-0001').waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('SRF-2026-0001').isVisible(), 'the prepared request is listed with its MyOffice reference');
    check(await page.getByText('Undecided').first().isVisible(), 'an unrecorded G.M. decision shows as undecided, not blank');
    await shot(page, 'register@1440');

    // Open the request: budget and requested sections stay separate.
    await page.getByRole('button', { name: /SRF-2026-0001/ }).click();
    await page.getByRole('heading', { name: /Staff requisition SRF-2026-0001/ }).waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByRole('heading', { name: /Staff requisition SRF-2026-0001/ }).isVisible(), 'the request opens for capture');
    check(await page.getByLabel(/Position 1/).first().inputValue() === 'Driller', 'the budget position is in the budget information section');
    check(await page.getByLabel('Justification/s').inputValue() === 'Cover for the vacant crew position.', 'the justification is loaded');
    await shot(page, 'capture@1440');

    // Issue gate: without a justification, issuing is refused and nothing is saved as issued.
    await page.getByLabel('Justification/s').fill('');
    await page.getByRole('button', { name: 'Issue & print' }).click();
    await page.getByText('Give the justification.').waitFor({ timeout: 5000 }).catch(() => {});
    check(await page.getByText('Give the justification.').isVisible(), 'issuing without a justification is refused with the reason');
    check(await page.getByText('Version 1 · Draft').isVisible(), 'the refused issue leaves the request a draft');
    await page.getByLabel('Justification/s').fill('Cover for the vacant crew position.');

    // Record a paper sign-off: name + signed date; saved values lock.
    await page.getByLabel(/Name \(H\.O\.S\)/).fill('Synthetic Hos');
    await page.getByLabel('Signed date').first().fill('2026-12-21');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText('Draft saved.').waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('Draft saved.').isVisible(), 'the sign-off record saves');
    check(await page.getByLabel(/Name \(H\.O\.S\)/).inputValue() === 'Synthetic Hos', 'the recorded H.O.S name is kept');
    check(await page.getByLabel(/Name \(H\.O\.S\)/).isDisabled(), 'a recorded sign-off name can no longer be changed');

    // G.M. decision: record Authorised, save, reload — the decision is preserved.
    await page.getByRole('button', { name: 'Authorised', exact: true }).click();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText('Draft saved.').waitFor({ timeout: 8000 }).catch(() => {});
    await page.reload({ waitUntil: 'networkidle' }).catch(() => {});
    await page.getByText('SRF-2026-0001').waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('Authorised').first().isVisible(), 'the register shows the recorded G.M. decision after reload');
    await page.getByRole('button', { name: /SRF-2026-0001/ }).click();
    await page.getByRole('heading', { name: /Staff requisition SRF-2026-0001/ }).waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('Recorded decision is preserved.').isVisible(), 'the recorded G.M. decision reopens locked');
    check(await page.getByLabel(/Name \(H\.O\.S\)/).inputValue() === 'Synthetic Hos', 'the sign-off record survives reload');

    // New request: minimal draft saves and gets the next MyOffice reference.
    await page.getByRole('button', { name: 'Back to register' }).click();
    await page.getByRole('button', { name: 'New request' }).first().click();
    await page.getByRole('heading', { name: 'New staff requisition' }).waitFor({ timeout: 8000 }).catch(() => {});
    await page.getByLabel(/Department/).first().fill('Engineering');
    await page.getByLabel('Justification/s').fill('Additional crew position requested.');
    await page.getByLabel(/Position 1/).nth(1).fill('Fitter');
    await page.getByLabel('No of people').fill('2');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByRole('heading', { name: /Staff requisition SRF-2026-0002/ }).waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByRole('heading', { name: /Staff requisition SRF-2026-0002/ }).isVisible(), 'a new draft is saved with a generated MyOffice reference');
    const posts = calls.filter(c => c.method === 'POST' && c.pathname === '/api/staff-requisitions');
    check(posts.length === 1 && posts[0].body?.requested_lines?.[0]?.position === 'Fitter', 'the requested position was sent to the server');
  },
};

export default spec;

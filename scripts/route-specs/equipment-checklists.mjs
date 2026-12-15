// /equipment/checklists: pick a machine type, see today's outstanding checks,
// fill one on the phone-first form (OK / Defect / N-A per item), submit.
const TEMPLATES = [
  { id: 5, machine_type: 'Winder', title: 'WINDER DAILY ELECTRICIAN INSPECTION CHECKLIST', trade: 'Electrician', frequency: 'Daily', document_no: 'BMS-PPM-ENG-ELEC-CHK-002' },
  { id: 6, machine_type: 'Winder', title: 'WINDER WEEKLY FITTER INSPECTION CHECKLIST', trade: 'Fitter', frequency: 'Weekly', document_no: 'BMS-PPM-ENG-MEC-CHK-020' },
];
const FULL = {
  ...TEMPLATES[0],
  sections: [
    { id: 51, title: 'SECTION 1 - SAFETY', items: [
      { id: 511, section_id: 51, component: 'Work Area', task: 'Inspect work area safety', method: 'Visual', standard: 'Safe' },
      { id: 512, section_id: 51, component: 'PPE', task: 'Verify correct PPE', method: 'Visual', standard: 'PPE compliant' },
    ] },
    { id: 52, title: 'SECTION 2 - MAIN CONTROL PANEL', items: [
      { id: 521, section_id: 52, component: 'Panel Door', task: 'Check panel door closes securely', method: 'Visual', standard: 'Secure' },
    ] },
  ],
};

const spec = {
  route: '/equipment/checklists',
  h1: 'Machine checklists',
  data: {
    '/api/checklists/machines': [
      { machine_type: 'Winder', checklists: 11 },
      { machine_type: 'HOWO Tipper Trucks', checklists: 5 },
    ],
    '/api/checklists/templates': TEMPLATES,
    '/api/checklists/templates/5': FULL,
    '/api/checklists/records': request => (request.method() === 'POST' ? { id: 99, template_id: 5, status: 'submitted', checklist_date: '2026-12-15', performed_by: null, job_card_ref: null, time_from: null, time_to: null, equipment_id: null, vehicle_id: null, defect_count: 1, answered_count: 2, results: [] } : []),
    '/api/checklists/records/99': { id: 99, template_id: 5, status: 'submitted', checklist_date: '2026-12-15', performed_by: null, job_card_ref: null, time_from: null, time_to: null, equipment_id: null, vehicle_id: null, results: [] },
    '/api/checklists/defects': [],
  },
  async ready(page, calls, { check, shot }) {
    check(await page.getByRole('button', { name: 'Open Winder checklists' }).isVisible(), 'machine types render as cards');
    await page.getByRole('button', { name: 'Open Winder checklists' }).click();
    await page.getByText('WINDER DAILY ELECTRICIAN INSPECTION CHECKLIST').waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('WINDER DAILY ELECTRICIAN INSPECTION CHECKLIST').isVisible(), 'the machine templates list');
    await page.getByText('Outstanding', { exact: true }).first().waitFor({ timeout: 8000 }).catch(() => {});
    check(await page.getByText('Outstanding', { exact: true }).first().isVisible(), 'today\'s check starts outstanding');
    await page.getByRole('button', { name: 'Fill in' }).first().click();
    const group1 = page.getByRole('group', { name: 'Result for Work Area' });
    await group1.getByRole('button', { name: 'OK', exact: true }).click();
    const group2 = page.getByRole('group', { name: 'Result for PPE' });
    await group2.getByRole('button', { name: 'Defect', exact: true }).click();
    const note = page.getByLabel('Defect note for PPE');
    await note.fill('Torn glove');
    check(await page.getByText(/2 of 3 answered/).isVisible(), 'the counter tracks answered items and defects');
    await shot(page, 'fill@1440');
    await page.getByRole('button', { name: 'Submit checklist' }).click();
    const confirm = page.getByRole('alertdialog');
    await confirm.waitFor({ timeout: 5000 }).catch(() => {});
    check(await confirm.getByText(/unanswered/).isVisible(), 'submitting short asks first');
    await confirm.getByRole('button', { name: 'Submit anyway' }).click();
    await page.waitForTimeout(800);
    const post = calls.filter(c => c.method === 'POST' && c.pathname === '/api/checklists/records').pop();
    check(post?.body?.status === 'submitted' && post.body.results?.length === 2
      && post.body.results.some(r => r.item_id === 512 && r.outcome === 'defect' && r.note === 'Torn glove'),
      'the submitted record carries both answers and the defect note', JSON.stringify(post?.body).slice(0, 220));
  },
  empty: { data: { '/api/checklists/machines': [] }, text: 'No checklists yet' },
  failing: {
    paths: ['/api/checklists/machines'], text: 'Machine checklists could not be loaded', notShown: ['No checklists yet'],
    async recovered(page, { check }) { check(await page.getByRole('button', { name: 'Open Winder checklists' }).isVisible(), 'Try again loads the machines'); },
  },
};
export default spec;

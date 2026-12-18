// /vehicles: fleet register with service countdowns (Experimental B1).
// The dashboard payload carries the server-computed service state per vehicle.
const service = (over) => ({
  vehicle_id: 1, current_km: null, current_hours: null, service_recorded: true,
  km_left: null, hours_left: null, days_left: null, km_pct_left: null, hours_pct_left: null,
  worst_dimension: null, licence_days: null, roadworthy_days: null, state: 'ok', ...over,
});
const VEHICLES = [
  {
    id: 1, fleet_number: 'P09', plate: 'AFD 1001', make_model: 'Isuzu', vehicle_type: 'Open truck',
    department: 'Engineering', driver_id: null, status: 'active', licence_expiry: '2027-06-01', roadworthy_expiry: '2026-12-01', notes: null,
    service: service({ vehicle_id: 1, current_km: 11000, current_hours: 420, km_left: 0, hours_left: 80, days_left: 90, km_pct_left: 0, hours_pct_left: 0.16, worst_dimension: 'km', licence_days: 168, roadworthy_days: -14, state: 'due' }),
  },
  {
    id: 2, fleet_number: 'P10', plate: null, make_model: null, vehicle_type: 'Open truck',
    department: 'Engineering', driver_id: null, status: 'active', licence_expiry: null, roadworthy_expiry: null, notes: null,
    service: service({ vehicle_id: 2, current_km: 9500, current_hours: 300, km_left: 500, hours_left: 200, days_left: 120, km_pct_left: 0.05, hours_pct_left: 0.4, worst_dimension: 'km', state: 'soon' }),
  },
  {
    id: 3, fleet_number: 'HOWO 1', plate: 'AFD 2002', make_model: 'HOWO tipper', vehicle_type: 'Ore truck',
    department: 'Engineering', driver_id: null, status: 'active', licence_expiry: null, roadworthy_expiry: null, notes: null,
    service: service({ vehicle_id: 3, service_recorded: false, state: 'no_reading' }),
  },
];

const spec = {
  route: '/vehicles',
  h1: 'Vehicles',
  data: {
    '/api/vehicles/dashboard': request => (request.method() === 'POST' ? { id: 99 } : VEHICLES),
    '/api/vehicles': request => (request.method() === 'POST' ? { id: 99 } : VEHICLES),
    'PATCH /api/vehicles/1': {},
    'DELETE /api/vehicles/2': {},
    '/api/vehicles/1/readings': [
      { id: 11, vehicle_id: 1, reading_date: '2026-12-10', odometer_km: 11000, engine_hours: 420, recorded_by: 'Clerk', notes: null },
    ],
    '/api/vehicles/1/services': [
      { id: 12, vehicle_id: 1, service_date: '2026-06-01', odometer_km: 1000, engine_hours: 100, description: '10,000 km service' },
    ],
    '/api/drivers': [],
    '/api/vehicles/service-plans': [],
  },
  async ready(page, calls, { check, shot }) {
    check(await page.getByRole('button', { name: 'Open P09' }).isVisible(), 'vehicle cards render');
    check(await page.getByText('Due now by mileage').isVisible(), 'a due vehicle says so in words');
    check(await page.getByText(/500 km to service|5\d\d km to service/).first().isVisible().catch(() => false) || await page.getByText('km to service').first().isVisible(), 'a soon vehicle shows its km countdown');
    check(await page.getByText('Record a reading to start the countdown').isVisible(), 'a vehicle with no reading says what to do');
    await page.getByRole('button', { name: /Service due/ }).first().click();
    check(await page.getByRole('button', { name: 'Open P09' }).isVisible() && !(await page.getByRole('button', { name: 'Open P10' }).isVisible()), 'the Service due tile filters to due vehicles');
    await page.getByRole('button', { name: /^Vehicles/ }).first().click();
    // detail dialog: facts + history
    await page.getByRole('button', { name: 'Open P09' }).click();
    const detail = page.getByRole('dialog', { name: /P09/ });
    await detail.waitFor({ timeout: 5000 });
    await detail.getByText(/000 km/).first().waitFor({ timeout: 5000 }).catch(() => {});
    check(await detail.getByText(/000 km/).first().isVisible(), 'detail shows the odometer reading');
    check(await detail.getByText('10,000 km service').isVisible(), 'detail shows the service history');
    // Let the dialog's fade/zoom settle: an immediate shot catches the panel
    // mid-fade with the page showing through (capture artifact, not layout).
    await page.waitForTimeout(700);
    await shot(page, 'ready@1440');
    await page.keyboard.press('Escape');
  },
  create: {
    open: 'Add vehicle', dialog: 'Add vehicle', path: '/api/vehicles', submit: 'Add vehicle',
    listPath: '/api/vehicles/dashboard',
    requiredText: 'Enter the fleet number, for example P09.',
    async fill(dialog) { await dialog.getByLabel(/^Fleet number/).fill('P99'); },
    async kept(dialog) { return (await dialog.getByLabel(/^Fleet number/).inputValue()) === 'P99'; },
    body: b => b.fleet_number === 'P99' && b.vehicle_type === 'Light vehicle' && b.status === 'active',
  },
  empty: { data: { '/api/vehicles/dashboard': [] }, text: 'No vehicles yet' },
  failing: {
    paths: ['/api/vehicles/dashboard'], text: 'Vehicles could not be loaded', notShown: ['No vehicles yet', 'No vehicles found'],
    async recovered(page, { check }) { check(await page.getByRole('button', { name: 'Open P09' }).isVisible(), 'Try again loads the fleet'); },
  },
};
export default spec;

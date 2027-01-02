// /: home. Real figures only; the live operations figures, the module directory (favourites from each module's menu, list view, search, bulk
// pinning) and tips on demand. No quick actions or category tabs: the sidebar's Favourites and groups already are those. Nothing is invented.
const DATA = {
  '/api/overtime': [{ id: 1 }, { id: 2 }],
  '/api/leaves': [{ id: 1 }],
  '/api/ppe/stats/summary': { expiring_soon: 3, expired: 2 },
};

const spec = {
  route: '/',
  h1: 'Home',
  data: DATA,
  async ready(page, _calls, { check, shot }) {
    const tile = async label => (await page.locator('main').getByText(label, { exact: true }).first().locator('xpath=../../..').innerText()).replace(/\s+/g, ' ');
    await page.getByText('Expiring soon', { exact: true }).waitFor({ timeout: 5000 });
    await page.waitForTimeout(800);
    check(/\b2\b/.test(await tile('Overtime waiting')) && /\b1\b/.test(await tile('Leave waiting')) && /\b2\b/.test(await tile('Expired')) && /\b3\b/.test(await tile('Expiring soon')), 'overtime, leave, expired and expiring-soon PPE figures come from the service');
    check(!(await page.getByText('Open breakdowns', { exact: true }).isVisible().catch(() => false)) && !(await page.getByText('Active work orders', { exact: true }).isVisible().catch(() => false)), 'breakdowns and work orders are no longer Operations today tiles');
    const body = await page.locator('main').innerText();
    check(!/All systems operational|FY2026|Your business, unified|\b156\b|1\.2k/.test(body), 'no invented status line, fiscal label, slogan or module metrics');
    check(!(await page.getByText('Getting started').isVisible().catch(() => false)), 'there is no standing tips banner');
    check(await page.getByRole('heading', { name: 'Operations today' }).isVisible() && !(await page.getByRole('heading', { name: 'Quick actions' }).isVisible().catch(() => false)) && await page.locator('main').getByRole('heading', { name: 'All modules' }).isVisible(), 'the page has its two sections and no quick actions');
    await shot(page, 'overview@1440');

    // long group names in the sidebar wrap instead of being cut off
    const cut = await page.evaluate(() => [...document.querySelectorAll('nav a span, nav button span')].filter(e => e.className.includes?.('line-clamp-2') && e.scrollHeight > e.clientHeight + 1).map(e => e.textContent));
    check(cut.length === 0, 'no navigation label is cut off', cut.join(', '));
    check(await page.getByText('Operations & Maintenance').first().isVisible(), 'a long group name is shown in full');

    // tips on demand
    await page.getByRole('button', { name: 'Tips' }).click();
    check(await page.getByText(/Search here or from the sidebar to jump to any module or action/).isVisible(), 'tips open on request');
    await page.keyboard.press('Escape');

    // CMMS cutover: legacy Maintenance/Equipment leave everyday navigation; routes stay.
    check(await page.getByRole('navigation').getByRole('link', { name: 'Equipment', exact: true }).count() === 0, 'Equipment is out of the sidebar');
    check(await page.getByRole('navigation').getByRole('link', { name: 'Maintenance', exact: true }).count() === 0, 'Maintenance is out of the sidebar');
    check(await page.locator('#modules').getByRole('button', { name: 'More for Equipment', exact: true }).count() === 0, 'Equipment is out of the module directory');
    check(await page.locator('#modules').getByRole('link', { name: 'Work orders' }).first().isVisible(), 'CMMS carries Work orders');
    check(await page.locator('#modules').getByRole('link', { name: 'PM templates' }).first().isVisible(), 'CMMS carries PM templates');

    // favourites come from the module's own menu
    const inventory = () => page.locator('#modules').getByRole('button', { name: 'More for Inventory', exact: true });
    await inventory().click();
    await page.getByRole('menuitem', { name: 'Add to favourites' }).click();
    check((await page.evaluate(() => localStorage.getItem('oz_favorites') || '')).includes('/inventory'), 'the favourite is saved');
    await page.waitForTimeout(500);
    check(await page.getByRole('navigation').getByRole('link', { name: 'Inventory', exact: true }).first().isVisible(), 'favourites appear in the sidebar');
    await inventory().click();
    check(await page.getByRole('menuitem', { name: 'Remove from favourites' }).isVisible(), 'the menu says it is a favourite now');
    await page.keyboard.press('Escape');

    // view toggle
    await page.getByRole('button', { name: 'List view' }).click();
    check(await page.locator('#modules').getByRole('link', { name: 'Personnel' }).first().isVisible(), 'list view still links to modules');
    await page.getByRole('button', { name: 'Grid view' }).click();

    // search via the sidebar scopes the page, ranks title matches first and marks the matched words
    // (search fields rest as a lone icon now — open the field before filling it)
    if ((await page.getByRole('combobox', { name: 'Search modules and pages' }).count()) === 0) await page.getByRole('button', { name: 'Search modules and pages' }).click();
    await page.getByRole('combobox', { name: 'Search modules and pages' }).fill('timesheet');
    // The Escape below means "dismiss the open suggestions": wait for that state instead of racing it.
    await page.getByRole('listbox', { name: 'Search results' }).first().waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('combobox', { name: 'Search modules and pages' }).press('Escape');
    check(await page.getByText(/modules? match/).first().isVisible(), 'searching shows a result count');
    check(await page.locator('#modules mark').count() > 0, 'matched words are highlighted in the results');
    // several words narrow it down (AND): "artisan timesheets" keeps the one Timesheets module
    // (merged NEC + Artisan, 2 Jan 2027) and no separate NEC Timesheets card remains
    await page.getByRole('combobox', { name: 'Search modules and pages' }).fill('artisan timesheets');
    await page.getByRole('listbox', { name: 'Search results' }).first().waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('combobox', { name: 'Search modules and pages' }).press('Escape');
    check(await page.locator('#modules').getByText('Timesheets', { exact: true }).isVisible(), 'multi-word search keeps the full match');
    check(await page.locator('#modules').getByRole('link', { name: 'NEC Timesheets' }).count() === 0, 'multi-word search drops the partial match');
    await page.getByRole('button', { name: 'Clear search' }).first().click();
    check(await page.getByRole('heading', { level: 1, name: 'Home' }).isVisible(), 'clearing search restores the page');

    // select several modules and pin them together
    await page.getByRole('button', { name: 'More ways to work with modules' }).click();
    await page.getByRole('menuitem', { name: 'Select several to favourite' }).click();
    await page.getByRole('button', { name: 'Work orders', exact: true }).first().click();
    await page.getByRole('button', { name: 'Breakdowns', exact: true }).first().click();
    check(await page.getByText('2 modules selected').isVisible(), 'the selection is counted');
    await page.getByRole('button', { name: 'Add to favourites' }).click();
    const favs = await page.evaluate(() => localStorage.getItem('oz_favorites') || '');
    check(favs.includes('/maintenance') && favs.includes('/breakdowns'), 'bulk pinning saves every selected module');

    // homepage search suggests as you type and navigates on choose
    if ((await page.getByRole('combobox', { name: 'Search MyOffice' }).count()) === 0) await page.getByRole('button', { name: 'Search MyOffice' }).click();
    await page.getByRole('combobox', { name: 'Search MyOffice' }).fill('leave');
    const suggestion = page.getByRole('option', { name: /Leaves/ });
    await suggestion.waitFor({ timeout: 5000 });
    check(await suggestion.isVisible(), 'homepage search suggests as you type');
    await suggestion.click();
    await page.waitForURL('**/leaves', { timeout: 8000 });
    check(page.url().includes('/leaves'), 'choosing a suggestion navigates', page.url());
    await page.goto(new URL('/', page.url()).toString(), { waitUntil: 'load' });
    await page.getByRole('heading', { level: 1, name: 'Home' }).waitFor({ timeout: 8000 });
  },
  empty: { data: { '/api/overtime': [], '/api/leaves': [] }, text: 'No data' },
};

export default spec;

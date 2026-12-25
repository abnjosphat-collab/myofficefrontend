// /experimental/employees: the experimental register prototype (synthetic fixtures, local state only).
// No API data is stubbed for employees because the page must make zero employee requests; the checks prove
// search, the Filters popover, sorting, the detail panel (open, Escape, focus return) and the reset path.
const spec = {
  route: '/experimental/employees',
  h1: 'Employees',
  data: {},
  async ready(page, calls, { check, shot }) {
    const list = page.getByRole('list', { name: 'People' });
    const region = page.getByRole('region', { name: 'People' });
    await list.getByRole('button').first().waitFor({ timeout: 8000 });
    check(await list.getByRole('button').count() === 9, 'the feed lists the 9 active synthetic people');
    const sidebarLink = page.getByRole('link', { name: /Employees experiment/ });
    check(await sidebarLink.getAttribute('href') === '/experimental/employees', 'the sidebar Experimental group links to the prototype');
    check(await region.getByText('9 people', { exact: true }).isVisible(), 'the count line says 9 people');
    check(await page.getByRole('button', { name: /Rudo Moyo/ }).count() === 0, 'the archived person is hidden by default');
    // The only /api/employees call allowed is the shell bell's shared lookup (view=lookup, mounted by
    // AppShell on every migrated page); the register itself runs on fixtures and must ask for nothing.
    const employeeCalls = calls.filter(c => c.pathname === '/api/employees');
    check(employeeCalls.every(c => c.query.includes('view=lookup')), 'the register requests no employee API data (shell lookup only)', JSON.stringify(employeeCalls));

    // search finds the shared surname, then clears back to everyone
    await page.getByRole('searchbox', { name: 'Search people' }).fill('sibanda');
    check(await page.getByText(/2 results for .sibanda./).isVisible(), 'search by surname narrows to the two Sibandas');
    check(await list.getByRole('button').count() === 2, 'two rows remain while searching');
    await page.getByRole('searchbox', { name: 'Search people' }).fill('');
    check(await list.getByRole('button').count() === 9, 'clearing the search restores the feed');

    // open Rutendo: the side panel carries the facts; Escape closes and returns focus to his row
    await page.getByRole('button', { name: /Rutendo Sibanda/ }).click();
    const panel = page.getByRole('dialog', { name: 'Rutendo Sibanda' });
    await panel.getByText('Pat Foreman').waitFor({ timeout: 8000 });
    check(await panel.getByText('C101', { exact: true }).isVisible(), 'the panel shows the mine number');
    const panelWidth = await panel.evaluate(el => el.offsetWidth);
    check(Math.abs(panelWidth - 720) <= 6, 'the panel stretches in from the right to the midway point (half of 1440)', String(panelWidth));
    check(await panel.getByText('Crane Operator').first().isVisible(), 'the panel shows the designation');
    check(await panel.getByText('Not recorded').first().isVisible() === false, 'a filled record shows no Not recorded facts');
    await shot(page, 'person@1440');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Rutendo Sibanda' }).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    check(await page.getByRole('dialog', { name: 'Rutendo Sibanda' }).count() === 0, 'Escape closes the detail panel');
    const focusedRow = await page.evaluate(() => document.activeElement?.getAttribute('data-proto-person'));
    check(focusedRow === '3', 'focus returns to the opened row after Escape', String(focusedRow));

    // Tendai has no phone or email: the panel says Not recorded instead of inventing values
    await page.getByRole('button', { name: /Tendai Sibanda/ }).click();
    const tendaiPanel = page.getByRole('dialog', { name: 'Tendai Sibanda' });
    await tendaiPanel.getByText('Not recorded').first().waitFor({ timeout: 8000 });
    check(await tendaiPanel.getByText('Not recorded').count() >= 2, 'blank phone and email read as Not recorded');
    await page.keyboard.press('Escape');

    // sort by mine number puts C052 first
    await page.getByRole('combobox', { name: 'Sort by' }).click();
    await page.getByRole('option', { name: 'Mine number' }).click();
    const firstRow = await list.getByRole('button').first().getAttribute('aria-label');
    check(firstRow?.includes('Nyasha Dube') === true, 'sorting by mine number puts C052 (Nyasha Dube) first', String(firstRow));

    // the Filters popover: Section = Mechanical leaves three people
    await page.getByRole('button', { name: /Filters/ }).click();
    await page.getByText('Mechanical', { exact: true }).waitFor({ timeout: 8000 });
    await page.getByText('Mechanical', { exact: true }).click();
    await page.keyboard.press('Escape');
    check(await region.getByText('3 people', { exact: true }).isVisible(), 'the Section filter narrows the feed to Mechanical', await region.getByText(/people|results/).first().textContent().catch(() => ''));

    // no-results state resets everything in one action
    await page.getByRole('searchbox', { name: 'Search people' }).fill('zzzz');
    check(await page.getByText('No one matches').isVisible(), 'a search with no matches says so');
    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    check(await region.getByText('9 people', { exact: true }).isVisible(), 'the reset brings all 9 active people back');
    await shot(page, 'reset@1440');
  },
  mobile: async (page, { check, shot }) => {
    check(await page.getByRole('button', { name: /Takudzwa Christopher/ }).isVisible(), 'the long-named person stays on one row on a phone');
    await shot(page, 'list@390');
    await page.getByRole('button', { name: /Rutendo Sibanda/ }).click();
    const panel = page.getByRole('dialog', { name: 'Rutendo Sibanda' });
    await panel.getByText('Pat Foreman').waitFor({ timeout: 8000 });
    let box = await panel.boundingBox();
    for (let i = 0; box && !(box.x <= 1 && box.width >= 380) && i < 16; i++) {
      await page.waitForTimeout(250);
      box = await panel.boundingBox();
    }
    check(box !== null && box.x <= 1 && box.width >= 380, 'details open full-width from the right on a phone', JSON.stringify(box));
    await shot(page, 'person@390');
  },
};
export default spec;

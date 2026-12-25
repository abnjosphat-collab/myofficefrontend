// /experimental/nec-timesheets: the person-first NEC timesheet prototype (synthetic fixtures, local state).
// Dates are computed with the same NEC cycle rule as the page (13th-12th, rolling after the 16th) so the
// spec exercises the current period exactly as fixtures generate it.
const now = new Date();
const cycleMonth = now.getMonth() + (now.getDate() > 16 ? 1 : 0);
const periodStart = new Date(now.getFullYear(), cycleMonth - 1, 13);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const at = offset => { const d = new Date(periodStart); d.setDate(d.getDate() + offset); return iso(d); };
const totalDays = Math.round((new Date(now.getFullYear(), cycleMonth, 12) - periodStart) / 86400000) + 1;

const spec = {
  route: '/experimental/nec-timesheets',
  h1: 'NEC timesheets',
  data: {},
  async ready(page, calls, { check, shot }) {
    await page.getByRole('heading', { name: /Ann Alpha — Fitter/ }).waitFor({ timeout: 8000 });
    check(await page.getByText(`18/${totalDays} ·`, { exact: false }).first().isVisible(), 'Ann starts with 16 entered days plus 2 derived-covered days filled');
    const employeeCalls = calls.filter(c => c.pathname === '/api/employees');
    check(employeeCalls.every(c => c.query.includes('view=lookup')), 'the register requests no employee API data (shell lookup only)', JSON.stringify(employeeCalls));

    // One tap: Standard on a blank day saves at once and moves the filled count.
    await page.getByRole('button', { name: `Standard shift for Ann Alpha on ${at(15)}` }).click();
    check(await page.getByText(/Standard saved for Ann Alpha/).isVisible(), 'one-tap Standard saves the day');
    check(await page.getByText(`19/${totalDays} ·`).first().isVisible(), 'the filled count moves to 19');
    await shot(page, 'days@1440');

    // One tap: Off on another blank day.
    await page.getByRole('button', { name: `Off for Ann Alpha on ${at(18)}` }).click();
    check(await page.getByText(/Off saved for Ann Alpha/).isVisible(), 'one-tap Off saves the day');

    // Editor panel: custom times for an entered day, saved from the panel.
    await page.locator(`[data-xnec-day="1:${at(20)}"]`).click();
    const panel = page.getByRole('dialog', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s/ });
    await panel.getByRole('combobox', { name: 'Day kind' }).waitFor({ timeout: 8000 });
    await panel.getByRole('combobox', { name: 'Day kind' }).click();
    await page.getByRole('option', { name: 'Custom times' }).click();
    await panel.getByLabel('Start time').fill('07:00');
    await panel.getByLabel('End time').fill('12:00');
    await panel.getByRole('button', { name: 'Save day' }).click();
    check(await page.getByText(/Custom hours saved for Ann Alpha/).isVisible(), 'custom times save from the panel');
    check(await page.locator(`#xnec-1-${at(20)}`).getByText('Custom 07:00–12:00 · 5h').isVisible(), 'the day row shows the custom hours');

    // Escape closes the panel and returns focus to the day row.
    await page.locator(`[data-xnec-day="1:${at(15)}"]`).click();
    await page.getByRole('dialog', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s/ }).waitFor({ timeout: 8000 });
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s/ }).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    check(await page.getByRole('dialog', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s/ }).count() === 0, 'Escape closes the day editor');
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-xnec-day'));
    check(focused === `1:${at(15)}`, 'focus returns to the day row after Escape', String(focused));

    // Drag fill: press the source day's Fill handle and drag to the last day; the range previews, release fills.
    const fillHandle = page.getByRole('button', { name: `Fill from Ann Alpha on ${at(20)}` });
    await fillHandle.scrollIntoViewIfNeeded();
    const targetRow = page.locator(`#xnec-1-${at(22)}`);
    await targetRow.scrollIntoViewIfNeeded();
    const hb = await fillHandle.boundingBox();
    const tb = await targetRow.boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(tb.x + 40, tb.y + tb.height / 2, { steps: 14 });
    check(await page.getByText(/Release to apply/).isVisible(), 'dragging previews the fill range and count');
    await shot(page, 'dragfill@1440');
    await page.mouse.up();
    check(await page.getByText(/Filled 2 days/).isVisible(), 'releasing the drag fills the two blank days and keeps entered days');

    // Click-click backup: Fill… then "Fill to here" on the last day.
    await page.getByRole('button', { name: `Fill from Ann Alpha on ${at(20)}` }).click();
    check(await page.getByText(/tap the last day to fill to/).isVisible(), 'the fill banner names the source day');
    await page.getByRole('button', { name: `Fill to ${at(24)}` }).click();
    check(await page.getByText(/Filled 2 days/).isVisible(), 'Fill to here fills the next two blank days');

    // Crew day: one date for everyone unfilled that day.
    await page.getByRole('button', { name: 'Crew day…' }).click();
    await page.getByLabel('Crew day date').fill(at(25));
    check(await page.getByText('6 of 6 people unfilled that day').isVisible(), 'the crew scope counts everyone unfilled on the chosen day');
    await page.getByRole('button', { name: 'Apply to crew' }).click();
    check(await page.getByText(/Standard for 6 people/).isVisible(), 'crew day applies Standard to all six');

    // Person switch: Bob is a night-role person, so Night is his primary one-tap action.
    await page.getByRole('combobox', { name: 'Person' }).click();
    await page.getByRole('option', { name: /Bob Beta/ }).click();
    await page.getByRole('heading', { name: /Bob Beta — Winding Engine Driver/ }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: `Night shift for Bob Beta on ${at(13)}` }).click();
    check(await page.locator(`#xnec-2-${at(13)}`).getByText('Night · 12h', { exact: true }).isVisible(), 'Bob records a night shift in one tap');

    // Download summary expands the totals into words.
    await page.getByRole('button', { name: 'Download summary' }).click();
    check(await page.getByText(/Payable \d+\.\d+h\. Prototype only/).isVisible(), 'the download summary states the payable total');
    await shot(page, 'summary@1440');

    // Period navigation returns via Current period.
    await page.getByRole('button', { name: 'Next NEC period' }).click();
    check(await page.getByRole('button', { name: 'Current period' }).isVisible(), 'leaving the current period offers the way back');
    await page.getByRole('button', { name: 'Current period' }).click();
    check(await page.getByRole('button', { name: 'Current period' }).count() === 0, 'Current period returns to this cycle');
  },
  mobile: async (page, { check, shot }) => {
    check(await page.getByRole('heading', { name: /Ann Alpha — Fitter/ }).isVisible(), 'the person header fits a phone');
    await shot(page, 'list@390');
    // Derived leave day: one-tap actions are held back; the panel explains the cover.
    const leaveBtn = page.getByRole('button', { name: `Standard shift for Ann Alpha on ${at(16)}` });
    check(await leaveBtn.isDisabled(), 'a derived leave day cannot be one-tap overwritten');
    await page.locator(`[data-xnec-day="1:${at(16)}"]`).click();
    const panel = page.getByRole('dialog', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s/ });
    await panel.getByText(/From Leaves/).waitFor({ timeout: 8000 });
    check(await panel.getByText(/covered by its source module/).isVisible(), 'the panel names the derived cover');
    await shot(page, 'panel@390');
    await page.keyboard.press('Escape');
  },
};
export default spec;

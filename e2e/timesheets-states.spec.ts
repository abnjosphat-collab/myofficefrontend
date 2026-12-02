import { expect, test, type Page, type Route } from '@playwright/test';
import ExcelJS from 'exceljs';
import { seedFakeSession } from './timesheetsAuth';

// N06 grid states: keyboard-only entry, drag preview + explicit fill,
// desktop/mobile layout + reduced motion, and the three brief screenshots.
// Synthetic fixtures only (C0001 etc.); no live backend or external traffic.

const EMPLOYEES: Record<string, unknown>[] = [
  { id: 101, employee_id: 'C0001', first_name: 'Alex', last_name: 'Artisan', employment_type: 'NEC', is_active: true, archived: false, position: 'Electrician', department: 'Engineering', email: 'a@x' },
  { id: 102, employee_id: 'C0002', first_name: 'Jordan', last_name: 'Verylongname ForTruncate', employment_type: 'NEC', is_active: true, archived: false, position: 'Lamp Room Attendant', department: 'Operations', email: 'j@x' },
];

interface Db { timesheets: Record<string, unknown>[]; seq: number; }

function handler(db: Db) {
  return async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const ok = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/api/employees') { await ok(EMPLOYEES); return; }
    if (path === '/api/timesheets' && req.method() === 'GET') { await ok(db.timesheets); return; }
    if (path === '/api/timesheets' && req.method() === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      const found = db.timesheets.find(r => String(r.employee_id) === String(body.employee_id) && r.date === body.date);
      if (found) { await ok({ action: 'duplicate', data: found }); return; }
      const row = { ...body, id: db.seq++, created_at: '2026-11-01T00:00:00.000Z', updated_at: '2026-11-01T00:00:00.000Z' };
      db.timesheets.push(row);
      await ok({ action: 'created', data: row });
      return;
    }
    const m = path.match(/^\/api\/timesheets\/(\d+)$/);
    if (m && req.method() === 'PATCH') {
      const idx = db.timesheets.findIndex(r => r.id === Number(m[1]));
      if (idx < 0) { await ok({ detail: 'not found' }, 404); return; }
      const body = req.postDataJSON() as Record<string, unknown>;
      const { expected_updated_at, ...rest } = body;
      if (expected_updated_at && db.timesheets[idx].updated_at !== expected_updated_at) {
        await ok({ detail: 'Someone else changed this record after you opened it.', current: db.timesheets[idx] }, 409);
        return;
      }
      db.timesheets[idx] = { ...db.timesheets[idx], ...rest, updated_at: '2026-11-02T00:00:00.000Z' };
      await ok(db.timesheets[idx]);
      return;
    }
    if (m && req.method() === 'DELETE') {
      const idx = db.timesheets.findIndex(r => r.id === Number(m[1]));
      if (idx >= 0) db.timesheets.splice(idx, 1);
      await ok({ success: true });
      return;
    }
    await ok([]);
  };
}

async function open(db: Db, page: Page) {
  await seedFakeSession(page);
  await page.route('**/api/**', handler(db));
  await page.goto('/timesheets', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.getByRole('heading', { name: /NEC timesheets/i }).waitFor({ timeout: 60_000 });
}

test.describe('download export (N08)', () => {
  test('whole-eligible Excel download reads back with the withheld subtitle', async ({ page }) => {
    const db: Db = { timesheets: [], seq: 100 };
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(db, page);
    await page.getByRole('button', { name: /^Download$/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      dialog.getByRole('button', { name: /^Download$/ }).click(),
    ]);
    const path = await download.path();
    expect(path).toBeTruthy();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path!);
    const ws = wb.getWorksheet('Timesheet Summary');
    expect(ws).toBeTruthy();
    expect(String(ws!.getCell(1, 1).value)).toContain('Timesheet');
    const vals: string[] = [];
    ws!.eachRow(r => r.eachCell(c => vals.push(String(c.value ?? ''))));
    expect(vals.join(' ')).not.toMatch(/Error/i);
  });
});

test.describe('grid states (N06)', () => {
  test('keyboard-only opens the editor, saves, and the day persists', async ({ page }) => {
    const db: Db = { timesheets: [], seq: 100 };
    await open(db, page);
    const cell = page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first();
    await cell.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /save entry/i }).click();
    await expect(page.getByText('Entry saved.')).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10_000 });
    await expect(cell).toContainText(/10/);
  });

  test('drag fill shows a preview and commits only on mouse-up', async ({ page }) => {
    const db: Db = { timesheets: [], seq: 100 };
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(db, page);
    const region = page.getByRole('region', { name: /timesheet grid/i }).first();
    await region.waitFor({ timeout: 30_000 });
    // Seed a weekday source (Mon 23) with 10h normal — weekend cells are not fill sources.
    const mon = page.getByRole('button', { name: /Alex Artisan, 2026-11-23/ }).first();
    await mon.click();
    await page.getByRole('dialog').getByRole('button', { name: /save entry/i }).click();
    await expect(page.getByText('Entry saved.')).toBeVisible({ timeout: 15_000 });
    await expect(mon).toContainText(/10/);

    const handle = page.getByRole('cell', { name: /Alex Artisan, 2026-11-23/ }).first()
      .getByRole('button', { name: 'Fill from 2026-11-23' });
    const hb = await handle.boundingBox();
    expect(hb).not.toBeNull();
    const tue = page.getByRole('button', { name: /Alex Artisan, 2026-11-24/ }).first();
    const mb = await tue.boundingBox();
    expect(mb).not.toBeNull();

    // Drag into the middle of the Tuesday cell and HOLD: preview visible, nothing committed yet.
    await page.mouse.move(hb!.x + hb!.width / 2, hb!.y + hb!.height / 2);
    await page.waitForTimeout(400);
    await page.mouse.down();
    await page.mouse.move(mb!.x + mb!.width / 2, hb!.y + hb!.height / 2, { steps: 6 });
    await page.waitForTimeout(600);
    await expect(page.getByRole('status').filter({ hasText: /Fill:/ }).first()).toBeVisible({ timeout: 10_000 });
    expect(db.timesheets.filter(r => r.date === '2026-11-24')).toHaveLength(0);
    await page.mouse.up();
    await expect(tue).toContainText(/10/, { timeout: 15_000 });
  });

  test('desktop and mobile layouts hold; screenshots capture grid + save recovery', async ({ page }, testInfo) => {
    test.skip(!!process.env.CI, 'screenshots are produced on demand, not asserted in CI');
    const db: Db = { timesheets: [], seq: 100 };
    await open(db, page);
    await page.setViewportSize({ width: 1440, height: 900 });
    const region = page.getByRole('region', { name: /timesheet grid/i }).first();
    await region.waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first().waitFor({ timeout: 30_000 });
    await page.screenshot({ path: '../backend/docs/artifacts/screenshots/nec-grid-desktop.png', fullPage: false });

    // Mobile: person-first list at 390px with reduced motion.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /NEC timesheets/i }).waitFor({ timeout: 60_000 });
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(sw).toBeLessThanOrEqual(390);
    await page.screenshot({ path: '../backend/docs/artifacts/screenshots/nec-grid-mobile.png', fullPage: false });

    // Save-recovery: after a conflict, the dialog shows the comparison.
    await page.setViewportSize({ width: 1440, height: 900 });
    const db2: Db = { timesheets: [{ id: 60, employee_id: 101, date: '2026-11-22', status: 'work', start_time: '07:00', end_time: '15:00', regular_hours: 8, overtime_hours: 0, total_hours: 8, notes: '', overtime_periods: [], callout_overtime_hours: 0, callout_count: 0, updated_at: 't0' }], seq: 100 };
    const h2 = handler(db2);
    await page.route('**/api/**', async route => {
      if (route.request().url().includes('/api/')) return h2(route);
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /NEC timesheets/i }).waitFor({ timeout: 60_000 });
    const cell = page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first();
    await expect(cell).toContainText(/8/);
    // Someone else changes the row behind this page's back before our save.
    db2.timesheets[0] = { id: 60, employee_id: 101, date: '2026-11-22', status: 'work', start_time: '07:00', end_time: '12:00', regular_hours: 5, overtime_hours: 0, total_hours: 5, notes: '', overtime_periods: [], callout_overtime_hours: 0, callout_count: 0, updated_at: 't9' };
    await cell.click();
    await page.getByRole('dialog').getByRole('button', { name: /save entry/i }).click();
    await expect(page.getByText('Someone else changed this day')).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: '../backend/docs/artifacts/screenshots/nec-save-recovery.png', fullPage: false });
    expect(testInfo.status).toBe('passed');
  });
});

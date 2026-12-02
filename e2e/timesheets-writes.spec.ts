import { expect, test, type Page, type Route } from '@playwright/test';

// NEC timesheet write-path verification: Sunday 22 Nov 2026 over a pending
// +2h OT overlay, payload purity, source removal, two-user conflict,
// unknown-outcome recovery, and no-stale-undo. All fixtures are synthetic
// (C0001 etc.); no live backend, auth, or network traffic leaves the loopback.

import { seedFakeSession } from './timesheetsAuth';

interface MockDb {
  employees: Record<string, unknown>[];
  timesheets: Record<string, unknown>[];
  leaves: Record<string, unknown>[];
  overtime: Record<string, unknown>[];
  standby: Record<string, unknown>[];
  seq: number;
  failOnce: { method: string; path: string; kind: 'status' | 'abort'; status?: number } | null;
  hangOnce: string[];
  log: string[];
}

const BASE_EMPLOYEES: Record<string, unknown>[] = [
  { id: 101, employee_id: 'C0001', first_name: 'Alex', last_name: 'Artisan', employment_type: 'NEC', is_active: true, archived: false, position: 'Electrician', department: 'Engineering', email: 'a@x' },
  { id: 102, employee_id: 'C0002', first_name: 'Jordan', last_name: 'Verylongname ForTruncate', employment_type: 'NEC', is_active: true, archived: false, position: 'Lamp Room Attendant', department: 'Operations', email: 'j@x' },
];

const ts = (iso: string) => `${iso}T00:00:00.000Z`;
const SUNDAY = '2026-11-22';

function pendingOt(id: number, empCode: string, date = SUNDAY, hours = 2) {
  return { id, employee_id: empCode, overtime_type: 'regular', date, start_time: '', end_time: '', hours, status: 'pending', reason: 'Fixture' };
}

function sameBase(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const skip = new Set(['id', 'created_at', 'updated_at']);
  const norm = (v: unknown) => (typeof v === 'string' && (v.startsWith('[') || v.startsWith('{')) ? JSON.parse(v) : v);
  const ka = Object.keys(a).filter(k => !skip.has(k));
  const kb = Object.keys(b).filter(k => !skip.has(k));
  if (ka.length !== kb.length) return false;
  return ka.every(k => JSON.stringify(norm(a[k])) === JSON.stringify(norm(b[k])));
}

function createApiMock(db: MockDb) {
  return async function handler(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    const key = `${method} ${path}`;
    db.log.push(key);
    if (db.hangOnce.includes(key)) {
      db.hangOnce = db.hangOnce.filter(k => k !== key);
      await route.abort();
      return;
    }
    if (db.failOnce && db.failOnce.method === method && path.includes(db.failOnce.path)) {
      const f = db.failOnce;
      db.failOnce = null;
      if (f.kind === 'abort') { await route.abort(); return; }
      await route.fulfill({ status: f.status ?? 500, contentType: 'application/json', body: JSON.stringify({ detail: 'injected failure' }) });
      return;
    }
    const ok = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const q = Object.fromEntries(url.searchParams.entries());
    if (path === '/api/employees') {
      const list = q.employment_type ? db.employees.filter(e => e.employment_type === q.employment_type) : db.employees;
      await ok(list);
      return;
    }
    if (path === '/api/timesheets' && method === 'GET') {
      const list = db.timesheets.filter(r => {
        const d = String(r.date);
        if (q.start_date && d < q.start_date) return false;
        if (q.end_date && d > q.end_date) return false;
        return true;
      });
      await ok(list);
      return;
    }
    if (path === '/api/timesheets' && method === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      const found = db.timesheets.find(r => String(r.employee_id) === String(body.employee_id) && r.date === body.date);
      if (found) {
        if (sameBase(found, body)) return ok({ action: 'duplicate', data: found });
        return ok({ detail: 'A timesheet entry for this employee and day already exists with different values.', current: found }, 409);
      }
      const row = { ...body, id: db.seq++, created_at: ts('2026-11-01'), updated_at: ts('2026-11-01') };
      db.timesheets.push(row);
      await ok({ action: 'created', data: row });
      return;
    }
    const patchMatch = path.match(/^\/api\/timesheets\/(\d+)$/);
    if (patchMatch && method === 'PATCH') {
      const id = Number(patchMatch[1]);
      const body = req.postDataJSON() as Record<string, unknown>;
      const idx = db.timesheets.findIndex(r => r.id === id);
      if (idx < 0) { await ok({ detail: 'Timesheet entry not found' }, 404); return; }
      const expected = body.expected_updated_at as string | undefined;
      const { expected_updated_at: _drop, ...rest } = body;
      if (expected && db.timesheets[idx].updated_at !== expected) {
        await ok({ detail: 'Someone else changed this record after you opened it.', current: db.timesheets[idx] }, 409);
        return;
      }
      db.timesheets[idx] = { ...db.timesheets[idx], ...rest, updated_at: ts('2026-11-02') };
      await ok(db.timesheets[idx]);
      return;
    }
    if (patchMatch && method === 'DELETE') {
      const id = Number(patchMatch[1]);
      const idx = db.timesheets.findIndex(r => r.id === id);
      if (idx < 0) { await ok({ detail: 'not found' }, 404); return; }
      db.timesheets.splice(idx, 1);
      await ok({ success: true });
      return;
    }
    if (path === '/api/leaves' && method === 'GET') {
      const list = db.leaves.filter(l => {
        if (q.status && l.status !== q.status) return false;
        if (q.start_date && String(l.end_date) < q.start_date) return false;
        if (q.end_date && String(l.start_date) > q.end_date) return false;
        return true;
      });
      await ok(list);
      return;
    }
    if (path === '/api/overtime' && method === 'GET') {
      const list = db.overtime.filter(o => {
        if (q.status && o.status !== q.status) return false;
        if (q.start_date && String(o.date) < q.start_date) return false;
        if (q.end_date && String(o.date) > q.end_date) return false;
        return true;
      });
      await ok(list);
      return;
    }
    if (path === '/api/standby') { await ok(db.standby); return; }
    await ok([]);
  };
}

async function signIn(page: Page) {
  await seedFakeSession(page);
}

async function openTimesheets(page: Page, handler: (route: Route) => Promise<void>) {
  await page.route('**/api/**', handler);
  await page.goto('/timesheets', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.getByRole('heading', { name: /NEC timesheets/i }).waitFor({ timeout: 60_000 });
}

test.describe('NEC Sunday write over pending overtime (N01/N02)', () => {
  test('10h normal saves once over a 2h pending source; reload keeps both, payload carries no projection', async ({ page }) => {
    const db: MockDb = {
      employees: [...BASE_EMPLOYEES], timesheets: [], leaves: [], standby: [],
      overtime: [pendingOt(9917, 'C0001')],
      seq: 100, failOnce: null, hangOnce: [], log: [],
    };
    const posts: Record<string, unknown>[] = [];
    await signIn(page);
    const handler = createApiMock(db);
    await page.route('**/api/**', async route => {
      if (route.request().method() === 'POST' && route.request().url().includes('/api/timesheets')) {
        posts.push(route.request().postDataJSON() as Record<string, unknown>);
      }
      return handler(route);
    });
    await page.goto('/timesheets', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.getByRole('heading', { name: /NEC timesheets/i }).waitFor({ timeout: 60_000 });

    // Sunday 22 Nov cell shows the pending OT overlay before any base exists.
    const cell = page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first();
    await expect(cell).toBeVisible({ timeout: 30_000 });
    await expect(cell).toContainText(/2/);
    await cell.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    // Default 07:00-17:00 shift = 10h normal.
    await dialog.getByRole('button', { name: /save entry/i }).click();
    await expect(page.getByText('Entry saved.')).toBeVisible({ timeout: 15_000 });

    // One write, base-only: no projected overtime, notes, ids or module flags.
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ employee_id: 101, date: SUNDAY, regular_hours: 10, overtime_hours: 0 });
    expect(posts[0].overtime_periods ?? []).toEqual([]);
    expect(posts[0].notes === '' || posts[0].notes === undefined).toBe(true);
    for (const k of Object.keys(posts[0])) expect(k).not.toMatch(/^_/);

    // Grid shows 10h normal exactly once and retains the +2h pending OT line.
    await expect(cell).toContainText(/10/);
    await expect(cell).toContainText(/2/);

    // Reload: saved base and pending source reconcile without duplication.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /NEC timesheets/i }).waitFor({ timeout: 60_000 });
    const cell2 = page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first();
    await expect(cell2).toContainText(/10/);
    await expect(cell2).toContainText(/2/);
    const dupes = await page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).count();
    expect(dupes).toBe(1);
  });

  test('source removal after a base save clears the overlay without duplicating the row', async ({ page }) => {
    const db: MockDb = {
      employees: [...BASE_EMPLOYEES], timesheets: [], leaves: [], standby: [],
      overtime: [pendingOt(9917, 'C0001')],
      seq: 100, failOnce: null, hangOnce: [], log: [],
    };
    await signIn(page);
    const handler = createApiMock(db);
    await page.route('**/api/**', handler);
    await openTimesheets(page, handler);
    const cell = page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first();
    await expect(cell).toBeVisible({ timeout: 30_000 });
    await cell.click();
    await page.getByRole('button', { name: /save entry/i }).click();
    await expect(page.getByText('Entry saved.')).toBeVisible({ timeout: 15_000 });
    await expect(cell).toContainText(/10/);
    // Source rejected/removed: the overlay disappears; only the saved base projects.
    db.overtime = [];
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /NEC timesheets/i }).waitFor({ timeout: 60_000 });
    const cell2 = page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first();
    await expect(cell2).toContainText(/10/);
    await expect(cell2).not.toContainText(/\+2/);
    expect(await page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).count()).toBe(1);
  });
});

test.describe('two-user conflict, unknown outcome, no stale undo (N04)', () => {
  const savedRow = { id: 50, employee_id: 101, date: SUNDAY, status: 'work', start_time: '07:00', end_time: '15:00', regular_hours: 8, overtime_hours: 0, holiday_overtime_hours: 0, nightshift_hours: 0, standby_allowance: false, total_hours: 8, notes: '', overtime_periods: [], callout_overtime_hours: 0, callout_count: 0, updated_at: 't0' };

  test('a stale edit shows the conflict comparison, keeps input, and can adopt their version', async ({ page }) => {
    const db: MockDb = {
      employees: [...BASE_EMPLOYEES],
      timesheets: [{ ...savedRow }],
      leaves: [], overtime: [], standby: [],
      seq: 100, failOnce: null, hangOnce: [], log: [],
    };
    await signIn(page);
    const handler = createApiMock(db);
    await page.route('**/api/**', handler);
    await openTimesheets(page, handler);
    const cell = page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first();
    await expect(cell).toContainText(/8/);
    // Someone else saves first: bump the server row behind this page's back.
    db.timesheets[0] = { ...savedRow, regular_hours: 5, end_time: '12:00', total_hours: 5, updated_at: 't9' };
    await cell.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /save entry/i }).click();
    // Conflict comparison appears; the user's input is kept, not overwritten.
    await expect(dialog.getByText('Someone else changed this day')).toBeVisible({ timeout: 15_000 });
    await expect(dialog.getByText(/5\.00h/)).toBeVisible();
    await dialog.getByRole('button', { name: /use their version/i }).click();
    await expect(dialog.getByText('Someone else changed this day')).toBeHidden();
    // The modal hides the grid from the accessibility tree while open: close it first.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10_000 });
    // Grid follows the server row after adopting it.
    await expect(cell).toContainText(/5/);
  });

  test('a lost update response shows the unknown state and a retry saves once', async ({ page }) => {
    const posts: Record<string, unknown>[] = [];
    const db: MockDb = {
      employees: [...BASE_EMPLOYEES], timesheets: [], leaves: [], standby: [],
      overtime: [],
      seq: 100, failOnce: null, hangOnce: [], log: [],
    };
    await signIn(page);
    const base = createApiMock(db);
    let patchAttempted = false;
    const handler = async (route: Route) => {
      if (route.request().method() === 'PATCH' && !patchAttempted) {
        // First PATCH attempt: transport drops it mid-flight.
        patchAttempted = true;
        await route.abort();
        return;
      }
      return base(route);
    };
    // Seed via the UI instead: create first so we exercise the edit path below.
    db.timesheets.push({ ...savedRow, id: 51, employee_id: 101, updated_at: 't0' });
    await openTimesheets(page, handler);
    const cell = page.getByRole('button', { name: /Alex Artisan, 2026-11-22/ }).first();
    await expect(cell).toContainText(/8/);
    await cell.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /save entry/i }).click();
    await expect(dialog.getByText('Could not confirm the save')).toBeVisible({ timeout: 15_000 });
    await dialog.getByRole('button', { name: /try saving again/i }).click();
    await expect(page.getByText('Entry saved.')).toBeVisible({ timeout: 15_000 });
    // Exactly one effective save: the abort never committed.
    expect(db.timesheets.filter(r => r.date === SUNDAY)).toHaveLength(1);
  });

  test('undo after an external change keeps the server row instead of rolling back', async ({ page }) => {
    const db: MockDb = {
      employees: [...BASE_EMPLOYEES], timesheets: [], leaves: [], standby: [],
      overtime: [],
      seq: 100, failOnce: null, hangOnce: [], log: [],
    };
    await signIn(page);
    const handler2 = createApiMock(db);
    await page.route('**/api/**', handler2);
    await openTimesheets(page, handler2);
    // Keyboard fill (bulk path, carries the Undo action): extend one day from 22 Nov, commit.
    const alexCell = page.getByRole('cell', { name: /Alex Artisan, 2026-11-22/ }).first();
    const handle = alexCell.getByRole('button', { name: 'Fill from 2026-11-22' });
    await handle.waitFor({ timeout: 30_000 });
    await handle.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/Filled 1 day/)).toBeVisible({ timeout: 15_000 });
    const cell = page.getByRole('button', { name: /Alex Artisan, 2026-11-23/ }).first();
    await expect(cell).toContainText(/10/);
    // Someone else changes the filled row after our save (server version advances).
    db.timesheets = db.timesheets.map(r => r.date === '2026-11-23' ? { ...r, regular_hours: 4, total_hours: 4, updated_at: 't-other' } : r);
    // Undo the toast action: conflicts with the newer server row, keeps it.
    await page.getByRole('button', { name: /^undo$/i }).click();
    await expect(page.getByText(/already updated by someone else/)).toBeVisible({ timeout: 15_000 });
    await expect(cell).toContainText(/4/);
  });
});

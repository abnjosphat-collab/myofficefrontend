// components/app-shell/reminderAlarm.test.ts — which reminders fire on this
// device: fired-set suppression, the cross-tab claim window, ordering.
import { describe, expect, it } from 'vitest';
import { CLAIM_TTL_MS, claimDue, loadFired, markFired, selectAlarms, type DueReminder } from './reminderAlarmEngine';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    map,
  };
}

const due = (id: number, at: string): DueReminder => ({ id, title: `Task ${id}`, reminder_at: at, status: 'pending' });

describe('fired set', () => {
  it('remembers a firing per account and suppresses it afterwards', () => {
    const storage = fakeStorage();
    const item = due(7, '2026-12-26T07:00:00Z');
    markFired(storage, 'u1', item);
    expect(loadFired(storage, 'u1').has('7:2026-12-26T07:00:00Z')).toBe(true);
    expect(loadFired(storage, 'u2').size).toBe(0);
    expect(selectAlarms([item], loadFired(storage, 'u1'))).toEqual([]);
  });

  it('a snoozed reminder is a new firing (the timestamp changed)', () => {
    const storage = fakeStorage();
    markFired(storage, 'u1', due(7, '2026-12-26T07:00:00Z'));
    const snoozed = due(7, '2026-12-26T07:10:00Z');
    expect(selectAlarms([snoozed], loadFired(storage, 'u1'))).toEqual([snoozed]);
  });
});

describe('cross-tab claim', () => {
  it('the first tab claims; a second tab inside the window stays quiet', () => {
    const storage = fakeStorage();
    const item = due(3, '2026-12-26T07:00:00Z');
    const now = 1_000_000;
    expect(claimDue(storage, item, now)).toBe(true);
    expect(claimDue(storage, item, now + 1_000)).toBe(false);
    expect(claimDue(storage, item, now + CLAIM_TTL_MS + 1)).toBe(true);
  });

  it('a changed reminder time is a new firing and can be claimed at once', () => {
    const storage = fakeStorage();
    const now = 1_000_000;
    expect(claimDue(storage, due(3, '2026-12-26T07:00:00Z'), now)).toBe(true);
    expect(claimDue(storage, due(3, '2026-12-26T07:10:00Z'), now + 1_000)).toBe(true);
  });
});

describe('selectAlarms', () => {
  it('orders earliest first and drops rows without a reminder time', () => {
    const rows = [due(2, '2026-12-26T09:00:00Z'), due(1, '2026-12-26T07:00:00Z'), due(3, '')];
    expect(selectAlarms(rows, new Set()).map(r => r.id)).toEqual([1, 2]);
  });
});

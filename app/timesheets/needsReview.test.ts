import { describe, expect, it } from 'vitest';
import { buildReviewFindings, proposePattern, patternEntries } from './needsReview';
import type { TimesheetEntry } from './types';

// NEC period Mon 14 Dec – Fri 18 Dec 2026 plus the weekend before it.
const days = [11, 12, 13, 14, 15, 16, 17, 18, 19].map(d => new Date(2026, 11, d));
const TODAY = '2026-12-18';
const row = (p: Partial<TimesheetEntry>): TimesheetEntry => ({ employee_id: 7, date: '2026-12-14', status: 'work', regular_hours: 10, start_time: '07:00', end_time: '17:00', ...p });

describe('buildReviewFindings', () => {
  it('flags missing weekdays only — never weekends, holidays with derived rows, or future days', () => {
    const findings = buildReviewFindings({ employeeIds: ['7'], days, saved: [], effective: [], todayStr: TODAY });
    expect(findings.map(f => f.dateStr)).toEqual(['2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
    expect(findings.every(f => f.kind === 'missing')).toBe(true);
  });

  it('flags source-derived unsaved days with their source', () => {
    const findings = buildReviewFindings({
      employeeIds: ['7'], days, saved: [], todayStr: TODAY,
      effective: [row({ date: '2026-12-14', _auto: 'leave' }), row({ date: '2026-12-15', _auto: 'overtime' })],
    });
    const byDate = Object.fromEntries(findings.map(f => [f.dateStr, f]));
    expect(byDate['2026-12-14']).toMatchObject({ kind: 'derived' });
    expect(byDate['2026-12-14'].label).toContain('approved leave');
    expect(byDate['2026-12-15'].label).toContain('Overtime module');
  });

  it('flags pending source approval as provisional, even when saved', () => {
    const findings = buildReviewFindings({
      employeeIds: ['7'], days, todayStr: TODAY,
      saved: [row({ id: 1, date: '2026-12-14' })],
      effective: [row({ id: 1, date: '2026-12-14', _moduleApproval: { approved: 0, pending: 1 } })],
    });
    expect(findings.find(f => f.dateStr === '2026-12-14')).toMatchObject({ kind: 'pending' });
  });

  it('never flags a saved, settled day', () => {
    const saved = [row({ id: 1, date: '2026-12-14' })];
    const findings = buildReviewFindings({ employeeIds: ['7'], days, saved, effective: saved, todayStr: TODAY });
    expect(findings.some(f => f.dateStr === '2026-12-14')).toBe(false);
  });
});

describe('proposePattern', () => {
  const savedPattern = [14, 15, 16, 17].map(d => row({ id: d, date: `2026-12-${d}`, employee_id: 7 }));
  it('proposes the dominant saved shift for still-missing weekdays only', () => {
    const p = proposePattern({ employeeId: '7', days, saved: savedPattern, effective: savedPattern, todayStr: TODAY });
    expect(p).toMatchObject({ status: 'work', startTime: '07:00', endTime: '17:00', sampleCount: 4 });
    expect(p?.dates).toContain('2026-12-11');
    expect(p?.dates).not.toContain('2026-12-14');
    expect(p?.dates).not.toContain('2026-12-12');
  });

  it('refuses an ambiguous pattern', () => {
    const mixed = [...savedPattern.slice(0, 2), row({ id: 21, date: '2026-12-17', start_time: '19:00', end_time: '07:00' }), row({ id: 22, date: '2026-12-18', start_time: '04:00', end_time: '06:00' })];
    expect(proposePattern({ employeeId: '7', days, saved: mixed, effective: mixed, todayStr: TODAY })).toBeNull();
  });

  it('builds saving entries through the editor rules', () => {
    const p = proposePattern({ employeeId: '7', days, saved: savedPattern, effective: savedPattern, todayStr: TODAY })!;
    const entries = patternEntries(p, 7);
    expect(entries.length).toBe(p.dates.length);
    expect(entries[0]).toMatchObject({ employee_id: 7, status: 'work', start_time: '07:00', end_time: '17:00', regular_hours: 10 });
  });
});

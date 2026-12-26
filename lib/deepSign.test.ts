import { describe, expect, it } from 'vitest';
import { deepSignDecision } from './deepSign';

const pending = { status: 'pending' };

describe('deepSignDecision', () => {
  it('opens nothing without sign=approve', () => {
    expect(deepSignDecision('leave request', pending, null, true)).toEqual({ gate: false, notice: null });
    expect(deepSignDecision('leave request', pending, 'view', true)).toEqual({ gate: false, notice: null });
  });

  it('opens the gate for a pending record and a signed-in user', () => {
    expect(deepSignDecision('leave request', pending, 'approve', true)).toEqual({ gate: true, notice: null });
  });

  it('refuses a signed-out visitor with a notice', () => {
    expect(deepSignDecision('overtime request', pending, 'approve', false)).toEqual({
      gate: false, notice: 'You need to sign in to sign this overtime request.',
    });
  });

  it('refuses a signed-in account that cannot sign the next level', () => {
    expect(deepSignDecision('leave request', pending, 'approve', true, false, 'Foreman')).toEqual({
      gate: false, notice: 'Your designation cannot sign the Foreman signature on this leave request.',
    });
    expect(deepSignDecision('leave request', pending, 'approve', true, false)).toEqual({
      gate: false, notice: 'Your account cannot sign this leave request.',
    });
  });

  it('names who decided and when', () => {
    const approved = deepSignDecision('leave request', { status: 'approved', approved_by: 'Miriam', approved_at: '2026-10-19T08:00:00Z' }, 'approve', true);
    expect(approved.gate).toBe(false);
    expect(approved.notice).toContain('Already approved by Miriam on ');
    expect(approved.notice).toContain('2026');
    const rejected = deepSignDecision('leave request', { status: 'rejected', rejected_by: 'Miriam', rejected_at: '2026-10-19T08:00:00Z' }, 'approve', true);
    expect(rejected.notice).toContain('Already rejected by Miriam on ');
  });

  it('falls back cleanly without stamps, and for other statuses', () => {
    expect(deepSignDecision('leave request', { status: 'approved' }, 'approve', true).notice).toBe('Already approved.');
    expect(deepSignDecision('leave request', { status: 'rejected' }, 'approve', true).notice).toBe('Already rejected.');
    expect(deepSignDecision('overtime request', { status: 'cancelled' }, 'approve', true)).toEqual({
      gate: false, notice: 'This overtime request is no longer pending.',
    });
  });
});

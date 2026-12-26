// app/tasks-events/meta.test.ts — reminder conversions between the form's
// datetime-local value and the stored ISO timestamp, and the due/upcoming rule.
import { describe, expect, it } from 'vitest';
import { fromLocalInput, reminderState, toLocalInput } from './meta';
import type { TaskEvent } from './types';

const item = (over: Partial<TaskEvent>): TaskEvent => ({
  id: 1, title: 'Call stores', task_type: 'Task', status: 'pending', priority: 'Medium', ...over,
});

describe('toLocalInput / fromLocalInput', () => {
  it('round-trips an ISO timestamp through the local input value', () => {
    const iso = '2026-12-26T07:30:00.000Z';
    expect(new Date(fromLocalInput(toLocalInput(iso)) ?? '').getTime()).toBe(new Date(iso).getTime());
  });

  it('is empty for unset or invalid values, and null for an empty field', () => {
    expect(toLocalInput(null)).toBe('');
    expect(toLocalInput('not a date')).toBe('');
    expect(fromLocalInput('')).toBeNull();
  });
});

describe('reminderState', () => {
  const now = new Date('2026-12-26T08:00:00Z').getTime();

  it('classified due once the time arrives on a pending item', () => {
    expect(reminderState(item({ reminder_at: '2026-12-26T07:59:00Z' }), now)).toBe('due');
    expect(reminderState(item({ reminder_at: '2026-12-26T08:00:00Z' }), now)).toBe('due');
  });

  it('stays upcoming before the time and none once completed or unset', () => {
    expect(reminderState(item({ reminder_at: '2026-12-26T09:00:00Z' }), now)).toBe('upcoming');
    expect(reminderState(item({ reminder_at: '2026-12-26T07:00:00Z', status: 'completed' }), now)).toBe('none');
    expect(reminderState(item({ reminder_at: null }), now)).toBe('none');
  });
});

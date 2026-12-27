// app/tasks-events/meta.ts — tones for type and priority, and the overdue rule.
import type { Tone } from '@/components/ui-system';
import { daysUntil, toLocalISODate } from '@/lib/dates';
import type { TaskEvent, TaskEventFormData, TaskEventPayload } from './types';
import { priorityTone } from '@/lib/status';

export const TYPE_TONE: Record<string, Tone> = { Event: 'info', Task: 'brand', Meeting: 'neutral', Deadline: 'warning' };
export const PRIORITY_TONE: Record<string, Tone> = { Low: priorityTone('Low'), Medium: priorityTone('Medium'), High: priorityTone('High') };

/** Pending and past its due date (a due date of today is not overdue). */
export const isOverdue = (item: TaskEvent) => item.status === 'pending' && !!item.due_date && daysUntil(item.due_date) < 0;

/** An ISO timestamp as a `datetime-local` value in this browser's timezone ('' when unset/invalid). */
export const toLocalInput = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${toLocalISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** A `datetime-local` value as an ISO timestamp, or null when the field is empty. */
export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

/** The save payload for a form: every blank optional field becomes null
 * (an '' sent to a DATE column fails the whole save), dates stay YYYY-MM-DD,
 * the reminder becomes an ISO timestamp, and text fields are trimmed. */
export const buildTaskPayload = (form: TaskEventFormData): TaskEventPayload => ({
  title: form.title.trim(),
  description: form.description.trim() || null,
  task_type: form.task_type,
  event_date: form.event_date || null,
  due_date: form.due_date || null,
  reminder_at: fromLocalInput(form.reminder_at ?? ''),
  responsible_people: form.responsible_people,
  priority: form.priority,
});

/** 'none' | 'upcoming' | 'due' — due means the alarm time has arrived and the item is still open. */
export const reminderState = (item: TaskEvent, now: number = Date.now()): 'none' | 'upcoming' | 'due' => {
  if (!item.reminder_at || item.status !== 'pending') return 'none';
  const t = new Date(item.reminder_at).getTime();
  if (Number.isNaN(t)) return 'none';
  return t <= now ? 'due' : 'upcoming';
};

// app/tasks-events/types.ts — the Events & Tasks board's data model.

export interface TaskEvent {
  id: number;
  title: string;
  description?: string | null;
  task_type: string;
  event_date?: string | null;
  due_date?: string | null;
  /** When the alarm should sound (ISO timestamp); null means no reminder. */
  reminder_at?: string | null;
  responsible_people?: string[] | null;
  status: 'pending' | 'completed';
  priority: string;
  created_by?: string | null;
  completed_by?: string | null;
  completed_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface TaskEventFormData {
  title: string;
  description: string;
  task_type: string;
  event_date: string;
  due_date: string;
  /** A `datetime-local` value in the form; converted to an ISO timestamp on save. */
  reminder_at: string | null;
  responsible_people: string[];
  priority: string;
}

/** What save actually sends: blank optional fields are null, never ''. The
 * DATE/TIMESTAMPTZ columns reject '' (Postgres 22P02), which used to surface
 * as a generic "Creating item failed" 500. Built by buildTaskPayload (meta.ts). */
export interface TaskEventPayload {
  title: string;
  description: string | null;
  task_type: string;
  event_date: string | null;
  due_date: string | null;
  reminder_at: string | null;
  responsible_people: string[];
  priority: string;
}

export interface TaskComment {
  id: number;
  task_id: number;
  author?: string | null;
  text: string;
  created_at: string;
}

export const TASK_TYPES = ['Event', 'Task', 'Meeting', 'Deadline'] as const;
export const PRIORITIES = ['Low', 'Medium', 'High'] as const;

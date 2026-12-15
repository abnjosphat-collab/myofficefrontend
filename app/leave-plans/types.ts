// app/leave-plans/types.ts — forward leave plan shapes (Experimental B4).

export type PlanSource = 'plan' | 'roster' | 'approved';

export interface MonthEntry {
  id: number | null;
  source: PlanSource;
  leave_id: number | null;
  employee_id: string;
  employee_name: string;
  department: string | null;
  leave_type: string;
  date_from: string;
  date_to: string;
  relieving_officer: string | null;
  note: string | null;
}

export interface LeavePlan {
  id: number;
  employee_id: string;
  employee_name: string;
  department: string | null;
  date_from: string;
  date_to: string;
  leave_type: string;
  relieving_officer: string | null;
  note: string | null;
  source: string;
}

export interface MonthResponse {
  from: string;
  to: string;
  entries: MonthEntry[];
}

export interface EmployeeOption {
  employee_id: string;
  name: string;
  department: string | null;
}

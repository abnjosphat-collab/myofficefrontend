// lib/shiftTypes.ts — the shared shift-roster vocabulary: assignment/event shapes
// consumed by shifts, standby, artisan timesheets and NEC timesheets (F-3).
// Moved out of app/shifts/types.ts so cross-feature consumers import shared
// vocabulary from lib; the shifts module re-exports these types from here.

export type ShiftType = '10-4' | '5-2' | 'standby' | 'custom';
export type DayStatus = 'on' | 'off' | 'standby' | 'on+standby';

export interface ShiftTimingPeriod { from: string; to: string; label: string; start_time: string; end_time: string; }

export type EventType = 'annual_leave' | 'sick_leave' | 'special_leave' | 'public_holiday' | 'work_off_day' | 'defer_off' | 'overtime' | 'training' | 'timing' | 'custom';
export interface ScheduleEvent { id: string; from: string; to: string; type: EventType; status?: DayStatus; label?: string; start_time?: string; end_time?: string; note?: string; }
export type DayOverride = ScheduleEvent;

export interface ShiftAssignment {
  id: number; employee_id: string; employee_name: string;
  designation?: string; department?: string; section?: string; phone?: string;
  shift_type: ShiftType; on_days: number; off_days: number; cycle_start_date: string;
  notes?: string; is_active: boolean; standby_periods?: { from: string; to: string }[];
  shift_label?: string; shift_hours?: string; shift_timing_periods?: ShiftTimingPeriod[];
  day_overrides?: DayOverride[]; created_at?: string;
}

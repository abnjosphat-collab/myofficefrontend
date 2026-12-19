// app/leave-plans/useLeavePlansData.ts — one bounded month load per view, plus
// plan CRUD. The month endpoint unions plans with approved Leaves server-side.
'use client';

import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import type { EmployeeOption, LeavePlan, MonthEntry, MonthResponse } from './types';

export function monthPath(from: string, to: string): string {
  return `/api/leave-plans/month?from=${from}&to=${to}`;
}

export async function createPlan(payload: object): Promise<LeavePlan> {
  return api.post<LeavePlan>('/api/leave-plans', payload);
}
export async function updatePlan(id: number, payload: object): Promise<LeavePlan> {
  return api.patch<LeavePlan>(`/api/leave-plans/${id}`, payload);
}
export async function deletePlan(id: number): Promise<void> {
  await api.delete(`/api/leave-plans/${id}`);
}

interface EmployeeRow {
  employee_id: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  department?: string | null;
}

export async function getEmployeeOptions(): Promise<EmployeeOption[]> {
  // The lookup view returns only picker fields (the endpoint returns every
  // employee regardless; limit= was a no-op slug that only looked bounded).
  const rows = await api.get<EmployeeRow[]>('/api/employees?view=lookup');
  return rows
    .filter(r => r.employee_id)
    .map(r => ({
      employee_id: r.employee_id,
      name: (r.full_name || `${r.first_name || ''} ${r.last_name || ''}`.trim()),
      department: r.department ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function fetchMonthEntries(path: string): Promise<MonthEntry[]> {
  return (await api.get<MonthResponse>(path)).entries;
}

export function useMonthEntries(from: string, to: string) {
  const list = useApiList<MonthEntry>(monthPath(from, to), undefined, { fetcher: fetchMonthEntries });
  return {
    entries: list.items,
    loading: list.loading,
    loaded: list.loaded,
    error: list.error,
    errorStatus: list.errorStatus,
    updatedAt: list.updatedAt,
    refetch: list.refetch,
  };
}

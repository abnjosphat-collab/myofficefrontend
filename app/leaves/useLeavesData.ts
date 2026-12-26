// app/leaves/useLeavesData.ts — the leave register's data layer. The list is loaded honestly (a failed load is an error,
// not an empty register; rows already loaded stay through a failed refresh) and stays put while it is read: there is no
// background polling and no refetch on tab switches — the register refreshes on demand and after every write. Writes throw
// so the dialog can show the reason and keep what was typed. The server returns every page.
'use client';

import { api, ApiError } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import { calcLeaveDays } from '@/lib/calcLeaveDays';
import type { Leave } from './types';

// The API returns a numeric id; the page keys, selects and merges by string.
const normalise = (l: Leave): Leave => ({ ...l, id: String(l.id) });

export function useLeaves() {
  return useApiList<Leave>('/api/leaves', normalise);
}

const days = (d: Partial<Leave>) => {
  const exclude = d.exclude_weekends_holidays ?? false;
  return { exclude_weekends_holidays: exclude, total_days: calcLeaveDays(d.start_date, d.end_date, { excludeWeekendsAndHolidays: exclude }) };
};

export const createLeave = (data: Partial<Leave>) => api.post<Leave>('/api/leaves', { ...data, applied_date: new Date().toISOString(), status: 'pending', ...days(data) });
export const updateLeave = (id: string, data: Partial<Leave>) => api.patch<Leave>(`/api/leaves/${id}`, { ...data, ...days(data) });
export const setLeaveStatus = (id: string, status: Leave['status'], approvalSignature?: string) =>
  api.patch<Leave>(`/api/leaves/${id}`, { status, ...(approvalSignature ? { approval_signature: approvalSignature } : {}) });
export const deleteLeave = async (id: string) => { await api.delete(`/api/leaves/${id}`); };

/** One request for a `?open=` deep link; null when the server has no such record. */
export async function fetchLeaveById(id: string): Promise<Leave | null> {
  try {
    return normalise(await api.get<Leave>(`/api/leaves/${id}`));
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export interface BulkResult { succeeded: number; failed: number; updated: Array<Record<string, unknown>> }
/** Sign or reject many requests in one call. Approving signs each request's
 *  next signature level (the server enforces designation eligibility per row);
 *  rejecting stays manager-only server-side. */
export const bulkSetLeaveStatus = (ids: string[], status: 'approved' | 'rejected', approvalSignature?: string) =>
  api.post<BulkResult>('/api/leaves/bulk-status', { status, ...(approvalSignature ? { approval_signature: approvalSignature } : {}), ids: ids.map(i => parseInt(i, 10)).filter(n => !Number.isNaN(n)) });

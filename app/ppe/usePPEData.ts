// app/ppe/usePPEData.ts — the PPE register's reads (honest load state: a failed load is an error with the rows already shown kept, never
// an empty register) and writes (they throw, so a dialog can show why). The replacement matrix has its own load state because it is
// only ever needed by the issue form and the matrix dialog.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/apiClient';
import { retryTransient } from '@/lib/transientRetry';
import { useApiList } from '@/lib/useApiList';
import { withDepartment } from '@/lib/api';
import { normalizeDesignation } from '@/lib/employeeCatalog';
import { sanitizeDisplayName } from './calcPPE';
import { PPE_MATRIX_DEFAULTS } from './ppeMeta';
import type { EmployeeRow, FormState, PPEEvent, PPERecord, PPERequirement } from './types';

export { PPE_MATRIX_DEFAULTS };

const readPPERecords = async (path: string) => {
  const data = await api.get<unknown>(path);
  if (!Array.isArray(data)) throw new Error('PPE records returned an invalid response.');
  return (data as PPERecord[]).map(r => ({ ...r, employee_id: r.employee_id ?? '' }));
};
export const fetchPPERecords = (department?: string | null) => readPPERecords(withDepartment('/api/ppe', department));
const readPPERequirements = async (path: string) => {
  const data = await api.get<unknown>(path);
  if (!Array.isArray(data)) throw new Error('PPE requirements returned an invalid response.');
  return data as PPERequirement[];
};
export const fetchPPERequirements = (department?: string | null) => readPPERequirements(withDepartment('/api/ppe/requirements', department));

/** Size requirements with derived fulfilment. Only requested where shown, so Engineering makes no new request on the Mining register. */
export function usePPERequirements(department?: string | null, enabled = true) {
  return useApiList<PPERequirement>(withDepartment('/api/ppe/requirements', department), undefined, { fetcher: readPPERequirements, enabled });
}

const readPPEEvents = async (path: string) => {
  const data = await api.get<unknown>(path);
  if (!Array.isArray(data)) throw new Error('PPE events returned an invalid response.');
  return (data as PPEEvent[]).map(r => ({ ...r, employee_id: r.employee_id ?? '' }));
};
export const fetchPPEEvents = (department?: string | null) => readPPEEvents(withDepartment('/api/ppe/events', department));
/** One Mining issue as the single atomic server write: the event projects the register row, so cards, the log and
 * summaries all update from the same write and a retried tap returns the stored result instead of a second row. */
export const toEventBody = (form: Pick<FormState, 'employee_id' | 'employee_db_id' | 'ppe_type' | 'issue_date'> & { quantity?: number; size?: string }) => ({
  kind: 'issue' as const,
  employee_id: form.employee_id.trim(),
  ...(form.employee_db_id ? { employee_db_id: form.employee_db_id } : {}),
  ...(form.size ? { size: form.size } : {}),
  ppe_type: form.ppe_type,
  quantity: form.quantity ?? 1,
  issue_date: form.issue_date,
  idempotency_key: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
});
export const postPPEEvent = async (body: ReturnType<typeof toEventBody>, department?: string | null) =>
  api.post(withDepartment('/api/ppe/events', department), body);

/** A mistaken issue date is fixed by a correction event, never by editing history in place: the server keeps the
 * before/after values in the event evidence, with the supervisor and reason the correction was made under. The
 * target is the current holding or one earlier issue in the record's history (by stored index, oldest first);
 * removing applies to a history entry only. Manager or above on the server. */
export interface PPECorrectionRequest {
  record: PPERecord;
  target: 'current' | 'history';
  historyIndex?: number;
  action?: 'correct' | 'remove';
  issueDate?: string;
  expiryDate?: string;
  supervisor: string;
  note: string;
}
export const correctPPEIssue = async (req: PPECorrectionRequest, department?: string | null) => api.post(withDepartment('/api/ppe/events', department), {
  kind: 'correction' as const,
  employee_id: req.record.employee_id ?? '',
  ...(req.record.employee_db_id ? { employee_db_id: req.record.employee_db_id } : {}),
  ppe_type: req.record.ppe_type,
  record_id: Number(req.record.id),
  ...(req.action !== 'remove' && req.issueDate ? { issue_date: req.issueDate } : {}),
  ...(req.action !== 'remove' && req.expiryDate ? { expiry_date: req.expiryDate } : {}),
  evidence: {
    supervisor: req.supervisor.trim(),
    note: req.note.trim(),
    target: req.target,
    ...(req.target === 'history' ? { history_index: req.historyIndex } : {}),
    ...(req.action === 'remove' ? { action: 'remove' as const } : {}),
  },
  idempotency_key: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
});

export function usePPEEvents(department?: string | null, enabled = true) {
  return useApiList<PPEEvent>(withDepartment('/api/ppe/events', department), undefined, { fetcher: readPPEEvents, enabled });
}

const readPPEEmployees = async (path: string): Promise<EmployeeRow[]> => {
  const data = await api.get<unknown>(path);
  if (!Array.isArray(data)) throw new Error('Personnel returned an invalid response.');
  return data.map((value: unknown) => {
    const e = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const designation = typeof e.designation === 'string' ? e.designation : '';
    return {
      ...(Number(e.id) > 0 ? { employee_db_id: Number(e.id) } : {}),
      employee_id: typeof e.employee_id === 'string' ? e.employee_id : '',
      employee_name: sanitizeDisplayName(`${e.first_name || ''} ${e.last_name || ''}`.trim()),
      position: normalizeDesignation(designation) || designation,
      department: typeof e.department === 'string' ? e.department : '',
      section: typeof e.section === 'string' ? e.section : '',
      archived: e.archived === true,
    };
  });
};
export const fetchAllEmployees = (department?: string | null) => readPPEEmployees(withDepartment('/api/employees/', department));

export function usePPERecords(department?: string | null) {
  return useApiList<PPERecord>(withDepartment('/api/ppe', department), undefined, { fetcher: readPPERecords });
}
export function useRosterRows(department?: string | null) {
  return useApiList<EmployeeRow>(withDepartment('/api/employees/', department), undefined, { fetcher: readPPEEmployees });
}

export const createPPERecord = async (data: Partial<FormState>) => {
  if (!data.employee_db_id && !data.employee_id?.trim()) throw new Error('Pick the person from the register.');
  if (!data.employee_name?.trim()) throw new Error('Employee name is required');
  return api.post('/api/ppe', { ...data, expiry_date: data.expiry_date || null });
};
/** The server stamps the person's details from the register on create and on a move; the client sends no department. */
export const updatePPERecord = async (id: string, data: Partial<FormState>) => api.patch(`/api/ppe/${id}`, { ...data, expiry_date: data.expiry_date || null });
export const deletePPERecord = async (id: string) => api.delete(`/api/ppe/${id}`);
/** Status only: the server changes just what it is sent, so nothing else on the record is touched. */
export const setPPEStatus = async (id: string, status: string) => api.patch(`/api/ppe/${id}`, { status });

export async function setMatrixInterval(ppeType: string, months: number, department?: string) { return api.put<{ updated: number }>('/api/ppe/matrix', { ppe_type: ppeType, interval_months: months, department: department ?? null }); }
export async function applyMatrixType(ppeType: string, department?: string) { return api.post<{ updated: number }>(withDepartment(`/api/ppe/matrix/${ppeType}/apply`, department), {}); }
export async function applyMatrixAll(department?: string) { return api.post<{ total_updated: number; failed?: string[] }>(withDepartment('/api/ppe/matrix/apply-all', department), {}); }

/** The saved replacement matrix over the company defaults, with its own load and error state. Contract (D8): the merge
 * is key-exact (server vocabulary wins); anything counted against these keys stays exact, loose matching is browsing-only. */
export function usePPEMatrix(department?: string) {
  const [matrix, setMatrix] = useState<Record<string, number>>(PPE_MATRIX_DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const refetch = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true); setError(null);
    try {
      const data = await retryTransient(() => api.get<unknown>(withDepartment('/api/ppe/matrix', department)));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('PPE replacement matrix returned an invalid response.');
      if (id === latest.current) setMatrix({ ...PPE_MATRIX_DEFAULTS, ...(data as Record<string, number>) });
    } catch (e) { if (id === latest.current) setError(e instanceof Error ? e.message : 'The saved replacement matrix could not be loaded.'); }
    finally { if (id === latest.current) setLoading(false); }
  }, [department]);
  useEffect(() => { void refetch(); }, [refetch]);
  return { matrix, setMatrix, loading, error, refetch };
}

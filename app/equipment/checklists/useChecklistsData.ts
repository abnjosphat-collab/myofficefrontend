// app/equipment/checklists/useChecklistsData.ts — checklist API calls. Every list
// is server-filtered and bounded; the fill form loads exactly one template.
'use client';

import { api } from '@/lib/apiClient';
import type { ChecklistFull, ChecklistRecord, ChecklistTemplate, DefectRow, MachineType } from './types';

export async function getMachines(): Promise<MachineType[]> {
  return api.get<MachineType[]>('/api/checklists/machines');
}

export async function getTemplates(machineType: string): Promise<ChecklistTemplate[]> {
  return api.get<ChecklistTemplate[]>(`/api/checklists/templates?machine_type=${encodeURIComponent(machineType)}`);
}

export async function getTemplate(id: number): Promise<ChecklistFull> {
  return api.get<ChecklistFull>(`/api/checklists/templates/${id}`);
}

export interface RecordQuery {
  template_id?: number;
  vehicle_id?: number;
  machine_type?: string;
  status?: string;
  date_from?: string;
  date_to?: string;
  limit?: number;
}

export async function getRecords(q: RecordQuery): Promise<ChecklistRecord[]> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined) params.set(k, String(v));
  return api.get<ChecklistRecord[]>(`/api/checklists/records?${params}`);
}

export async function getRecord(id: number): Promise<ChecklistRecord> {
  return api.get<ChecklistRecord>(`/api/checklists/records/${id}`);
}

export interface RecordPayload {
  template_id: number;
  vehicle_id?: number | null;
  checklist_date: string;
  performed_by?: string | null;
  job_card_ref?: string | null;
  time_from?: string | null;
  time_to?: string | null;
  status: 'draft' | 'submitted';
  results: Array<{ item_id: number; outcome: string; note: string | null }>;
}

export async function createRecord(payload: RecordPayload): Promise<ChecklistRecord> {
  return api.post<ChecklistRecord>('/api/checklists/records', payload);
}

export async function updateRecord(id: number, payload: Partial<RecordPayload>): Promise<ChecklistRecord> {
  return api.patch<ChecklistRecord>(`/api/checklists/records/${id}`, payload);
}

export async function getDefects(q: { machine_type?: string; limit?: number }): Promise<DefectRow[]> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined) params.set(k, String(v));
  return api.get<DefectRow[]>(`/api/checklists/defects?${params}`);
}

// lib/cmms.ts -- the CMMS registers' types and API calls. Lists are server-side
// paged (the parts catalogue alone is 12k rows), so every list call returns the
// {items,total,page,page_size} envelope and takes its filters as parameters.
import { api } from '@/lib/apiClient';

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface CmmsAsset {
  id: number;
  emaint_number: number | null;
  asset_code: string;
  description: string;
  asset_type: string | null;
  model_number: string | null;
  manufacturer: string | null;
  criticality: string | null;
  department: string | null;
  parent_asset_text: string | null;
  parent_asset_id: number | null;
  process_area: string | null;
  available_status: string | null;
  available_for_service: boolean | null;
  planned_production_time: string | null;
  drive_size: string | null;
  equipment_id: string | null;
  section: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CmmsPart {
  id: number;
  emaint_number: number | null;
  part_number: string;
  description: string;
  unit_of_measure: string | null;
  stock_item: boolean | null;
  critical: boolean;
  include_in_reorder: boolean;
  disable_part_adjustments: boolean;
  stocksite: string | null;
  stock_code: string | null;
  section?: string;
}

export interface CmmsEmployee {
  id: number;
  employee_id: string | null;
  employee_id_string?: string | null;
  first_name: string | null;
  last_name: string | null;
  designation: string | null;
  department: string | null;
  section: string | null;
  phone: string | null;
  email: string | null;
  archived?: boolean;
}

export interface CmmsContact {
  id: number;
  employee_db_id: number;
  employee_id: string;
  contact_code: string | null;
  emaint_number: number | null;
  calendar: string | null;
  category: string | null;
  company: string | null;
  employee?: CmmsEmployee | null;
}

export interface CmmsAssignment {
  id: number;
  assignment_number: number;
  contact_id: number | null;
  employee_db_id: number | null;
  employee_id: string | null;
  asset_id: number | null;
  asset_text: string | null;
  work_order_text: string | null;
  starts_at: string | null;
  ends_at: string | null;
  assignment_status: string | null;
  status_code: string | null;
  created_by_text?: string | null;
  updated_by_text?: string | null;
  source_created_at?: string | null;
  source_updated_at?: string | null;
}

export interface CmmsScheduledWo {
  id: number;
  emaint_number: number;
  description: string;
  task_text: string | null;
  type_code: string | null;
  enabled: boolean;
  has_projections: boolean | null;
  projection_length: string | null;
  projection_interval: string | null;
  suppression_days: string | null;
  populate_children_assets: boolean | null;
  copy_custom_fields: boolean | null;
  schedule_interval: string | null;
  schedule_interval_amount: string | null;
  is_shadow: boolean | null;
  lead_time: string | null;
  align_based_on: string | null;
  start_time: string | null;
  asset_id: number | null;
  asset_text: string | null;
  created_by_text?: string | null;
  updated_by_text?: string | null;
  source_created_at?: string | null;
  source_updated_at?: string | null;
}

export interface CmmsAssetDetail {
  asset: CmmsAsset;
  children: Pick<CmmsAsset, 'id' | 'asset_code' | 'description' | 'asset_type' | 'available_status'>[];
  parts: { link_id: number; quantity: number | null; note: string | null; part: CmmsPart | null }[];
  assignments: CmmsAssignment[];
  equipment: { id: number; equipment_id: string; name: string; status: string | null; location: string | null } | null;
  scheduled_work_orders: CmmsScheduledWo[];
}

export interface CmmsPartDetail {
  part: CmmsPart;
  assets: { link_id: number; quantity: number | null; note: string | null; asset: CmmsAsset | null }[];
  spare: { id: number; stock_code: string; description: string; current_quantity: number | null; unit_of_measure: string | null; storage_location: string | null } | null;
}

export interface CmmsContactDetail {
  contact: CmmsContact;
  employee: CmmsEmployee | null;
  assignments: CmmsAssignment[];
}

export interface CmmsAssignmentDetail {
  assignment: CmmsAssignment;
  contact: CmmsContact | null;
  asset: CmmsAsset | null;
  employee: CmmsEmployee | null;
  scheduled_work_orders: CmmsScheduledWo[];
}

export interface CmmsScheduledDetail {
  scheduled_work_order: CmmsScheduledWo;
  asset: CmmsAsset | null;
  assignments: CmmsAssignment[];
}

export interface CmmsFilters {
  asset_types: string[];
  available_statuses: string[];
  departments: string[];
  manufacturers: string[];
  criticalities: string[];
  assignment_statuses: string[];
}

export interface CmmsSummary {
  assets: number;
  parts: number;
  contacts: number;
  assignments: number;
  scheduled_work_orders: number;
  assignments_without_asset: number;
}

type Params = Record<string, string | number | boolean | null | undefined>;

function query(params: Params): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

const list = <T>(path: string, params: Params, signal?: AbortSignal) =>
  api.get<Paged<T>>(`${path}${query(params)}`, { signal });

// Assets
export const listAssets = (params: Params, signal?: AbortSignal) => list<CmmsAsset>('/api/cmms/assets', params, signal);
export const getAsset = (id: number) => api.get<CmmsAssetDetail>(`/api/cmms/assets/${id}`);
export const createAsset = (body: Record<string, unknown>) => api.post<CmmsAsset>('/api/cmms/assets', body);
export const updateAsset = (id: number, body: Record<string, unknown>) => api.put<CmmsAsset>(`/api/cmms/assets/${id}`, body);
export const deleteAsset = (id: number) => api.delete(`/api/cmms/assets/${id}`);
export const fitPart = (assetId: number, body: Record<string, unknown>) => api.post(`/api/cmms/assets/${assetId}/parts`, body);
export const updateAssetPart = (assetId: number, linkId: number, body: Record<string, unknown>) =>
  api.put(`/api/cmms/assets/${assetId}/parts/${linkId}`, body);
export const removeAssetPart = (assetId: number, linkId: number) => api.delete(`/api/cmms/assets/${assetId}/parts/${linkId}`);

// Parts
export const listParts = (params: Params, signal?: AbortSignal) => list<CmmsPart>('/api/cmms/parts', params, signal);
export const getPart = (id: number) => api.get<CmmsPartDetail>(`/api/cmms/parts/${id}`);
export const createPart = (body: Record<string, unknown>) => api.post<CmmsPart>('/api/cmms/parts', body);
export const updatePart = (id: number, body: Record<string, unknown>) => api.put<CmmsPart>(`/api/cmms/parts/${id}`, body);
export const deletePart = (id: number) => api.delete(`/api/cmms/parts/${id}`);

// Contacts (personnel only)
export const listContacts = (params: Params, signal?: AbortSignal) => list<CmmsContact>('/api/cmms/contacts', params, signal);
export const getContact = (id: number) => api.get<CmmsContactDetail>(`/api/cmms/contacts/${id}`);
export const createContact = (body: Record<string, unknown>) => api.post<CmmsContact>('/api/cmms/contacts', body);
export const updateContact = (id: number, body: Record<string, unknown>) => api.put<CmmsContact>(`/api/cmms/contacts/${id}`, body);
export const deleteContact = (id: number) => api.delete(`/api/cmms/contacts/${id}`);

// Assignments
export const listAssignments = (params: Params, signal?: AbortSignal) => list<CmmsAssignment>('/api/cmms/assignments', params, signal);
export const getAssignment = (id: number) => api.get<CmmsAssignmentDetail>(`/api/cmms/assignments/${id}`);
export const createAssignment = (body: Record<string, unknown>) => api.post<CmmsAssignment>('/api/cmms/assignments', body);
export const updateAssignment = (id: number, body: Record<string, unknown>) => api.put<CmmsAssignment>(`/api/cmms/assignments/${id}`, body);
export const deleteAssignment = (id: number) => api.delete(`/api/cmms/assignments/${id}`);

// Scheduled work orders
export const listScheduledWorkOrders = (params: Params, signal?: AbortSignal) =>
  list<CmmsScheduledWo>('/api/cmms/scheduled-work-orders', params, signal);
export const getScheduledWorkOrder = (id: number) => api.get<CmmsScheduledDetail>(`/api/cmms/scheduled-work-orders/${id}`);
export const createScheduledWorkOrder = (body: Record<string, unknown>) => api.post<CmmsScheduledWo>('/api/cmms/scheduled-work-orders', body);
export const updateScheduledWorkOrder = (id: number, body: Record<string, unknown>) => api.put<CmmsScheduledWo>(`/api/cmms/scheduled-work-orders/${id}`, body);
export const deleteScheduledWorkOrder = (id: number) => api.delete(`/api/cmms/scheduled-work-orders/${id}`);

// XLSX exports (server-side generation; the current list filters ride along)
export const exportAssetsXlsx = (params: Params) => api.blob(`/api/cmms/export/assets.xlsx${query(params)}`);
export const exportPartsXlsx = (params: Params) => api.blob(`/api/cmms/export/parts.xlsx${query(params)}`);
export const exportContactsXlsx = (params: Params) => api.blob(`/api/cmms/export/contacts.xlsx${query(params)}`);
export const exportAssignmentsXlsx = (params: Params) => api.blob(`/api/cmms/export/assignments.xlsx${query(params)}`);
export const exportScheduledWorkOrdersXlsx = (params: Params) => api.blob(`/api/cmms/export/scheduled-work-orders.xlsx${query(params)}`);

// Shared
export const cmmsSummary = () => api.get<CmmsSummary>('/api/cmms/summary');
export const cmmsFilters = () => api.get<CmmsFilters>('/api/cmms/filters');

/** Display name for a contact's person (register facts, never copied CMMS data). */
export function personName(employee: CmmsEmployee | null | undefined): string {
  if (!employee) return 'Unknown person';
  return [employee.first_name, employee.last_name].filter(Boolean).join(' ') || 'Unknown person';
}

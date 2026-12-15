// app/equipment/checklists/types.ts — machine checklist shapes (Experimental B2).

export interface MachineType {
  machine_type: string;
  checklists: number;
}

export interface ChecklistTemplate {
  id: number;
  machine_type: string;
  title: string;
  trade: string;
  frequency: string;
  document_no: string;
}

export interface ChecklistItem {
  id: number;
  section_id: number;
  component: string;
  task: string;
  method: string;
  standard: string;
}

export interface ChecklistSection {
  id: number;
  title: string;
  items: ChecklistItem[];
}

export interface ChecklistFull extends ChecklistTemplate {
  sections: ChecklistSection[];
}

export type Outcome = 'ok' | 'defect' | 'na';

export interface ChecklistResult {
  id?: number;
  record_id?: number;
  item_id: number;
  outcome: Outcome;
  note: string | null;
}

export interface ChecklistRecord {
  id: number;
  template_id: number;
  equipment_id: number | null;
  vehicle_id: number | null;
  checklist_date: string;
  performed_by: string | null;
  job_card_ref: string | null;
  time_from: string | null;
  time_to: string | null;
  status: 'draft' | 'submitted';
  defect_count?: number;
  answered_count?: number;
  machine_type?: string | null;
  template_title?: string | null;
  results?: ChecklistResult[];
}

export interface DefectRow {
  id: number;
  record_id: number;
  item_id: number;
  outcome: string;
  note: string | null;
  machine_type?: string | null;
  template_title?: string | null;
  checklist_records: {
    checklist_date: string;
    performed_by: string | null;
    status: string;
    template_id: number;
  };
  checklist_items: { component: string; task: string };
}

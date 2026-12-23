// app/ppe/types.ts — PPE page's data model: record/employee/stats shapes and the
// PPE-type/replacement-interval reference data they're built from. Split out of
// page.tsx (was 1,545 lines mixing types, data-fetching, and UI in one file) as the
// first step of the standing "decompose on touch" convention — see the roadmap's
// Phase 7. Component *prop* interfaces (EmployeeAutocompleteProps, IssueFormProps,
// etc.) stay in page.tsx; they're tightly coupled to their one component, not the
// page's actual data contract.
export interface PPERecord {
  employee_db_id?: number | null;
  id: string; employee_id: string; employee_name: string;
  position: string; department: string;
  ppe_type: string; item_name: string; size: string;
  issue_date: string; expiry_date: string | null;
  condition: 'excellent' | 'good' | 'fair' | 'poor' | 'damaged';
  status: 'active' | 'expired' | 'returned' | 'lost' | 'damaged' | 'not_required' | 'archived';
  notes: string; issued_by: string; location: string; mine_section: string;
  /** This issue replaced an item that failed before its expiry (marked when issuing); failure_reason says what failed. */
  premature_failure?: boolean; failure_reason?: string | null;
  /** Moves on every save; sent back as `expected_updated_at` when editing so a save from a stale copy is refused. */
  updated_at?: string;
  /** Past issues of this one continuing record, oldest first. A re-issue folds into the record and the issue it
   *  replaced lands here; the record itself always shows the current issue. */
  issue_history?: PPEIssueHistoryEntry[];
}

/** One past issue inside a continuing record's history (dates/details as they were when that issue was current). */
export interface PPEIssueHistoryEntry {
  issue_date: string | null; expiry_date: string | null;
  item_name: string | null; size: string | null;
  issued_by: string | null; condition: string | null;
  notes: string | null; status: string | null;
  premature_failure?: boolean; failure_reason?: string | null;
  /** An extra (bonus) issue recorded over this record: it never moved the anchor issue or its expiry. */
  bonus_issue?: boolean;
}

export interface EmployeeRow {
  employee_db_id?: number | null;
  employee_id: string; employee_name: string;
  position: string; department: string; section: string;
  /** Left the company: hidden from live views, still on the register. */
  archived?: boolean;
}

export interface EmployeeWithPPE {
  employee_db_id?: number | null;
  employee_id: string; employee_name: string;
  position: string; records: PPERecord[];
  /** From the roster match; holders off the roster are never archived. */
  archived?: boolean;
  /** Set on pseudo-holders whose record id matches nobody on the register (excluded from the People count). */
  unmatched?: boolean;
  // Employee's Mechanical/Electrical/Civil/Instrumentation section — see lib/sections.ts.
  // Not yet normalized here; normalize at the point of display/filter (matches how the
  // rest of this file leaves raw strings as-is and lets calcPPE.ts do the shaping).
  section: string;
}

/** One row of the PPE size requirements register (GET /api/ppe/requirements): a planned allocation, never an
 * issue. fulfilment is derived from active issue records; rows with no mine number stay visible as unmatched. */
export interface PPERequirement {
  id: string; employee_id: string | null; source_name: string; employee_name: string;
  department: string; mine_section: string; ppe_type: string;
  size_source: string; size_canonical: string | null; quantity: number;
  status: 'required'; source_ref: string; notes: string; fulfilled: boolean;
}

/** One row of the durable PPE event log (GET /api/ppe/events): the atomic issue/return/correction the register
 * projection is derived from. Imported opening observations carry kind 'issue' with an unknown (null) quantity and a
 * source badge in evidence; actual issues always carry a positive quantity. */
export interface PPEEvent {
  employee_db_id?: number | null;
  id: string; kind: 'issue' | 'return' | 'correction';
  employee_id: string; ppe_type: string; quantity: number | null;
  department: string; record_id: number | null;
  /** Business date of the movement (the issue date for issues, the day of return/correction otherwise). */
  effective_date: string;
  /** Cost centre the person belonged to when the movement was recorded — history, not the live register value. */
  section: string;
  predecessor_event_id: string | null; reversed_event_id: string | null;
  idempotency_key: string; evidence: Record<string, unknown>;
  result: Record<string, unknown>; actor: string;
}

export interface FormState {
  employee_db_id?: number | null;
  employee_name: string; employee_id: string; position: string;
  ppe_type: string; item_name: string; size: string;
  issue_date: string; expiry_date: string;
  /** Mining issues record how many items changed hands (the atomic event path); the Engineering record path ignores it. */
  quantity?: number;
  condition: string; status: string; notes: string;
  issued_by: string; location: string; mine_section: string;
  premature_failure?: boolean; failure_reason?: string;
  /** Marks this save as an extra (bonus) issue: history only, the next due date stays put. */
  bonus_issue?: boolean;
  expected_updated_at?: string;
}

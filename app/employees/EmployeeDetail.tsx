// app/employees/EmployeeDetail.tsx — one person in full: every field the register holds (an empty one reads "Not recorded",
// never hidden). Records elsewhere in MyOffice live on the Employee dashboard, linked from the footer.
'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button, Dialog, StatusBadge, Fact, FactList, FactSection, DetailActions, EmailLink, PersonAvatar, PhoneLinks } from '@/components/ui-system';
import { fmtDate, fmtDateTime } from '@/components/shared/utils';
import { normalizeDesignation, resolveDriverLicense } from '@/lib/employeeCatalog';
import { formatMineNumber } from '@/lib/registerMatch';
import { normalizeSection } from '@/lib/sections';
import { CLASS_TONE, ETYPE_LABEL, ETYPE_TONE, fullName, tenure } from './roster';
import type { Employee } from './types';

/** Register placeholders that mean "none" ("Nil", "Non", "None", "N/A"), so they never read as a real entry. */
const NONE_WORDS = new Set(['nil', 'non', 'none', 'n/a', 'na', '-']);
export const realEntries = (items?: string[]): string[] => (items ?? []).map(s => s.trim()).filter(s => s !== '' && !NONE_WORDS.has(s.toLowerCase()));

function Chips({ title, items, none }: { title: string; items?: string[]; none: string }) {
  const real = realEntries(items);
  return (
    <FactSection title={title}>
      {real.length > 0
        ? <ul className="flex flex-wrap gap-1.5">{real.map((q, i) => <li key={`${q}-${i}`}><StatusBadge tone="neutral">{q}</StatusBadge></li>)}</ul>
        : <p className="font-sans text-body italic text-ink-muted">{none}</p>}
    </FactSection>
  );
}

export function EmployeeDetail({ employee: e, onClose, onEdit, onDelete, statusSection, readOnly = false }: {
  employee: Employee | null;
  onClose: () => void;
  onEdit: (e: Employee) => void;
  onDelete: (e: Employee) => void;
  /** Optional cross-module status block shown under the avatar (the experimental fold-in preview). */
  statusSection?: ReactNode;
  /** Read-only preview mode: footer is Close only, no edit/delete actions. */
  readOnly?: boolean;
}) {
  const designation = e ? normalizeDesignation(e.designation) : '';
  const section = e?.section ? normalizeSection(e.section) : '';
  const licence = e ? resolveDriverLicense(e.drivers_license_class) : '';
  return (
    <Dialog
      placement="right"
      open={!!e} onOpenChange={o => { if (!o) onClose(); }} size="lg" title={e ? fullName(e) : 'Employee'} description={designation || undefined}
      footer={e && (readOnly
        ? <div className="flex justify-end"><Button onClick={onClose}>Close</Button></div>
        : (<DetailActions onDelete={() => onDelete(e)} onClose={onClose} onEdit={() => onEdit(e)} primary="edit"><Button asChild variant="ghost" icon="gauge"><Link href={`/employee-dashboard?person=${encodeURIComponent(e.employee_id)}`}>Dashboard</Link></Button><Button asChild variant="ghost" icon="ppe"><Link href={`/ppe?person=${encodeURIComponent(e.employee_id)}`}>PPE</Link></Button></DetailActions>))} zoomId={e ? `employees:rec:${e.id}` : undefined}
    >
      {e && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {e.archived && <StatusBadge tone="neutral">Archived</StatusBadge>}
            {section && <StatusBadge tone="info">{section}</StatusBadge>}
            {e.employment_type && <StatusBadge tone={ETYPE_TONE[e.employment_type] ?? 'neutral'}>{ETYPE_LABEL[e.employment_type] ?? e.employment_type}</StatusBadge>}
            {e.employee_class && <StatusBadge tone={CLASS_TONE[e.employee_class] ?? 'neutral'}>{e.employee_class}</StatusBadge>}
          </div>
          {e.employee_id && (
            <div className="flex items-center gap-3">
              <PersonAvatar className="size-16" iconSize="xl" />
              <p className="font-sans text-body text-ink-muted tabular">{formatMineNumber(e.employee_id)}</p>
            </div>
          )}
          {statusSection}
          <FactSection title="Contact">
            <FactList layout="rows">
              <Fact label="Phone">{e.phone && <PhoneLinks value={e.phone} />}</Fact>
              <Fact label="Email">{e.email && <EmailLink email={e.email} />}</Fact>
              <Fact label="Address" wide>{e.address}</Fact>
            </FactList>
          </FactSection>
          <FactSection title="Personal">
            <FactList layout="rows">
              <Fact label="First name">{e.first_name}</Fact>
              <Fact label="Last name">{e.last_name}</Fact>
              <Fact label="ID number">{e.id_number}</Fact>
              <Fact label="Driver's licence">{licence}</Fact>
            </FactList>
          </FactSection>
          <FactSection title="Employment">
            <FactList layout="rows">
              <Fact label="Mine number">{e.employee_id && formatMineNumber(e.employee_id)}</Fact>
              <Fact label="Designation">{designation}</Fact>
              <Fact label="Section">{section}</Fact>
              <Fact label="Department">{e.department}</Fact>
              <Fact label="Discipline">{e.discipline && e.discipline.charAt(0).toUpperCase() + e.discipline.slice(1)}</Fact>
              <Fact label="Grade">{e.grade}</Fact>
              <Fact label="Employment type">{e.employment_type && (ETYPE_LABEL[e.employment_type] ?? e.employment_type)}</Fact>
              <Fact label="Employee class">{e.employee_class}</Fact>
              <Fact label="Supervisor">{e.supervisor}</Fact>
              <Fact label="Engaged">{e.date_of_engagement && fmtDate(e.date_of_engagement)}</Fact>
              <Fact label="Time with the company">{tenure(e.date_of_engagement)}</Fact>
              <Fact label="Previous employer">{e.previous_employer}</Fact>
              <Fact label="Last PPE issue">{e.ppe_issue_date && fmtDate(e.ppe_issue_date)}</Fact>
              <Fact label="Status">{e.archived ? 'Archived' : 'Active'}</Fact>
            </FactList>
          </FactSection>
          <Chips title="Qualifications" items={e.qualifications} none="None recorded." />
          <Chips title="Awards and recognition" items={e.awards_recognition} none="None recorded." />
          <Chips title="Other positions" items={e.other_positions} none="None recorded." />
          <Chips title="Offences" items={e.offences} none="None recorded." />
          <FactSection title="Record">
            <FactList layout="rows">
              <Fact label="Last updated">{e.updated_at && fmtDateTime(e.updated_at)}</Fact>
            </FactList>
          </FactSection>
        </div>
      )}
    </Dialog>
  );
}

// app/timesheets/NeedsReviewPanel.tsx — the pre-export worklist dialog:
// missing working days, source-derived unsaved days and pending-source days,
// each opening the exact day in the editor. Pattern proposals mirror
// BulkAssign: only a person's verified dominant saved pattern is offered,
// for still-missing weekdays, and applying saves through the bulk path.
'use client';

import { useMemo } from 'react';
import { toast } from 'sonner';
import { Button, Dialog, EmptyState, StatusBadge } from '@/components/ui-system';
import { formatDate } from '@/lib/format';
import { buildReviewFindings, proposePattern, patternEntries, type ReviewFinding } from './needsReview';
import type { Employee, TimesheetEntry } from './types';

const KIND_LABEL: Record<ReviewFinding['kind'], { text: string; tone: 'warning' | 'danger' | 'info' }> = {
  missing: { text: 'Missing', tone: 'danger' },
  derived: { text: 'Derived — not saved', tone: 'warning' },
  pending: { text: 'Pending in source', tone: 'info' },
};
const CAP = 200;

export function NeedsReviewPanel({ open, onOpenChange, employees, days, saved, effective, todayStr, onOpenDay, onApply }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  employees: Employee[];
  days: Date[];
  saved: TimesheetEntry[];
  effective: TimesheetEntry[];
  todayStr: string;
  onOpenDay: (employeeId: string, dateStr: string) => void;
  onApply: (entries: Omit<TimesheetEntry, 'id'>[]) => Promise<void>;
}) {
  const findings = useMemo(() => buildReviewFindings({ employeeIds: employees.map(e => e.id), days, saved, effective, todayStr }), [employees, days, saved, effective, todayStr]);
  const proposals = useMemo(() => employees.flatMap(e => {
    const p = proposePattern({ employeeId: e.id, days, saved, effective, todayStr });
    return p ? [{ employee: e, proposal: p }] : [];
  }), [employees, days, saved, effective, todayStr]);
  const byId = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);

  const apply = async (employeeId: string, dates: string[]) => {
    const p = proposals.find(x => x.employee.id === employeeId)?.proposal;
    if (!p) return;
    const entries = patternEntries({ ...p, dates }, Number(employeeId));
    await onApply(entries);
    toast.success(`Saved ${entries.length} ${entries.length === 1 ? 'day' : 'days'} from ${byId.get(employeeId)?.name.split(' ')[0] ?? 'pattern'}.`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Needs review" description="Days that still need attention before export. Nothing here is saved until you open the day or apply a pattern." size="xl">
      <div className="flex flex-col gap-4">
        {proposals.length > 0 && (
          <section aria-label="Pattern proposals" className="flex flex-col gap-2">
            <h3 className="font-sans text-label font-semibold text-ink">Verified pattern proposals</h3>
            {proposals.map(({ employee, proposal }) => (
              <div key={employee.id} className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface-subtle px-3 py-2">
                <span className="min-w-0 flex-1 font-sans text-body-sm text-ink">
                  <strong>{employee.name}</strong> — {proposal.startTime}–{proposal.endTime} ({proposal.status}) for {proposal.dates.length} missing {proposal.dates.length === 1 ? 'weekday' : 'weekdays'}, from {proposal.sampleCount} saved days.
                </span>
                <Button size="sm" variant="primary" onClick={() => void apply(employee.id, proposal.dates)}>Apply to {proposal.dates.length} {proposal.dates.length === 1 ? 'day' : 'days'}</Button>
              </div>
            ))}
          </section>
        )}
        {findings.length === 0 ? (
          <EmptyState icon="check" title="Nothing needs review" description="Every working day in view is saved and settled, and no source records are pending." />
        ) : (
          <>
            <p className="font-sans text-caption text-ink-muted">{findings.length} {findings.length === 1 ? 'day' : 'days'} to review{findings.length > CAP ? ` — showing the first ${CAP}` : ''}.</p>
            <ul className="flex max-h-[50vh] flex-col divide-y divide-line overflow-y-auto rounded-control border border-line">
              {findings.slice(0, CAP).map((f, i) => (
                <li key={`${f.employeeId}:${f.dateStr}:${i}`} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="font-sans text-body-sm font-medium text-ink">{byId.get(f.employeeId)?.name ?? f.employeeId}</span>
                    <span className="font-sans text-body-sm text-ink-muted"> · {formatDate(f.dateStr)}</span>
                    <span className="block font-sans text-caption text-ink-muted">{f.label}</span>
                  </span>
                  <StatusBadge tone={KIND_LABEL[f.kind].tone}>{KIND_LABEL[f.kind].text}</StatusBadge>
                  <Button size="sm" variant="secondary" onClick={() => { onOpenChange(false); onOpenDay(f.employeeId, f.dateStr); }}>Open day</Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Dialog>
  );
}

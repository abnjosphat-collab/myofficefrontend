// app/timesheets/DownloadDialog.tsx — download the roster's timesheet as Excel or PDF, combined for everyone or for one person. The files are
// built in the browser by exportTimesheet.ts; a failure is shown here and the dialog stays open.
'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button, Dialog, Field, Notice, SAVE_CHECK_MS, Segmented, Select, useActionFeedback } from '@/components/ui-system';
import type { Employee } from './types';
import { makeExporters, type ExportArgs } from './exportTimesheet';
import { fmtPeriod } from './timesheetMeta';

export type DownloadScope = 'eligible' | 'matching' | 'individual';

export function DownloadDialog(props: Omit<ExportArgs, 'scope' | 'empId' | 'employees'> & {
  eligibleEmployees: Employee[];
  matchingEmployees: Employee[];
  initialScope?: DownloadScope | 'combined' | 'individual';
  initialEmpId?: string;
  hasUnsavedChanges?: boolean;
  snapshotStale?: boolean;
  /** People the roster policy withheld from every scope; named in the sheet, history intact. */
  withheldCount?: number;
  onClose: () => void;
}) {
  const { onClose, initialScope, initialEmpId, eligibleEmployees, matchingEmployees, hasUnsavedChanges, snapshotStale, withheldCount, baseTimesheets, ...rest } = props;
  const initial: DownloadScope = initialScope === 'individual' ? 'individual' : initialScope === 'matching' ? 'matching' : 'eligible';
  const [format, setFormat] = useState<'excel' | 'pdf'>('excel');
  const [scope, setScope] = useState<DownloadScope>(initial);
  const [empId, setEmpId] = useState(initialEmpId ?? '');
  const fb = useActionFeedback(SAVE_CHECK_MS);
  const busy = fb.pending || fb.success;
  const [error, setError] = useState<string | null>(null);
  const people = scope === 'individual'
    ? eligibleEmployees.filter(e => String(e.id) === String(empId))
    : scope === 'matching' ? matchingEmployees : eligibleEmployees;
  const stale = !!snapshotStale;
  const dirty = !!hasUnsavedChanges;
  const generate = () => {
    if (scope === 'individual' && (people.length === 0 || !empId)) { setError('Choose which employee to download.'); return; }
    if (people.length === 0) { setError('Nobody on the eligible roster matches this scope.'); return; }
    setError(null);
    let ok = false;
    void fb.run(async () => {
      try {
        const ex = makeExporters({ ...rest, employees: people, baseTimesheets, scope: 'combined', empId: '' });
        if (format === 'excel') await ex.downloadExcel(); else await ex.downloadPDF();
        ok = true; toast.success('Download started.');
      } catch (e) { setError(`The download failed: ${(e as Error).message}`); throw e; }
    }).then(() => { if (ok) window.setTimeout(onClose, SAVE_CHECK_MS); });
  };
  return (
    <Dialog
      open onOpenChange={o => { if (!o && !busy) onClose(); }} size="sm" title="Download timesheet" description={fmtPeriod(rest.period)}
      footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" icon="download" pending={fb.pending} success={fb.success} onClick={generate}>Download</Button></>}
    >
      <div className="flex flex-col gap-4">
        {error && <Notice tone="danger" title="Not downloaded">{error}</Notice>}
        {(stale || dirty) && (
          <Notice tone="warning" title="Check before you file this">
            {stale && 'A source is unavailable or the snapshot is stale: this report is built from retained data. '}
            {dirty && 'You have unsaved changes that would change this report: save or discard them first.'}
          </Notice>
        )}
        <Segmented label="Format" value={format} onValueChange={v => setFormat(v as 'excel' | 'pdf')} options={[{ value: 'excel', label: 'Excel (.xlsx)' }, { value: 'pdf', label: 'PDF' }]} />
        <Segmented label="Who" value={scope} onValueChange={v => setScope(v as DownloadScope)} options={[
          { value: 'eligible', label: `Entire eligible roster · ${eligibleEmployees.length} people` },
          { value: 'matching', label: `Matching roster · ${matchingEmployees.length} people` },
          { value: 'individual', label: 'One employee' },
        ]} />
        {(withheldCount ?? 0) > 0 && <p className="font-sans text-caption text-ink-muted">Roster-policy exclusions are withheld from payroll sheets; their history stays intact.</p>}
        {scope === 'individual' && <Field label="Employee" required><Select aria-label="Employee" value={empId} onValueChange={setEmpId} options={eligibleEmployees.map(e => ({ value: e.id, label: e.name }))} placeholder="Choose an employee" /></Field>}
      </div>
    </Dialog>
  );
}

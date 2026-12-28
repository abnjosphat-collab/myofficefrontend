// app/overtime/MonthlyOvertimeDownload.tsx — the per-person monthly overtime slip control shown under the
// picked person's quick stats. The cycle follows the person automatically (NEC employees get the 13th–12th
// cycle, artisans the calendar month) and can still be switched by hand; prev/next steppers walk the
// periods within the cycle; then download the slip as PDF or
// Excel. Rows come from the already-loaded register month when it covers the chosen period; otherwise one
// bounded date-range fetch loads just that cycle. The page keys this panel by person, so picking a new
// person starts it on that person's own cycle.
'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, IconButton, Input, Segmented } from '@/components/ui-system';
import { buildMonthlyOvertimeSummary, defaultMonthKey, monthlyCycleForEmploymentType, monthlyOvertimePeriod, shiftMonthKey, type MonthlyOvertimeCycle, type MonthlyOvertimePerson } from './monthlyOvertime';
import { buildMonthlyOvertimePdf, downloadMonthlyOvertimeExcel, downloadMonthlyOvertimePdf } from './exportMonthlyOvertime';
import { printPdf } from '@/app/documents/viewer/printing';
import { fetchOT } from './useOvertimeData';
import type { OTRecord } from './types';

interface MonthlyOvertimeDownloadProps {
  person: MonthlyOvertimePerson;
  /** Register rows already on the page, reused whenever their loaded range covers the chosen period. */
  records: readonly OTRecord[];
  /** Inclusive loaded range of `records` (ISO dates), or null when the register holds every month. */
  loadedFrom: string | null;
  loadedTo: string | null;
}

type DownloadFormat = 'pdf' | 'excel';

/**
 * Monthly overtime download for the one picked person: the cycle opens automatically on the person's own
 * (NEC 13th–12th for NEC employees, calendar month otherwise) with a switch to change it, a month picker,
 * and PDF/Excel download of that person's slip — labelled "this person" so it cannot be confused with the
 * register-wide all-overtime Excel download in the toolbar.
 */
export function MonthlyOvertimeDownload({ person, records, loadedFrom, loadedTo }: MonthlyOvertimeDownloadProps) {
  const [cycle, setCycle] = useState<MonthlyOvertimeCycle>(() => monthlyCycleForEmploymentType(person.employmentType));
  const [monthKey, setMonthKey] = useState(() => defaultMonthKey(monthlyCycleForEmploymentType(person.employmentType)));
  const [busy, setBusy] = useState<DownloadFormat | null>(null);

  const period = useMemo(() => monthlyOvertimePeriod(cycle, monthKey), [cycle, monthKey]);

  const switchCycle = (next: MonthlyOvertimeCycle) => {
    setCycle(next);
    setMonthKey(defaultMonthKey(next));
  };

  // Prev/next period within the same cycle (e.g. NEC 13 Nov–12 Dec, then 13 Oct–12 Nov). Stepping only
  // moves the picker — rows are fetched on download, so walking periods costs no extra requests.
  const stepPeriod = (delta: number) => {
    const next = shiftMonthKey(monthKey, delta);
    if (next) setMonthKey(next);
  };

  const loadRows = async (): Promise<OTRecord[]> => {
    if (!period) return [];
    const covered = loadedFrom !== null && loadedTo !== null && loadedFrom <= period.from && period.to <= loadedTo;
    if (covered) return [...records];
    return fetchOT(20000, `/api/overtime?start_date=${period.from}&end_date=${period.to}`);
  };

  const print = async () => {
    if (!period || busy) return;
    setBusy('pdf');
    try {
      const rows = await loadRows();
      const summary = buildMonthlyOvertimeSummary(rows, person, period);
      const doc = await buildMonthlyOvertimePdf(summary);
      await printPdf(doc.output('blob'));
    } catch (e) {
      toast.error(`Monthly overtime print failed: ${e instanceof Error ? e.message : 'the print could not be prepared.'}`);
    } finally { setBusy(null); }
  };

  const download = async (format: DownloadFormat) => {
    if (!period || busy) return;
    setBusy(format);
    try {
      const rows = await loadRows();
      const summary = buildMonthlyOvertimeSummary(rows, person, period);
      if (format === 'pdf') await downloadMonthlyOvertimePdf(summary);
      else await downloadMonthlyOvertimeExcel(summary);
      toast.success(`${format === 'pdf' ? 'PDF' : 'Excel'} downloaded — ${summary.totals.count} ${summary.totals.count === 1 ? 'entry' : 'entries'}, ${summary.totals.hours.toFixed(2)}h for ${person.name}.`);
    } catch (e) {
      toast.error(`Monthly overtime download failed: ${e instanceof Error ? e.message : 'the server did not accept it.'}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Monthly overtime download" className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface px-4 py-3 shadow-card">
      <span className="font-sans text-label font-semibold text-ink">Monthly overtime</span>
      <Segmented<MonthlyOvertimeCycle>
        label="Overtime cycle"
        value={cycle}
        onValueChange={switchCycle}
        options={[
          { value: 'calendar', label: 'Calendar month' },
          { value: 'nec', label: 'NEC 13th–12th' },
        ]}
      />
      <span className="flex items-center gap-1">
        <IconButton icon="chevron-left" size="sm" variant="ghost" label="Previous period" disabled={!period || busy !== null} onClick={() => stepPeriod(-1)} />
        <Input
          type="month" aria-label="Month" className="w-40" value={monthKey}
          onChange={e => { if (e.target.value) setMonthKey(e.target.value); }}
        />
        <IconButton icon="chevron-right" size="sm" variant="ghost" label="Next period" disabled={!period || busy !== null} onClick={() => stepPeriod(1)} />
      </span>
      <span role="status" className="font-sans text-caption text-ink-muted">
        {period ? period.label : 'Pick a month'}
      </span>
      <span className="ml-auto flex gap-2">
        <Button size="sm" variant="secondary" icon="print" pending={busy === 'pdf'} disabled={!period || busy !== null} onClick={() => void print()}>
          Print · this person
        </Button>
        <Button size="sm" variant="secondary" icon="pdf" pending={busy === 'pdf'} disabled={!period || busy !== null} onClick={() => void download('pdf')}>
          PDF · this person
        </Button>
        <Button size="sm" variant="secondary" icon="table-view" pending={busy === 'excel'} disabled={!period || busy !== null} onClick={() => void download('excel')}>
          Excel · this person
        </Button>
      </span>
    </section>
  );
}

// app/ppe/DueLookup.tsx — "when is it due?" without asking the clerk: pick a
// person (or yourself) and see the exact next due date per issued item, plus a
// section printout for the foreman. Reads only the records already loaded and
// scoped for this account, so self-service never widens anyone's access.
'use client';

import { useMemo, useState } from 'react';
import { Button, EmptyState, Field, SearchField, Select, StatusBadge } from '@/components/ui-system';
import { printTable } from '@/app/documents/viewer/printing';
import { formatDate } from '@/lib/format';
import { todayLocal } from '@/lib/dates';
import { normalizeSection } from '@/lib/sections';
import { STANDING_LABEL, dueLookupRows, sectionDueRows } from './ppeLogic';
import { typeName } from './ppeMeta';
import type { EmployeeWithPPE, PPERecord } from './types';

const RANGES = [{ value: '30', label: 'Next 30 days' }, { value: '60', label: 'Next 60 days' }, { value: '90', label: 'Next 90 days' }];

export function DueLookup({ holders, myName }: { holders: EmployeeWithPPE[]; myName?: string }) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [range, setRange] = useState('30');
  const [noticeboardSafe, setNoticeboardSafe] = useState(false);
  const today = todayLocal();

  const mine = useMemo(() => (myName ? holders.find(h => h.employee_name.trim().toLowerCase() === myName.trim().toLowerCase()) ?? null : null), [holders, myName]);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return holders.filter(h => !q || h.employee_name.toLowerCase().includes(q) || h.employee_id.toLowerCase().includes(q)).slice(0, 12);
  }, [holders, search]);
  const holder = useMemo(() => holders.find(h => `${h.employee_db_id ?? ''}:${h.employee_id}:${h.employee_name}` === picked) ?? mine ?? null, [holders, picked, mine]);
  const rows = useMemo(() => (holder ? dueLookupRows(holder) : []), [holder]);

  const sections = useMemo(() => [...new Set(holders.map(h => normalizeSection(h.section)).filter(Boolean))].sort(), [holders]);
  const [section, setSection] = useState('');
  const effSection = section || sections[0] || '';
  const printRows = useMemo(() => {
    const pool: PPERecord[] = holders.filter(h => normalizeSection(h.section) === effSection).flatMap(h => h.records);
    return sectionDueRows(pool, Number(range), today);
  }, [holders, effSection, range, today]);

  const print = () => {
    const head = noticeboardSafe ? ['Item', 'Size', 'Next due', 'Standing'] : ['Name', 'Item', 'Size', 'Next due', 'Standing'];
    const body = printRows.map(r => noticeboardSafe
      ? [typeName(r.ppe_type), r.size || '—', r.expiry_date ? formatDate(r.expiry_date) : 'No scheduled expiry', STANDING_LABEL[dueLookupRows({ records: [r] })[0].standing]]
      : [r.employee_name, typeName(r.ppe_type), r.size || '—', r.expiry_date ? formatDate(r.expiry_date) : 'No scheduled expiry', STANDING_LABEL[dueLookupRows({ records: [r] })[0].standing]]);
    void printTable([head, ...body], `PPE due — ${effSection}`, `Printed ${formatDate(today)} · ${RANGES.find(r => r.value === range)?.label} · overdue included${noticeboardSafe ? ' · noticeboard copy (no names)' : ''}`);
  };

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Person due lookup" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-title font-semibold text-ink">Due lookup</h2>
          {mine && <Button size="sm" variant="secondary" onClick={() => { setPicked(`${mine.employee_db_id ?? ''}:${mine.employee_id}:${mine.employee_name}`); setSearch(mine.employee_name); }}>Show mine</Button>}
        </div>
        <SearchField value={search} onValueChange={v => { setSearch(v); setPicked(null); }} placeholder="Search a name or employee number" wrapperClassName="max-w-md" />
        {!holder && matches.length > 0 && (
          <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
            {matches.map(h => (
              <li key={`${h.employee_db_id ?? ''}:${h.employee_id}:${h.employee_name}`}>
                <button type="button" className="focus-ring flex w-full items-center justify-between gap-3 px-3 py-2 text-left" onClick={() => setPicked(`${h.employee_db_id ?? ''}:${h.employee_id}:${h.employee_name}`)}>
                  <span className="font-sans text-body text-ink">{h.employee_name}</span>
                  <span className="font-sans text-caption tabular text-ink-muted">{h.employee_id}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {holder && (
          <div className="flex flex-col gap-2">
            <p className="font-sans text-body text-ink"><span className="font-semibold">{holder.employee_name}</span> <span className="tabular text-ink-muted">{holder.employee_id}</span></p>
            {rows.length === 0 ? <p className="font-sans text-body-sm text-ink-muted">No active issued items for this person.</p> : (
              <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
                {rows.map(({ record, standing }) => (
                  <li key={record.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1 font-sans text-body text-ink">{typeName(record.ppe_type)}{record.size ? ` · ${record.size}` : ''}</span>
                    <span className="font-sans text-body-sm tabular text-ink">{record.expiry_date ? `Next due ${formatDate(record.expiry_date)}` : 'No scheduled expiry'}</span>
                    {standing !== 'ok' && standing !== 'none' && <StatusBadge tone={standing === 'overdue' ? 'danger' : 'warning'}>{STANDING_LABEL[standing]}</StatusBadge>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {!holder && search.trim() && matches.length === 0 && <EmptyState icon="search" title="No person matches" description="Try a different name or employee number." />}
      </section>

      <section aria-label="Section due printout" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
        <h2 className="font-display text-title font-semibold text-ink">Section printout</h2>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Section"><Select aria-label="Section" value={effSection} onValueChange={setSection} options={sections.map(s => ({ value: s, label: s }))} /></Field>
          <Field label="Range"><Select aria-label="Range" value={range} onValueChange={setRange} options={RANGES} /></Field>
          <Field label="Noticeboard copy"><Select aria-label="Noticeboard copy" value={noticeboardSafe ? 'safe' : 'named'} onValueChange={v => setNoticeboardSafe(v === 'safe')} options={[{ value: 'named', label: 'Named (foreman)' }, { value: 'safe', label: 'No names (noticeboard)' }]} /></Field>
          <Button icon="print" onClick={print} disabled={printRows.length === 0}>Print {printRows.length} items</Button>
        </div>
        <p className="font-sans text-caption text-ink-muted">Printed {formatDate(today)} · {RANGES.find(r => r.value === range)?.label} · overdue included. The no-names copy is the only one for a public board until the site approves names.</p>
      </section>
    </div>
  );
}

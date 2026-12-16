// app/experimental/nec-timesheets/page.tsx — EXPERIMENTAL person-first NEC timesheet prototype (analysis and
// fewest-steps plan: workspace docs/handoffs/nec-timesheets-experimental-2026-12/ANALYSIS_AND_PLAN.md). The
// clerk picks a person once, then works their cycle as a vertical day list: Standard/Night/Off are one tap on
// the day row, everything else (custom times, standby, notes, corrections, clearing) is one right-hand panel
// away, and fill/crew-day write only unfilled days. Synthetic fixtures and local state only — zero employee
// API requests from the register itself; the real /timesheets module is untouched.
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { Button, Checkbox, Field, IconButton, Input, PageHeader, Select, StatusBadge, cn } from '@/components/ui-system';
import { formatDate, formatMonth, formatWeekday } from '@/lib/format';
import { PROTO_PEOPLE, initialDaysByPerson, type ProtoDay, type ProtoDayKind, type ProtoPerson } from './fixtures';
import { NEC_REG_CAP, applyCrewDay, applyFill, calcHours, completionOf, entryTimes, isDerivedCovered, isoDate, necPeriodFor, nightOverlapHours, periodDayIsos, periodTotals } from './calcXnec';

const KIND_LABEL: Record<ProtoDayKind, string> = {
  blank: 'Not filled', standard: 'Standard', night: 'Night', custom: 'Custom hours', off: 'Off', absent: 'Absent',
};
const CREW_KINDS = [
  { value: 'standard', label: 'Standard shift' },
  { value: 'off', label: 'Off' },
];
const EDITOR_KINDS = [
  { value: 'standard', label: 'Standard shift' },
  { value: 'night', label: 'Night shift (18:00–06:00)' },
  { value: 'custom', label: 'Custom times' },
  { value: 'off', label: 'Off' },
  { value: 'absent', label: 'Absent' },
];

type DaysByPerson = Record<number, ProtoDay[]>;

const dateOf = (iso: string) => new Date(`${iso}T00:00:00`);
const dayTitle = (iso: string) => `${formatWeekday(dateOf(iso))} ${formatDate(dateOf(iso))}`;

function dayStatusText(day: ProtoDay, person: ProtoPerson): string {
  const t = entryTimes(day, person);
  if (day.kind === 'blank') return isDerivedCovered(day) ? '' : 'Not filled';
  if (day.kind === 'off') return 'Off · 0h';
  if (day.kind === 'absent') return 'Absent · 0h';
  if (!t) return KIND_LABEL[day.kind];
  if (day.kind === 'custom') return `Custom ${t.start}–${t.end} · ${calcHours(t.start, t.end)}h`;
  return `${KIND_LABEL[day.kind]} · ${calcHours(t.start, t.end)}h`;
}

function NecPrototype() {
  const [periodShift, setPeriodShift] = useState(0);
  const period = useMemo(() => {
    const base = necPeriodFor();
    const start = new Date(base.start); start.setMonth(start.getMonth() + periodShift);
    const end = new Date(base.end); end.setMonth(end.getMonth() + periodShift);
    return { start, end };
  }, [periodShift]);
  const periodKey = isoDate(period.start);
  const blankDays = useMemo<ProtoDay[]>(
    () => periodDayIsos(period.start, period.end).map(date => ({ date, kind: 'blank' })),
    [period],
  );
  const [byPeriod, setByPeriod] = useState<Record<string, DaysByPerson>>(() => ({ [isoDate(necPeriodFor().start)]: initialDaysByPerson() }));
  const daysFor = useCallback((pid: number): ProtoDay[] => byPeriod[periodKey]?.[pid] ?? blankDays, [byPeriod, periodKey, blankDays]);
  const writeDays = useCallback((pid: number, days: ProtoDay[]) => {
    setByPeriod(prev => ({ ...prev, [periodKey]: { ...prev[periodKey], [pid]: days } }));
  }, [periodKey]);

  const [personId, setPersonId] = useState(1);
  const person = PROTO_PEOPLE.find(p => p.id === personId) ?? PROTO_PEOPLE[0];
  const days = daysFor(person.id);
  const totals = useMemo(() => periodTotals(days, person), [days, person]);
  const completion = useMemo(() => completionOf(days), [days]);
  const [notice, setNotice] = useState<string | null>(null);

  // Day editor panel (right-hand, stretches to the midway point; same motion contract as the employee prototype).
  const [editorIdx, setEditorIdx] = useState<number | null>(null);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<string | null>(null);
  const [formKind, setFormKind] = useState<ProtoDayKind>('standard');
  const [formStart, setFormStart] = useState('07:00');
  const [formEnd, setFormEnd] = useState('17:00');
  const [formStandby, setFormStandby] = useState(false);
  const [formNotes, setFormNotes] = useState('');

  const editorDay = editorIdx !== null ? days[editorIdx] : undefined;

  // Fill-range state: source day picked on its row; the next day tap completes the range.
  const [fillFrom, setFillFrom] = useState<number | null>(null);
  // Drag fill: press a day's Fill handle and drag across rows; the range previews, release applies.
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dragRef = useRef<{ from: number; to: number; pointerId: number } | null>(null);
  const suppressClickRef = useRef(false);

  // Crew-day bar state.
  const [crewDate, setCrewDate] = useState(() => {
    const today = isoDate(new Date());
    return today >= isoDate(necPeriodFor().start) && today <= isoDate(necPeriodFor().end) ? today : isoDate(necPeriodFor().start);
  });
  const [crewKind, setCrewKind] = useState<'standard' | 'off'>('standard');
  const [crewOpen, setCrewOpen] = useState(false);
  const crewScope = useMemo(() => PROTO_PEOPLE.filter(p => {
    const d = daysFor(p.id).find(x => x.date === crewDate);
    return d?.kind === 'blank' && !isDerivedCovered(d);
  }).length, [crewDate, daysFor]);

  const [summaryOpen, setSummaryOpen] = useState(false);

  useEffect(() => {
    if (editorIdx === null) return;
    closeRef.current?.focus();
    const raf = requestAnimationFrame(() => setEntered(true));
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { cancelAnimationFrame(raf); document.body.style.overflow = prevOverflow; };
  }, [editorIdx]);

  const closeEditor = useCallback((returnFocus: boolean) => {
    if (closingRef.current) return;
    closingRef.current = true;
    const opener = openerRef.current;
    setClosing(true);
    window.setTimeout(() => {
      setEditorIdx(null);
      setClosing(false);
      closingRef.current = false;
      setEntered(false);
      openerRef.current = null;
      if (returnFocus && opener) document.querySelector<HTMLElement>(`[data-xnec-day="${opener}"]`)?.focus();
    }, 220);
  }, []);

  useEffect(() => {
    if (editorIdx === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeEditor(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorIdx, closeEditor]);

  const openEditor = (idx: number) => {
    const d = days[idx];
    const t = entryTimes(d, person);
    openerRef.current = `${person.id}:${d.date}`;
    setClosing(false);
    closingRef.current = false;
    setEntered(false);
    setFormKind(d.kind === 'blank' ? (isDerivedCovered(d) ? 'standard' : person.shiftKind === 'night' ? 'night' : 'standard') : d.kind);
    setFormStart(d.start ?? t?.start ?? '07:00');
    setFormEnd(d.end ?? t?.end ?? '17:00');
    setFormStandby(!!d.standby);
    setFormNotes(d.notes ?? '');
    setEditorIdx(idx);
    setNotice(null);
  };

  const setKindOneTap = (idx: number, kind: ProtoDayKind) => {
    const d = days[idx];
    // One-tap writes own entries and blank days; a derived-covered blank (leave/paid holiday) is only
    // covered deliberately from the editor panel.
    if (d.kind === 'blank' && isDerivedCovered(d)) return;
    const next = days.map((x, i) => (i === idx ? { ...x, kind, start: undefined, end: undefined } : x));
    writeDays(person.id, next);
    setNotice(`${KIND_LABEL[kind]} saved for ${person.name}, ${dayTitle(d.date)}.`);
  };

  const saveEditor = () => {
    if (editorIdx === null || !editorDay) return;
    const kind = formKind;
    const coveredNote = isDerivedCovered(editorDay) && editorDay.kind === 'blank' ? ' (covers the derived day)' : '';
    const next = days.map((x, i) => (i === editorIdx
      ? { ...x, kind, start: kind === 'custom' ? formStart : undefined, end: kind === 'custom' ? formEnd : undefined, standby: formStandby, notes: formNotes }
      : x));
    writeDays(person.id, next);
    setNotice(`${KIND_LABEL[kind]} saved for ${person.name}, ${dayTitle(editorDay.date)}${coveredNote}.`);
    closeEditor(false);
  };

  const clearEditorDay = () => {
    if (editorIdx === null || !editorDay) return;
    const next = days.map((x, i) => (i === editorIdx ? { ...x, kind: 'blank' as ProtoDayKind, start: undefined, end: undefined, standby: false, notes: '' } : x));
    writeDays(person.id, next);
    setNotice(`Cleared ${dayTitle(editorDay.date)} for ${person.name}. Derived days from Leaves/Overtime are kept.`);
    closeEditor(false);
  };

  const fillKindFor = (idx: number): 'standard' | 'night' | 'off' =>
    days[idx].kind === 'off' ? 'off' : days[idx].kind === 'night' ? 'night' : 'standard';

  const commitFillTo = (from: number, to: number) => {
    const kind = fillKindFor(from);
    const r = applyFill(days, from, to, kind);
    writeDays(person.id, r.days);
    setNotice(`Filled ${r.filled} ${r.filled === 1 ? 'day' : 'days'} with ${KIND_LABEL[kind]} for ${person.name}${r.skippedDerived > 0 ? `; ${r.skippedDerived} derived ${r.skippedDerived === 1 ? 'day' : 'days'} kept` : ''}${r.skippedEntered > 0 ? `; ${r.skippedEntered} already entered kept` : ''}.`);
  };

  const completeFill = (to: number) => {
    if (fillFrom === null) return;
    commitFillTo(fillFrom, to);
    setFillFrom(null);
  };

  const fillPreviewCount = (from: number, to: number): number => {
    const [lo, hi] = from <= to ? [from, to] : [to, from];
    return days.filter((d, i) => i >= lo && i <= hi && i !== from && d.kind === 'blank' && !isDerivedCovered(d)).length;
  };

  const onFillPointerDown = (e: React.PointerEvent<HTMLButtonElement>, idx: number) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { from: idx, to: idx, pointerId: e.pointerId };
    setDrag({ from: idx, to: idx });
  };
  const onFillPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-xnec-row]');
    if (!row) return;
    const idx = Number(row.dataset.xnecRow);
    if (Number.isInteger(idx) && idx !== d.to) { d.to = idx; setDrag({ from: d.from, to: idx }); }
  };
  const endFillDrag = (commit: boolean) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    if (!commit) return;
    if (d.to !== d.from) {
      suppressClickRef.current = true;
      commitFillTo(d.from, d.to);
    } else {
      setFillFrom(d.from);
      setNotice(null);
    }
  };

  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { dragRef.current = null; setDrag(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drag]);

  const applyCrew = () => {
    const bucket: DaysByPerson = Object.fromEntries(PROTO_PEOPLE.map(p => [p.id, daysFor(p.id)]));
    const r = applyCrewDay(bucket, crewDate, crewKind);
    setByPeriod(prev => ({ ...prev, [periodKey]: r.daysByPerson }));
    setNotice(`Crew day ${dayTitle(crewDate)}: ${KIND_LABEL[crewKind]} for ${r.filled} ${r.filled === 1 ? 'person' : 'people'}; ${r.skipped} already entered or derived kept.`);
  };

  const jumpToMissing = () => {
    const first = completion.missing[0];
    if (!first) { setNotice(`${person.name} has no unfilled days this period.`); return; }
    const el = document.getElementById(`xnec-${person.id}-${first}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.querySelector<HTMLElement>(`[data-xnec-day="${person.id}:${first}"]`)?.focus();
  };

  const switchPerson = (pid: number) => { setPersonId(pid); setEditorIdx(null); setFillFrom(null); setNotice(null); };
  const shiftPeriod = (delta: number) => { setPeriodShift(s => s + delta); setEditorIdx(null); setFillFrom(null); setNotice(null); };

  const primaryKind: ProtoDayKind = person.shiftKind === 'night' ? 'night' : 'standard';
  const primaryLabel = person.shiftKind === 'night' ? 'Night' : 'Standard';

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="NEC timesheets"
        description="Experimental person-first NEC timesheet: pick a person once, then record each day with one tap — Standard, Night or Off — and open the panel only for custom times, corrections and notes. Synthetic people only; nothing is saved to the live module."
        meta="Experimental prototype — synthetic people only. Nothing here is saved."
      />

      <div className="flex flex-wrap items-center gap-2">
        <IconButton icon="chevron-left" variant="outline" label="Previous NEC period" onClick={() => shiftPeriod(-1)} />
        <div className="min-w-44 text-center">
          <p className="font-sans text-label font-semibold text-ink">{formatDate(period.start)} – {formatDate(period.end)}</p>
          <p className="font-sans text-caption text-ink-muted">{days.length} days, 13th to the 12th</p>
        </div>
        <IconButton icon="chevron-right" variant="outline" label="Next NEC period" onClick={() => shiftPeriod(1)} />
        {periodShift !== 0 && <Button variant="ghost" onClick={() => shiftPeriod(-periodShift)}>Current period</Button>}
        <Select
          aria-label="Person" className="w-72 max-w-full" value={String(person.id)}
          onValueChange={v => switchPerson(Number(v))}
          options={PROTO_PEOPLE.map(p => ({ value: String(p.id), label: `${p.name} · ${p.employeeId} · ${p.position}` }))}
        />
        <button
          type="button" onClick={jumpToMissing}
          aria-label={`${completion.filled} of ${completion.total} days filled, ${completion.missing.length} unfilled. Jump to the first unfilled day.`}
          className={cn('focus-ring rounded-full border px-3 py-1.5 font-sans text-caption font-medium', completion.missing.length > 0 ? 'border-action bg-action-soft text-action' : 'border-line text-ink-muted')}
        >
          {completion.filled}/{completion.total} · {completion.missing.length} unfilled
        </button>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-card border border-line bg-surface px-4 py-2.5 shadow-card" role="status" aria-label="Period totals">
        <span className="font-sans text-body-sm text-ink-muted">Actual <strong className="tabular text-ink">{totals.actual.toFixed(1)}h</strong></span>
        <span className="font-sans text-body-sm text-ink-muted">Reg <strong className="tabular text-ink">{totals.reg.toFixed(1)}h</strong></span>
        {totals.ot15 > 0 && <span className="font-sans text-body-sm text-ink-muted">1.5× <strong className="tabular text-ink">{totals.ot15.toFixed(1)}h</strong></span>}
        {totals.ot20 > 0 && <span className="font-sans text-body-sm text-ink-muted">2.0× <strong className="tabular text-ink">{totals.ot20.toFixed(1)}h</strong></span>}
        {totals.night > 0 && <span className="font-sans text-body-sm text-ink-muted">Night <strong className="tabular text-ink">{totals.night.toFixed(1)}h</strong></span>}
        {totals.standby > 0 && <span className="font-sans text-body-sm text-ink-muted">Standby <strong className="tabular text-ink">{totals.standby.toFixed(1)}h</strong></span>}
        <span className="ml-auto font-sans text-body-sm text-ink">Payable <strong className="tabular text-title">{totals.payable.toFixed(1)}h</strong></span>
        <Button size="sm" variant="ghost" icon="download" aria-label="Download summary" aria-expanded={summaryOpen} onClick={() => setSummaryOpen(o => !o)}>Summary</Button>
      </div>
      {summaryOpen && (
        <p role="status" className="font-sans text-body-sm text-ink-muted">
          {person.name} ({person.employeeId}): Actual {totals.actual.toFixed(1)}h → Reg {totals.reg.toFixed(1)}h (cap {NEC_REG_CAP}h), {totals.excess.toFixed(1)}h excess + module OT at 1.5×, {totals.ot20.toFixed(1)}h at 2.0×, {totals.night.toFixed(1)}h night, {totals.standby.toFixed(1)}h standby. Payable <strong className="text-ink">{totals.payable.toFixed(1)}h</strong>. Prototype only — the real module exports Excel/PDF from the same rules.
        </p>
      )}

      {crewOpen ? (
        <section aria-label="Crew day" className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface px-4 py-3 shadow-card">
          <span className="font-sans text-label font-semibold text-ink">Crew day</span>
          <Input
            type="date" aria-label="Crew day date" className="w-44" value={crewDate}
            min={isoDate(period.start)} max={isoDate(period.end)}
            onChange={e => setCrewDate(e.target.value)}
          />
          <Select aria-label="Crew day kind" className="w-44" value={crewKind} onValueChange={v => setCrewKind(v as 'standard' | 'off')} options={CREW_KINDS} />
          <span role="status" className="font-sans text-caption text-ink-muted">{crewScope} of {PROTO_PEOPLE.length} people unfilled that day — entered and derived days are kept</span>
          <Button variant="primary" disabled={!crewDate || crewScope === 0} onClick={applyCrew}>Apply to crew</Button>
          <Button variant="ghost" onClick={() => setCrewOpen(false)}>Close</Button>
        </section>
      ) : (
        <div>
          <Button variant="secondary" icon="calendar" onClick={() => setCrewOpen(true)}>Crew day…</Button>
        </div>
      )}

      {notice && (
        <p role="status" className="rounded-control border border-line bg-action-soft px-4 py-3 font-sans text-body-sm text-ink">{notice}</p>
      )}
      {drag && (
        <p role="status" className="rounded-control border border-action bg-action-soft px-4 py-3 font-sans text-body-sm text-ink">
          {drag.to !== drag.from
            ? <>Filling <strong>{KIND_LABEL[fillKindFor(drag.from)]}</strong> from {dayTitle(days[drag.from].date)} to {dayTitle(days[drag.to].date)} — {fillPreviewCount(drag.from, drag.to)} blank days. Release to apply.</>
            : <>Drag across the days to fill from {dayTitle(days[drag.from].date)} — release on the last day.</>}
        </p>
      )}
      {fillFrom !== null && (
        <div className="flex flex-wrap items-center gap-2 rounded-control border border-action bg-action-soft px-4 py-3">
          <p className="font-sans text-body-sm text-ink">
            Filling <strong>{KIND_LABEL[days[fillFrom].kind === 'off' ? 'off' : days[fillFrom].kind === 'night' ? 'night' : 'standard']}</strong> from {dayTitle(days[fillFrom].date)} — tap the last day to fill to.
          </p>
          <Button size="sm" variant="ghost" onClick={() => setFillFrom(null)}>Cancel fill</Button>
        </div>
      )}

      <section aria-label="Days" className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <h2 className="px-4 pt-4 font-sans text-label font-semibold text-ink sm:px-5">{person.name} — {person.position}</h2>
        <ul className="mt-3 divide-y divide-line-subtle border-t border-line-subtle" aria-label={`${person.name} days`}>
          {days.map((d, idx) => {
            const coveredBlank = d.kind === 'blank' && isDerivedCovered(d);
            const statusLine = dayStatusText(d, person) || (d.derived?.leaveLabel ? `${d.derived.leaveLabel} · 8h` : 'Paid holiday · 8h');
            return (
              <li
                key={d.date} id={`xnec-${person.id}-${d.date}`} data-xnec-row={idx}
                className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4', drag && idx !== drag.from && idx >= Math.min(drag.from, drag.to) && idx <= Math.max(drag.from, drag.to) && 'bg-action-soft/60')}
              >
                <button
                  type="button" data-xnec-day={`${person.id}:${d.date}`}
                  aria-label={`Edit ${person.name}, ${dayTitle(d.date)}`}
                  onClick={() => (fillFrom !== null ? completeFill(idx) : openEditor(idx))}
                  className="focus-ring min-w-28 rounded-control px-1 py-0.5 text-left hover:bg-surface-muted"
                >
                  <span className="font-sans text-body-sm font-semibold text-ink">{formatWeekday(dateOf(d.date))} {dateOf(d.date).getDate()} {formatMonth(dateOf(d.date))}</span>
                </button>
                <div className="min-w-40 flex-1">
                  <p className={cn('font-sans text-body-sm', d.kind === 'blank' && !coveredBlank ? 'text-ink-muted italic' : 'text-ink')}>{statusLine}</p>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {d.derived?.leaveLabel && <StatusBadge tone="info">{d.derived.leaveLabel} 8h</StatusBadge>}
                    {d.derived?.holidayPaid && <StatusBadge tone="warning">Paid holiday 8h</StatusBadge>}
                    {!!d.derived?.ot15 && <StatusBadge tone="info">OT 1.5× {d.derived.ot15}h{d.derived.pending ? ' · pending' : ''}</StatusBadge>}
                    {!!d.derived?.ot20 && <StatusBadge tone="warning">OT 2.0× {d.derived.ot20}h</StatusBadge>}
                    {d.standby && <StatusBadge tone="neutral">Standby</StatusBadge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="secondary" disabled={coveredBlank} aria-label={`${primaryLabel} shift for ${person.name} on ${d.date}`} onClick={() => setKindOneTap(idx, primaryKind)}>{primaryLabel}</Button>
                  <Button size="sm" variant="ghost" disabled={coveredBlank} aria-label={`Off for ${person.name} on ${d.date}`} onClick={() => setKindOneTap(idx, 'off')}>Off</Button>
                  {fillFrom !== null && idx !== fillFrom && (
                    <Button size="sm" variant="primary" aria-label={`Fill to ${d.date}`} onClick={() => completeFill(idx)}>Fill to here</Button>
                  )}
                  <Button
                    size="sm" variant="ghost" icon="calendar" className="cursor-grab touch-none active:cursor-grabbing"
                    aria-label={`Fill from ${person.name} on ${d.date}`}
                    onPointerDown={e => onFillPointerDown(e, idx)}
                    onPointerMove={onFillPointerMove}
                    onPointerUp={() => endFillDrag(true)}
                    onPointerCancel={() => endFillDrag(false)}
                    onClick={() => { if (suppressClickRef.current) { suppressClickRef.current = false; return; } setFillFrom(idx); setNotice(null); }}
                  >
                    Fill…
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {editorDay && (
        <>
          <div
            aria-hidden="true"
            onClick={() => closeEditor(true)}
            className={cn('fixed inset-0 z-40 bg-ink/30 transition-opacity duration-200', closing || !entered ? 'opacity-0' : 'opacity-100')}
          />
          <aside aria-label={`Edit day for ${person.name}`} className="fixed inset-y-0 right-0 z-50">
            <section className={cn(
              'flex h-full w-screen flex-col overflow-hidden rounded-l-card border border-r-0 border-line bg-surface shadow-card transition-transform duration-300 ease-standard motion-reduce:transition-none sm:w-[50vw]',
              closing || !entered ? 'translate-x-full' : 'translate-x-0',
            )}>
              <header className="flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5">
                <div className="min-w-0">
                  <h2 className="font-sans text-label font-semibold text-ink">{dayTitle(editorDay.date)}</h2>
                  <p className="mt-0.5 font-sans text-body-sm text-ink-muted">{person.name} · {person.employeeId} · {person.position}</p>
                </div>
                <IconButton ref={closeRef} icon="close" variant="ghost" label="Close day editor" onClick={() => closeEditor(true)} />
              </header>
              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-5 pt-3 sm:px-5">
                {editorDay.derived?.leaveLabel && <p className="font-sans text-body-sm text-ink-muted">From Leaves: <strong className="text-ink">{editorDay.derived.leaveLabel}</strong> — 8h credited.</p>}
                {editorDay.derived?.holidayPaid && <p className="font-sans text-body-sm text-ink-muted">Public holiday not worked — 8h credited.</p>}
                {!!editorDay.derived?.ot15 && <p className="font-sans text-body-sm text-ink-muted">From Overtime: <strong className="text-ink">{editorDay.derived.ot15}h at 1.5×{editorDay.derived.pending ? ' (pending)' : ''}</strong> — added to the period total, not entered here.</p>}
                {!!editorDay.derived?.ot20 && <p className="font-sans text-body-sm text-ink-muted">From Overtime: <strong className="text-ink">{editorDay.derived.ot20}h at 2.0×</strong>.</p>}
                {isDerivedCovered(editorDay) && editorDay.kind === 'blank' && (
                  <p className="rounded-control border border-line bg-surface-subtle px-3 py-2 font-sans text-body-sm text-ink-muted">
                    This day is covered by its source module. Saving a manual entry here covers that value.
                  </p>
                )}
                <Field label="Day kind">
                  <Select aria-label="Day kind" value={formKind} onValueChange={v => setFormKind(v as ProtoDayKind)} options={EDITOR_KINDS} />
                </Field>
                {formKind === 'custom' && (
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Start"><Input type="time" aria-label="Start time" value={formStart} onChange={e => setFormStart(e.target.value)} /></Field>
                    <Field label="End"><Input type="time" aria-label="End time" value={formEnd} onChange={e => setFormEnd(e.target.value)} /></Field>
                  </div>
                )}
                {(formKind === 'standard' || formKind === 'night') && (() => {
                  const t = entryTimes({ date: editorDay.date, kind: formKind }, person);
                  return t ? (
                    <p className="font-sans text-caption text-ink-muted">
                      {KIND_LABEL[formKind]} times {t.start}–{t.end} · {calcHours(t.start, t.end)}h{nightOverlapHours(t.start, t.end) > 0 ? ` · ${nightOverlapHours(t.start, t.end)}h night allowance` : ''}. Custom times are in the editor above.
                    </p>
                  ) : null;
                })()}
                <Checkbox label="Standby allowance" description="Part of a standby run: paid a flat 8 hours once per run for the period." checked={formStandby} onChange={e => setFormStandby(e.target.checked)} />
                <Field label="Notes" optional><Input aria-label="Day notes" value={formNotes} onChange={e => setFormNotes(e.target.value)} placeholder="Optional" /></Field>
                <p className="font-sans text-caption text-ink-muted">Overtime is not entered here — it comes from the Overtime module and shows on the day row.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" onClick={saveEditor}>Save day</Button>
                  {editorDay.kind !== 'blank' && (
                    <Button variant="danger-quiet" icon="delete" onClick={clearEditorDay}>Clear day</Button>
                  )}
                </div>
              </div>
            </section>
          </aside>
        </>
      )}
    </div>
  );
}

export default function ExperimentalNecTimesheetsPage() {
  return <AppShell migrated><NecPrototype /></AppShell>;
}

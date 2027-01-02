// app/compressors/page.tsx — the compressors register.
// Rebuilt 2026-12-16 from the old five-view "floor" into one register screen, the
// same pattern as Personnel and Equipment: search, a status filter, the day's
// readings state, services coming, and one detail drawer per compressor. The
// daily job is the page: pick the date, see who still owes a reading, open a unit,
// record its meter. See docs/compressors-redesign-2026-12-16.md.
'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import {
  Button, DataRegion, DataTable, EmptyState, Input, MotionList, MotionListItem, PageHeader,
  RecordCard, SearchField, Segmented, StatusBadge, Toolbar, UpdatedCaption, ViewToggle,
  VIEW_CARDS_TABLE, ZoomLink, deriveDataStatus, isTransientStatus, useViewPreference, type Column, type ViewOption,
} from '@/components/ui-system';
import { DownloadButton } from '@/components/shared/DownloadButton';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { exportFilename } from '@/lib/exportUtils';
import { formatDate, formatWeekday } from '@/lib/format';
import { AddCompressorDialog } from './AddCompressorDialog';
import { CompressorDrawer } from './CompressorDrawer';
import { MonthView } from './MonthView';
import { localDateString } from './calcCompressors';
import { REGISTER_COLUMNS, registerRows } from './exports';
import { serviceLife } from './floorLogic';
import { STATUS_KEYS, STATUS_META, hours } from './meta';
import type { Compressor } from './types';
import { useCompressorsData } from './useCompressorsData';

const ALL = '__all__';
const COMPRESSOR_VIEWS = [...VIEW_CARDS_TABLE, { value: 'month', label: 'Month view', icon: 'calendar' }] as const satisfies ReadonlyArray<ViewOption<string>>;
const parseDay = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
const dayLabel = (v: string) => `${formatWeekday(parseDay(v))} ${formatDate(parseDay(v))}`;

function matchesSearch(c: Compressor, tokens: string[]): boolean {
  const hay = [c.name, c.equipment_code, c.model, c.capacity, c.location, STATUS_META[c.status]?.label ?? c.status].filter(Boolean).join(' ').toLowerCase();
  return tokens.every(t => hay.includes(t));
}

function CompressorsRegister() {
  const [date, setDate] = useState(() => localDateString(new Date()));
  const d = useCompressorsData(date);
  const { register, compressors, todayIds } = d;
  const [search, setSearch] = useState('');
  const [statusF, setStatusF] = useState(ALL);
  const [view, setView] = useViewPreference('compressors', COMPRESSOR_VIEWS, 'table');
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const confirmDelete = useConfirmDelete();

  const tokens = useMemo(() => search.toLowerCase().split(/\s+/).filter(Boolean), [search]);
  const shown = useMemo(
    () => compressors.filter(c => (statusF === ALL || c.status === statusF) && matchesSearch(c, tokens)),
    [compressors, statusF, tokens],
  );
  const open = compressors.find(c => c.id === openId) ?? null;
  const filtered = tokens.length > 0 || statusF !== ALL;
  const clearFilters = () => { setSearch(''); setStatusF(ALL); };
  const isToday = date === localDateString(new Date());
  const status = deriveDataStatus({ loaded: register.loaded, loading: register.loading, error: register.error, errorStatus: register.errorStatus, count: shown.length, transient: isTransientStatus(register.errorStatus) });
  const calmKey = `${date}|${statusF}|${search}|${view}`;

  const trackedEquipmentIds = useMemo(
    () => new Set(compressors.map(c => c.equipment_id).filter((id): id is number => typeof id === 'number')),
    [compressors],
  );

  const dueSoon = useMemo(
    () => [...d.services.data].filter(s => s.days_remaining <= 30).sort((a, b) => a.hours_remaining - b.hours_remaining),
    [d.services.data],
  );

  const remove = (c: Compressor) => void confirmDelete({
    title: `Remove ${c.name} from tracking?`,
    message: 'Tracking stops and the compressor leaves this register. The unit stays in the Equipment register, and its saved readings stay saved. This cannot be undone here.',
    what: c.name,
    run: async () => { await d.removeCompressor(c.id); },
    done: `${c.name} removed from tracking.`,
    after: () => setOpenId(null),
  });

  const nextService = (c: Compressor) => {
    const life = serviceLife(c.total_running_hours);
    return life.next ? `${life.hoursLeft?.toFixed(0)} h to ${life.next} h` : 'All passed';
  };
  const todayBadge = (c: Compressor) => (todayIds.has(c.id)
    ? <StatusBadge tone="success">Recorded</StatusBadge>
    : <StatusBadge tone="warning">Reading due</StatusBadge>);

  const COLUMNS: Column<Compressor>[] = [
    { id: 'name', header: 'Compressor', sticky: true, cell: c => (
      <div className="min-w-0">
        <p className="font-medium text-ink">{c.name.trim()}</p>
        <p className="font-sans text-caption text-ink-muted">{[c.equipment_code, c.model].filter(Boolean).join(' · ') || '—'}</p>
      </div>
    ) },
    { id: 'location', header: 'Location', hideBelow: 'md', cell: c => c.location?.trim() || <span className="text-ink-muted">—</span> },
    { id: 'status', header: 'Status', cell: c => <StatusBadge tone={STATUS_META[c.status]?.tone ?? 'neutral'}>{STATUS_META[c.status]?.label ?? c.status}</StatusBadge> },
    { id: 'running', header: 'Running', cell: c => <span className="tabular">{hours(c.total_running_hours)}</span> },
    { id: 'loaded', header: 'Loaded', hideBelow: 'lg', cell: c => <span className="tabular">{hours(c.total_loaded_hours)}</span> },
    { id: 'next', header: 'Next service', hideBelow: 'md', cell: c => <span className="tabular">{nextService(c)}</span> },
    { id: 'today', header: 'Reading', cell: todayBadge },
  ];

  const card = (c: Compressor) => (
    <ZoomLink zoomId={`compressors:unit:${c.id}`} className="h-full">
      <RecordCard
        eyebrow={c.equipment_code || undefined}
        title={c.name.trim()}
        subtitle={[c.model, c.location].filter(Boolean).join(' · ') || 'Compressor'}
        openLabel={`Open ${c.name.trim()}`}
        onOpen={() => setOpenId(c.id)}
        status={<><StatusBadge tone={STATUS_META[c.status]?.tone ?? 'neutral'}>{STATUS_META[c.status]?.label ?? c.status}</StatusBadge>{todayBadge(c)}</>}
        facts={[
          { label: 'Running', value: <span className="tabular">{hours(c.total_running_hours)}</span> },
          { label: 'Loaded', value: <span className="tabular">{hours(c.total_loaded_hours)}</span> },
          { label: 'Next service', value: <span className="tabular">{nextService(c)}</span> },
        ]}
      />
    </ZoomLink>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Compressors"
        description={register.loaded ? `${compressors.length} ${compressors.length === 1 ? 'compressor' : 'compressors'} tracked — readings for ${dayLabel(date).toLowerCase()}.` : 'Tracked compressors and their daily meter readings.'}
        actions={(
          <>
            <Input type="date" aria-label="Reading date" className="w-40" value={date} onChange={e => e.target.value && setDate(e.target.value)} />
            {!isToday && <Button onClick={() => setDate(localDateString(new Date()))}>Today</Button>}
            {compressors.length > 0 && <DownloadButton data={registerRows(compressors, todayIds)} columns={REGISTER_COLUMNS} filename={exportFilename('Compressor_Register')} title="Compressor register" subtitle={`Readings for ${dayLabel(date)}`} />}
            <Button variant="primary" icon="plus" disabled={!register.loaded} onClick={() => setAdding(true)}>Add compressor</Button>
          </>
        )}
      />

      {d.services.loaded && dueSoon.length > 0 && (
        <section aria-label="Services due soon" className="rounded-card border border-line-subtle bg-surface-raised px-4 py-3">
          <h2 className="font-sans text-caption font-medium text-ink-muted">Services due within 30 days</h2>
          <ul className="mt-1 divide-y divide-line-subtle">
            {dueSoon.slice(0, 6).map(s => (
              <li key={s.compressor_id}>
                <button type="button" onClick={() => setOpenId(s.compressor_id)} className="flex w-full items-baseline justify-between gap-3 py-1.5 text-left focus-ring">
                  <span className="min-w-0 truncate font-sans text-body-sm text-ink">{s.compressor_name.trim()}</span>
                  <span className="shrink-0 font-sans text-caption tabular" style={{ color: s.urgency === 'critical' || s.urgency === 'high' ? 'var(--mo-danger)' : 'var(--mo-ink-muted)' }}>
                    {s.service_interval} h service in {s.hours_remaining.toFixed(0)} h
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {dueSoon.length > 6 && <p className="pt-1 font-sans text-caption text-ink-muted">And {dueSoon.length - 6} more — open a compressor to see its service.</p>}
        </section>
      )}
      {d.services.error && (
        <p className="font-sans text-caption" style={{ color: 'var(--mo-warning)' }} role="status">
          Upcoming services could not be loaded. <button type="button" className="underline underline-offset-2" onClick={() => void d.refresh()}>Retry</button>
        </p>
      )}

      <Toolbar
        filtered={filtered} onClear={clearFilters} activeCount={(tokens.length ? 1 : 0) + (statusF !== ALL ? 1 : 0)}
        trailing={<ViewToggle value={view} onValueChange={setView} options={COMPRESSOR_VIEWS} />}
      >
        <SearchField value={search} onValueChange={setSearch} placeholder="Search compressors" wrapperClassName="min-w-48 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
        <Segmented<string>
          label="Status"
          value={statusF}
          onValueChange={setStatusF}
          options={[{ value: ALL, label: 'All' }, ...STATUS_KEYS.map(k => ({ value: k, label: STATUS_META[k].label }))]}
        />
      </Toolbar>

      <DataRegion
        status={status} subject="compressors" skeletonRows={4} error={register.error} onRetry={() => void d.refresh()}
        empty={filtered
          ? <EmptyState icon="search" title="No compressors match" description="Try a different search or status." action={<Button onClick={clearFilters}>Clear filters</Button>} />
          : <EmptyState icon="compressor" title="No compressors tracked yet" description="Add a unit from the Equipment register to start tracking its meter readings and services." action={<Button variant="primary" icon="plus" onClick={() => setAdding(true)}>Add compressor</Button>} />}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-sans text-caption text-ink-muted" role="status">
            {tokens.length ? `${shown.length} ${shown.length === 1 ? 'result' : 'results'} for “${search.trim()}”` : `${shown.length} ${shown.length === 1 ? 'compressor' : 'compressors'}${shown.length !== compressors.length ? ` of ${compressors.length}` : ''}`}
            {d.today.loaded && <> · {todayIds.size} of {compressors.length} recorded for {dayLabel(date).toLowerCase()}</>}
            <UpdatedCaption at={register.updatedAt} />
          </p>
        </div>
        {view === 'month' ? (
          <MonthView
            compressorIds={new Set(shown.map(c => c.id))}
            onOpenUnit={id => setOpenId(id)}
            loadMonth={d.loadMonth}
            saveDayBatch={d.saveDayBatch}
            onSaved={() => void d.refresh()}
          />
        ) : view === 'cards' ? (
          <MotionList as="ul" calmKey={calmKey} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Compressors">
            {shown.map(c => <MotionListItem as="li" key={c.id} className="relative">{card(c)}</MotionListItem>)}
          </MotionList>
        ) : (
          <DataTable caption="Compressors" rows={shown} columns={COLUMNS} getRowId={c => String(c.id)} onRowActivate={c => setOpenId(c.id)} stillKey={calmKey} />
        )}
      </DataRegion>

      <CompressorDrawer
        compressor={open}
        date={date}
        dateLabel={dayLabel(date)}
        recordedToday={open ? todayIds.has(open.id) : false}
        onClose={() => setOpenId(null)}
        onLoadHistory={d.loadHistory}
        onSave={d.saveReading}
        onStatus={d.changeStatus}
        onService={d.completeService}
        onUpdateTracking={d.updateTracking}
        onRemove={remove}
      />
      {adding && (
        <AddCompressorDialog
          open={adding}
          trackedEquipmentIds={trackedEquipmentIds}
          onOpenChange={o => { if (!o) setAdding(false); }}
          onAdd={async input => { await d.addCompressor(input); toast.success('Compressor added to tracking.'); }}
        />
      )}
    </div>
  );
}

export default function CompressorsPage() {
  return <AppShell migrated><CompressorsRegister /></AppShell>;
}

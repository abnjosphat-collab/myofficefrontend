// app/ppe/OrderedView.tsx — "Ordered": what was actually placed, in flow order.
// Due items start on To order; marking a line ordered brings it here. The items for one stores trip are
// ticked here, and the collection slip is generated for exactly those BEFORE collection and taken to
// stores (grouped by person, so stores can see whose item is whose); only once the items are found in
// stores can a line be Issued, which stamps it into the issued pool. Generating the issued slip then
// seals that pool onto a separate receipt. Both slips stay printable and downloadable from the history.
// Issue never appears before Ordered. Slip numbers are simple (1, 2, 3…); the date and time sit at the
// top of the printed slip and can be adjusted afterwards (restamps the slip, never its items).
'use client';

import { useMemo, useState } from 'react';
import { Button, Checkbox, Dialog, EmptyState, Field, Input, Notice, ZoomLink, useConfirm } from '@/components/ui-system';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { fmtDate, fmtDateTime } from '@/components/shared/utils';
import { exportFilename } from '@/lib/exportUtils';
import { normalizeSection } from '@/lib/sections';
import { toLocalISODate } from '@/lib/dates';
import { type OrderListEntry } from './calcPPE';
import { formatMineNumber } from '@/lib/registerMatch';
import { issuedSlipIdFor, orderStages, slipIdFor } from './orderBasket';
import { typeName } from './ppeMeta';
import { FollowUpToggle } from './FollowupsView';

const personKeyOf = (e: OrderListEntry) => `${e.employee_id || ''}|${e.employee_name || ''}`;

interface PersonGroup { key: string; name: string; employeeId: string; section: string; lines: OrderListEntry[] }

function byPerson(entries: OrderListEntry[], sections?: Map<string, string>): PersonGroup[] {
  const map = new Map<string, PersonGroup>();
  for (const e of entries) {
    const key = personKeyOf(e);
    const group = map.get(key) ?? { key, name: e.employee_name || 'Free line', employeeId: e.employee_id, section: '', lines: [] };
    group.lines.push(e);
    map.set(key, group);
  }
  const groups = [...map.values()];
  for (const g of groups) {
    g.lines.sort((a, b) => (a.item_name || typeName(a.ppe_type)).localeCompare(b.item_name || typeName(b.ppe_type)));
    g.section = normalizeSection(sections?.get(g.employeeId.trim().toUpperCase()) || g.lines.find(l => l.section)?.section || '');
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name));
}

const peopleCount = (entries: OrderListEntry[]) => new Set(entries.map(personKeyOf)).size;
const qtyOf = (entries: OrderListEntry[]) => entries.reduce((s, e) => s + (e.qty ?? 1), 0);
const itemsWord = (n: number) => (n === 1 ? 'item' : 'items');
const peopleWord = (n: number) => (n === 1 ? 'person' : 'people');
/** "3 items · 2 people" with the singular kept honest: "1 item · 1 person". */
const countsLabel = (entries: OrderListEntry[]) => `${qtyOf(entries)} ${itemsWord(qtyOf(entries))} · ${peopleCount(entries)} ${peopleWord(peopleCount(entries))}`;
const itemLabel = (e: OrderListEntry) => `${e.item_name || typeName(e.ppe_type)}${e.size ? `, size ${e.size}` : ''}${(e.qty ?? 1) > 1 ? ` × ${e.qty}` : ''}`;

const SLIP_DOWNLOAD_COLUMNS: DLColumn[] = [
  { key: 'person', label: 'Person', width: 24 }, { key: 'mine_no', label: 'Mine number', width: 14 },
  { key: 'item', label: 'Item', width: 26 }, { key: 'size', label: 'Size', width: 10 },
  { key: 'qty', label: 'Qty', width: 8 }, { key: 'ordered', label: 'Ordered', width: 14 }, { key: 'issued', label: 'Issued', width: 14 },
];
const slipRows = (entries: OrderListEntry[]) => entries.map(e => ({
  person: e.employee_name || 'Free line', mine_no: formatMineNumber(e.employee_id),
  item: e.item_name || typeName(e.ppe_type), size: e.size || '', qty: e.qty ?? 1,
  ordered: e.ordered_at ? fmtDate(e.ordered_at) : '', issued: e.issued_at ? fmtDate(e.issued_at) : 'Not yet issued',
}));

/** One slip document (collection before the stores trip, issued receipt after): people, their items, signature space.
 *  The sheet carries its own heading with the slip number and the date and time at the top, because only the
 *  sheet prints — the dialog chrome around it does not reach the paper. */
function SlipDialog({ title, description, kind, when, entries, sections, onClose, onAdjustDate }: { title: string; description?: string; kind: 'collection' | 'issued'; when: string | null; entries: OrderListEntry[] | null; sections?: Map<string, string>; onClose: () => void; onAdjustDate?: () => void }) {
  const groups = useMemo(() => (entries ? byPerson(entries, sections) : []), [entries, sections]);
  return (
    <Dialog
      open={!!entries} onOpenChange={o => { if (!o) onClose(); }} size="xl"
      title={title} description={description}
      footer={entries ? <>
        <Button onClick={onClose}>Close</Button>
        {onAdjustDate && <Button icon="calendar" onClick={onAdjustDate}>Adjust date</Button>}
        <DownloadButton data={slipRows(entries)} columns={SLIP_DOWNLOAD_COLUMNS} filename={exportFilename(title.replace(/\W+/g, '_'))} title={title} subtitle={`${qtyOf(entries)} items`} />
        <Button icon="print" onClick={() => window.print()}>Print slip</Button>
      </> : undefined}
    >
      {entries && (
        <div className="slip-sheet flex max-h-[70dvh] flex-col gap-5 overflow-y-auto pr-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-3">
            <p className="font-display text-title font-semibold text-ink">{title}</p>
            <p className="font-sans text-body-sm text-ink-muted">{when ? fmtDateTime(when) : ''}{when ? ' · ' : ''}{countsLabel(entries)}</p>
          </div>
          {groups.map(g => (
            <section key={g.key} className="flex flex-col gap-1.5">
              <h3 className="font-display text-title font-semibold text-ink">{g.name} <span className="font-sans text-body-sm font-normal text-ink-muted">{formatMineNumber(g.employeeId)}{g.section && g.section !== 'Unassigned' ? ` · ${g.section}` : ''}</span></h3>
              <ul className="divide-y divide-line-subtle rounded-card border border-line bg-surface px-3">
                {g.lines.map(e => (
                  <li key={e.record_id} className="flex flex-wrap items-baseline gap-x-3 py-2 font-sans text-body-sm">
                    <span className="font-medium text-ink">{e.item_name || typeName(e.ppe_type)}{e.size && <span className="text-ink-muted">, size {e.size}</span>}{(e.qty ?? 1) > 1 && <span className="font-semibold text-ink"> × {e.qty}</span>}</span>
                    {kind === 'issued' && <span className="min-w-0 flex-1 text-right text-caption text-ink-muted">{e.issued_at ? `Issued ${fmtDate(e.issued_at)}` : ''}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="flex flex-wrap gap-x-8 gap-y-2 border-t border-line pt-3 font-sans text-body-sm text-ink-muted">
            {kind === 'collection' ? <>
              <span>Collected by: ______________________</span><span>Stores: ______________________</span><span>Date: ____________</span>
            </> : <>
              <span>Issued by: ______________________</span><span>Received by: ______________________</span><span>Date: ____________</span>
            </>}
          </p>
        </div>
      )}
    </Dialog>
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** Stored ISO stamp → the local `datetime-local` input value (blank when there is no stamp). */
const toLocalInput = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${toLocalISODate(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
/** `datetime-local` input value → stored ISO stamp (null when blank/invalid). */
const fromLocalInput = (value: string): string | null => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

interface SlipDateTarget { kind: 'collection' | 'issued'; slipId: string; when: string | null; recordIds: string[] }

/** Adjust one slip's printed date and time (owner, 22 Dec): restamps every line on the slip; items never change.
 *  Mounted only while a slip is being adjusted (keyed by the slip), so the input seeds from that slip's stamp. */
function SlipDateDialog({ target, onClose, onSave }: { target: SlipDateTarget; onClose: () => void; onSave: (kind: 'collection' | 'issued', recordIds: string[], whenIso: string) => void }) {
  const [value, setValue] = useState(() => toLocalInput(target.when));
  const iso = fromLocalInput(value);
  return (
    <Dialog
      open onOpenChange={o => { if (!o) onClose(); }}
      title={`Adjust ${target.kind} slip ${target.slipId} date`}
      description="This restamps the date and time printed on the slip. The items on it do not change."
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button icon="check" disabled={!iso} onClick={() => { if (iso) { onSave(target.kind, target.recordIds, iso); onClose(); } }}>Save date</Button>
      </>}
    >
      <Field label="Slip date and time">
        <Input type="datetime-local" aria-label="Slip date and time" value={value} onChange={e => setValue(e.target.value)} />
      </Field>
    </Dialog>
  );
}

type OpenDoc = { kind: 'collection' | 'issued'; id: string } | null;

export function OrderedView({ entries, sections, onIssue, onMarkIssued, onToggleFollowUp, onUnorder, onGenerateCollectionSlip, onGenerateIssuedSlip, onAdjustSlipDate, onArchiveSlip, onUnarchiveSlip, onGoToOrder }: {
  entries: OrderListEntry[];
  /** Current register section by normalised mine number (for the person headings). */
  sections?: Map<string, string>;
  onIssue: (entry: OrderListEntry) => void;
  /** Free lines have no PPE record to issue against: issuing one only stamps it issued. */
  onMarkIssued: (entry: OrderListEntry) => void;
  onToggleFollowUp: (id: string, on: boolean) => void;
  onUnorder: (entry: OrderListEntry) => void;
  /** Seal the ticked awaiting lines onto a collection slip with this id (taken to stores before collection). */
  onGenerateCollectionSlip: (slipId: string, recordIds: string[]) => void;
  /** Seal every issued-but-unslipped line onto an issued slip with this id. */
  onGenerateIssuedSlip: (slipId: string) => void;
  /** Restamp one slip's date/time onto every line carrying it (owner adjustment after generation). */
  onAdjustSlipDate: (kind: 'collection' | 'issued', recordIds: string[], whenIso: string) => void;
  /** Archive a finished slip (every line issued) off the active list; it stays printable from the archive. */
  onArchiveSlip: (kind: 'collection' | 'issued', recordIds: string[]) => void;
  /** Bring an archived slip back onto the active Slips list. */
  onUnarchiveSlip: (kind: 'collection' | 'issued', recordIds: string[]) => void;
  onGoToOrder: () => void;
}) {
  const confirm = useConfirm();
  const { awaiting, pool, collectionSlips, issuedSlips, archivedCollectionSlips, archivedIssuedSlips } = useMemo(() => orderStages(entries), [entries]);
  const [showArchived, setShowArchived] = useState(false);
  const awaitingGroups = useMemo(() => byPerson(awaiting, sections), [awaiting, sections]);
  const poolGroups = useMemo(() => byPerson(pool, sections), [pool, sections]);
  const [openDoc, setOpenDoc] = useState<OpenDoc>(null);
  const openEntries = !openDoc ? null : openDoc.kind === 'collection'
    ? [...collectionSlips, ...archivedCollectionSlips].find(s => s.slipId === openDoc.id)?.entries ?? null
    : [...issuedSlips, ...archivedIssuedSlips].find(s => s.slipId === openDoc.id)?.entries ?? null;
  const openWhen = !openDoc ? null : openDoc.kind === 'collection'
    ? [...collectionSlips, ...archivedCollectionSlips].find(s => s.slipId === openDoc.id)?.slippedAt ?? null
    : [...issuedSlips, ...archivedIssuedSlips].find(s => s.slipId === openDoc.id)?.slippedAt ?? null;
  const openSlips = collectionSlips.filter(s => !s.complete);
  const doneSlips = collectionSlips.filter(s => s.complete);
  const [adjusting, setAdjusting] = useState<SlipDateTarget | null>(null);
  const openAdjust = (kind: 'collection' | 'issued', slipId: string, when: string | null, recordIds: string[]) => { setOpenDoc(null); setAdjusting({ kind, slipId, when, recordIds }); };

  // The items for this stores trip: ticked by hand, so one slip carries one trip — not everything ordered.
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const selectedEntries = useMemo(() => awaiting.filter(e => selectedIds.has(e.record_id)), [awaiting, selectedIds]);
  const toggleSelected = (recordId: string, on: boolean) => setSelectedIds(prev => {
    const next = new Set(prev);
    if (on) next.add(recordId); else next.delete(recordId);
    return next;
  });

  const generateCollection = async () => {
    if (selectedEntries.length === 0) return;
    const slipId = slipIdFor(entries);
    if (!await confirm({ title: `Generate collection slip ${slipId}?`, message: `${qtyOf(selectedEntries)} ordered ${itemsWord(qtyOf(selectedEntries))} for ${peopleCount(selectedEntries)} ${peopleWord(peopleCount(selectedEntries))} move${qtyOf(selectedEntries) === 1 ? 's' : ''} onto this slip, ready to take to stores. Items stay on the slip until issued; everything else stays waiting here.`, confirmLabel: 'Generate slip' })) return;
    onGenerateCollectionSlip(slipId, selectedEntries.map(e => e.record_id));
    setSelectedIds(new Set());
    setOpenDoc({ kind: 'collection', id: slipId });
  };
  const generateIssued = async () => {
    if (pool.length === 0) return;
    const slipId = issuedSlipIdFor(entries);
    if (!await confirm({ title: `Generate issued slip ${slipId}?`, message: `${qtyOf(pool)} issued ${itemsWord(qtyOf(pool))} for ${peopleCount(pool)} ${peopleWord(peopleCount(pool))} move${qtyOf(pool) === 1 ? 's' : ''} onto this issued slip. It stays available to print or download any time.`, confirmLabel: 'Generate issued slip' })) return;
    onGenerateIssuedSlip(slipId);
    setOpenDoc({ kind: 'issued', id: slipId });
  };
  const archiveSlip = async (kind: 'collection' | 'issued', slipId: string, slipEntries: OrderListEntry[]) => {
    if (!await confirm({ title: `Archive slip ${slipId}?`, message: `This ${kind} slip is fully issued, so it can leave the active list: ${qtyOf(slipEntries)} ${itemsWord(qtyOf(slipEntries))} for ${peopleCount(slipEntries)} ${peopleWord(peopleCount(slipEntries))} move${qtyOf(slipEntries) === 1 ? 's' : ''} behind the Archived slips toggle. It stays printable there, and unarchiving brings it back.`, confirmLabel: 'Archive slip' })) return;
    onArchiveSlip(kind, slipEntries.map(e => e.record_id));
  };

  if (awaiting.length === 0 && pool.length === 0 && collectionSlips.length === 0 && issuedSlips.length === 0 && archivedCollectionSlips.length === 0 && archivedIssuedSlips.length === 0) {
    return <EmptyState icon="cart" title="Nothing ordered yet" description="Mark lines ordered on the To order tab once they are actually placed. They appear here: generate a collection slip, take it to stores, then issue the items when they are found." action={<Button icon="cart" onClick={onGoToOrder}>Go to To order</Button>} />;
  }

  const issueButton = (e: OrderListEntry) => e.kind === 'free'
    ? <Button size="sm" icon="check" onClick={() => onMarkIssued(e)}>Mark issued</Button>
    : <ZoomLink zoomId="ppe:new" inline><Button size="sm" icon="plus" onClick={() => onIssue(e)}>Issue</Button></ZoomLink>;

  return (
    <div className="flex flex-col gap-4">
      <Notice tone="info" title="Ordered items" collapsible summary={<>{countsLabel(awaiting)} waiting for a collection slip · {qtyOf(pool)} issued {itemsWord(qtyOf(pool))} waiting for the issued slip</>}>
        Tick the items for this stores trip, then generate their slip and take it to stores; issue each item only once it is found there.
      </Notice>

      {awaiting.length > 0 && (
        <section aria-labelledby="await-h" className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="await-h" className="font-display text-title font-semibold text-ink">Ordered, waiting for collection <span className="font-sans text-body-sm font-normal text-ink-muted">{countsLabel(awaiting)}{selectedEntries.length > 0 ? ` · ${selectedEntries.length} selected` : ''}</span></h2>
            <span className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set(awaiting.map(e => e.record_id)))}>Select all</Button>
              {selectedEntries.length > 0 && <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>Clear</Button>}
              <DownloadButton data={slipRows(awaiting)} columns={SLIP_DOWNLOAD_COLUMNS} filename={exportFilename('PPE_Ordered_Awaiting_Collection')} title="PPE Ordered — awaiting collection" subtitle={`${qtyOf(awaiting)} items`} />
              <Button icon="file-text" disabled={selectedEntries.length === 0} onClick={() => void generateCollection()}>Generate collection slip</Button>
            </span>
          </div>
          {selectedEntries.length === 0 && <p className="font-sans text-caption text-ink-muted">Tick the items going to stores on this trip — the slip carries only those.</p>}
          <ul className="flex flex-col gap-3" aria-label="Ordered items awaiting collection">
            {awaitingGroups.map(g => (
              <li key={g.key}>
                <h3 className="font-sans text-body-sm font-semibold text-ink">{g.name} <span className="font-normal text-ink-muted">{formatMineNumber(g.employeeId)}{g.section && g.section !== 'Unassigned' ? ` · ${g.section}` : ''}</span></h3>
                <ul className="flex flex-col divide-y divide-line-subtle">
                  {g.lines.map(e => (
                    <li key={e.record_id} className="flex flex-wrap items-center gap-x-3 py-1.5 font-sans text-body-sm">
                      <Checkbox aria-label={`Select ${itemLabel(e)} for ${g.name}`} checked={selectedIds.has(e.record_id)} onChange={ev => toggleSelected(e.record_id, ev.target.checked)} />
                      <span className="min-w-0 flex-1 text-ink">{itemLabel(e)}</span>
                      <span className="shrink-0 text-caption text-ink-muted">Ordered {fmtDate(e.ordered_at || '')}</span>
                      {e.kind !== 'free' && <FollowUpToggle entry={e} onToggle={onToggleFollowUp} />}<Button size="sm" variant="ghost" icon="undo" onClick={() => onUnorder(e)}>Back to To order</Button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {openSlips.map(slip => (
        <section key={slip.slipId} aria-label={`Collection slip ${slip.slipId}`} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-title font-semibold text-ink">Collection slip {slip.slipId} <span className="font-sans text-body-sm font-normal text-ink-muted">{slip.slippedAt ? fmtDateTime(slip.slippedAt) : ''} · {countsLabel(slip.entries)} · {slip.issuedCount} of {slip.entries.length} issued</span></h2>
            <span className="flex items-center gap-2">
              <Button size="sm" variant="ghost" icon="calendar" onClick={() => openAdjust('collection', slip.slipId, slip.slippedAt, slip.entries.map(e => e.record_id))}>Adjust date</Button>
              <Button size="sm" variant="ghost" icon="file-text" onClick={() => setOpenDoc({ kind: 'collection', id: slip.slipId })}>View slip</Button>
            </span>
          </div>
          <ul className="flex flex-col gap-3">
            {byPerson(slip.entries, sections).map(g => (
              <li key={g.key}>
                <h3 className="font-sans text-body-sm font-semibold text-ink">{g.name} <span className="font-normal text-ink-muted">{formatMineNumber(g.employeeId)}</span></h3>
                <ul className="flex flex-col divide-y divide-line-subtle">
                  {g.lines.map(e => (
                    <li key={e.record_id} className="flex flex-wrap items-center gap-x-3 py-1.5 font-sans text-body-sm">
                      <span className={`min-w-0 flex-1 ${e.issued_at ? 'text-ink-muted' : 'text-ink'}`}>{itemLabel(e)}{e.issued_at ? <span className="text-caption"> · Issued {fmtDate(e.issued_at)}</span> : null}</span>
                      {!e.issued_at && <>{e.kind !== 'free' && <FollowUpToggle entry={e} onToggle={onToggleFollowUp} />}{issueButton(e)}</>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {pool.length > 0 && (
        <section aria-labelledby="pool-h" className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="pool-h" className="font-display text-title font-semibold text-ink">Issued, waiting for the issued slip <span className="font-sans text-body-sm font-normal text-ink-muted">{countsLabel(pool)}</span></h2>
            <Button icon="file-text" onClick={() => void generateIssued()}>Generate issued slip</Button>
          </div>
          <ul className="flex flex-col gap-3" aria-label="Issued items awaiting the issued slip">
            {poolGroups.map(g => (
              <li key={g.key}>
                <h3 className="font-sans text-body-sm font-semibold text-ink">{g.name} <span className="font-normal text-ink-muted">{formatMineNumber(g.employeeId)}</span></h3>
                <ul className="flex flex-col divide-y divide-line-subtle">
                  {g.lines.map(e => <li key={e.record_id} className="flex flex-wrap items-baseline gap-x-3 py-1.5 font-sans text-body-sm"><span className="text-ink">{itemLabel(e)}</span><span className="min-w-0 flex-1 text-right text-caption text-ink-muted">Issued {fmtDate(e.issued_at || '')}</span></li>)}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(doneSlips.length > 0 || issuedSlips.length > 0) && (
        <section aria-labelledby="slips-h" className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card">
          <h2 id="slips-h" className="font-display text-title font-semibold text-ink">Slips</h2>
          <ul className="flex flex-col divide-y divide-line-subtle" aria-label="Generated slips">
            {doneSlips.map(s => (
              <li key={`c-${s.slipId}`} className="flex flex-wrap items-center gap-x-3 py-2 font-sans text-body-sm">
                <span className="font-semibold text-ink">{s.slipId}</span><span className="text-ink-muted">Collection · {s.slippedAt ? fmtDateTime(s.slippedAt) : ''} · {countsLabel(s.entries)} · fully issued</span>
                <span className="min-w-0 flex-1" /><Button size="sm" variant="ghost" icon="calendar" onClick={() => openAdjust('collection', s.slipId, s.slippedAt, s.entries.map(e => e.record_id))}>Adjust date</Button><Button size="sm" variant="ghost" icon="file-text" onClick={() => setOpenDoc({ kind: 'collection', id: s.slipId })}>View slip</Button><Button size="sm" variant="ghost" icon="archive" onClick={() => void archiveSlip('collection', s.slipId, s.entries)}>Archive</Button>
              </li>
            ))}
            {issuedSlips.map(s => (
              <li key={`i-${s.slipId}`} className="flex flex-wrap items-center gap-x-3 py-2 font-sans text-body-sm">
                <span className="font-semibold text-ink">{s.slipId}</span><span className="text-ink-muted">Issued · {s.slippedAt ? fmtDateTime(s.slippedAt) : ''} · {countsLabel(s.entries)}</span>
                <span className="min-w-0 flex-1" /><Button size="sm" variant="ghost" icon="calendar" onClick={() => openAdjust('issued', s.slipId, s.slippedAt, s.entries.map(e => e.record_id))}>Adjust date</Button><Button size="sm" variant="ghost" icon="file-text" onClick={() => setOpenDoc({ kind: 'issued', id: s.slipId })}>View slip</Button><Button size="sm" variant="ghost" icon="archive" onClick={() => void archiveSlip('issued', s.slipId, s.entries)}>Archive</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(archivedCollectionSlips.length > 0 || archivedIssuedSlips.length > 0) && (
        <section aria-labelledby="archived-slips-h" className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="archived-slips-h" className="font-display text-title font-semibold text-ink">Archived slips <span className="font-sans text-body-sm font-normal text-ink-muted">{archivedCollectionSlips.length + archivedIssuedSlips.length} {(archivedCollectionSlips.length + archivedIssuedSlips.length) === 1 ? 'slip' : 'slips'}</span></h2>
            <Button size="sm" variant="ghost" icon="archive" aria-pressed={showArchived} onClick={() => setShowArchived(v => !v)}>{showArchived ? 'Hide archived slips' : 'Show archived slips'}</Button>
          </div>
          {showArchived && (
            <ul className="flex flex-col divide-y divide-line-subtle" aria-label="Archived slips">
              {archivedCollectionSlips.map(s => (
                <li key={`ac-${s.slipId}`} className="flex flex-wrap items-center gap-x-3 py-2 font-sans text-body-sm">
                  <span className="font-semibold text-ink">{s.slipId}</span><span className="text-ink-muted">Collection · {s.slippedAt ? fmtDateTime(s.slippedAt) : ''} · {countsLabel(s.entries)} · fully issued · archived</span>
                  <span className="min-w-0 flex-1" /><Button size="sm" variant="ghost" icon="file-text" onClick={() => setOpenDoc({ kind: 'collection', id: s.slipId })}>View slip</Button><Button size="sm" variant="ghost" icon="reset" onClick={() => onUnarchiveSlip('collection', s.entries.map(e => e.record_id))}>Unarchive</Button>
                </li>
              ))}
              {archivedIssuedSlips.map(s => (
                <li key={`ai-${s.slipId}`} className="flex flex-wrap items-center gap-x-3 py-2 font-sans text-body-sm">
                  <span className="font-semibold text-ink">{s.slipId}</span><span className="text-ink-muted">Issued · {s.slippedAt ? fmtDateTime(s.slippedAt) : ''} · {countsLabel(s.entries)} · archived</span>
                  <span className="min-w-0 flex-1" /><Button size="sm" variant="ghost" icon="file-text" onClick={() => setOpenDoc({ kind: 'issued', id: s.slipId })}>View slip</Button><Button size="sm" variant="ghost" icon="reset" onClick={() => onUnarchiveSlip('issued', s.entries.map(e => e.record_id))}>Unarchive</Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <SlipDialog
        title={openDoc ? `${openDoc.kind === 'collection' ? 'Collection slip' : 'Issued slip'} ${openDoc.id}` : ''}
        description={openDoc?.kind === 'collection' ? 'Take this slip to stores to collect the items below.' : openDoc ? 'Receipt of items issued to their people.' : undefined}
        kind={openDoc?.kind ?? 'collection'} when={openWhen}
        entries={openEntries} sections={sections} onClose={() => setOpenDoc(null)}
        onAdjustDate={openDoc && openEntries ? () => openAdjust(openDoc.kind, openDoc.id, openWhen, openEntries.map(e => e.record_id)) : undefined}
      />
      {adjusting && (
        <SlipDateDialog key={`${adjusting.kind}:${adjusting.slipId}`} target={adjusting} onClose={() => setAdjusting(null)} onSave={onAdjustSlipDate} />
      )}
    </div>
  );
}

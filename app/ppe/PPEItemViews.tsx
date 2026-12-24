// app/ppe/PPEItemViews.tsx — what one person holds, and one item in full. Each item says where it stands against its expiry in words and
// offers its actions in a menu: view, edit, mark not required (or active again), archive (or restore), add to the order list, delete.
'use client';

import Link from 'next/link';
import { Button, Dialog, EmptyState, Icon, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, StatusBadge, Fact, FactList, DetailActions, ZoomLink } from '@/components/ui-system';
import { fmtDate } from '@/components/shared/utils';
import { formatMineNumber } from '@/lib/registerMatch';
import { normalizeSection } from '@/lib/sections';
import { STANDING_LABEL, standing, trailingBonusCount, type Standing } from './ppeLogic';
import { conditionMeta, statusMeta, typeName } from './ppeMeta';
import type { EmployeeWithPPE, PPEIssueHistoryEntry, PPERecord } from './types';
import type { PPECorrectionTarget } from './PPECorrectionDialog';

/** Asks the page to open the correction dialog for the current issue or one earlier history issue. */
export type CorrectIssueHandler = (r: PPERecord, target: PPECorrectionTarget) => void;

export interface ItemActions { onView: (r: PPERecord) => void; onEdit: (r: PPERecord) => void; onDelete: (r: PPERecord) => void; onToggleNotRequired: (r: PPERecord) => void; onToggleArchive: (r: PPERecord) => void; onOrder?: (r: PPERecord) => void; ordered?: (r: PPERecord) => boolean }
const STANDING_TONE = { overdue: 'danger', soon: 'warning', ok: 'success', none: 'neutral' } as const;

export function StandingBadge({ r }: { r: PPERecord }) {
  const s: Standing = standing(r);
  const st = statusMeta(r.status);
  return s === 'none' || !STANDING_LABEL[s] ? <StatusBadge tone={st.tone}>{st.label}</StatusBadge> : <StatusBadge tone={STANDING_TONE[s]}>{STANDING_LABEL[s]}</StatusBadge>;
}

/** Marks an issue that replaced an item which failed before its expiry; nothing for an ordinary issue. */
export function PrematureBadge({ r }: { r: PPERecord }) {
  return r.premature_failure === true ? <StatusBadge tone="warning">Premature failure</StatusBadge> : null;
}

/** Marks extra (bonus) issues recorded since the anchor issue; they never moved the next due date. */
export function BonusBadge({ r }: { r: PPERecord }) {
  const n = trailingBonusCount(r);
  return n > 0 ? <StatusBadge tone="info">{n === 1 ? 'Bonus issue · due unchanged' : `Bonus issues ×${n} · due unchanged`}</StatusBadge> : null;
}

export function ItemMenu({ r, a }: { r: PPERecord; a: ItemActions }) {
  const due = r.status === 'active' && (standing(r) === 'overdue' || standing(r) === 'soon');
  return (
    <span className="flex items-center gap-1">
      <IconButton icon="edit" size="sm" variant="ghost" label={`Edit ${r.item_name || typeName(r.ppe_type)}, ${r.employee_name}`} onClick={() => a.onEdit(r)} />
    <Menu>
      <MenuTrigger asChild><IconButton icon="more-vertical" size="sm" variant="ghost" label={`More actions for ${r.item_name || typeName(r.ppe_type)}, ${r.employee_name}`} /></MenuTrigger>
      <MenuContent>
        <MenuItem icon="eye" onSelect={() => a.onView(r)}>View details</MenuItem>
        <MenuItem icon={r.status === 'not_required' ? 'undo' : 'close'} onSelect={() => a.onToggleNotRequired(r)}>{r.status === 'not_required' ? 'Mark active again' : 'Mark not required'}</MenuItem>
        <MenuItem icon={r.status === 'archived' ? 'undo' : 'archive'} onSelect={() => a.onToggleArchive(r)}>{r.status === 'archived' ? 'Restore to active' : 'Archive'}</MenuItem>
        {due && a.onOrder && <MenuItem icon="cart" disabled={a.ordered?.(r)} onSelect={() => a.onOrder?.(r)}>{a.ordered?.(r) ? 'Already on the order list' : 'Add to the order list'}</MenuItem>}
        <MenuSeparator />
        <MenuItem icon="delete" onSelect={() => a.onDelete(r)}>Delete</MenuItem>
      </MenuContent>
    </Menu>
    </span>
  );
}

/** Earlier issues inside one continuing record, newest first, with the details each issue was issued with.
 * `onCorrect` (managers only, supplied by the page) opens the correction dialog for one entry; the entry is
 * addressed by its stored index (oldest first), not its display position. */
function EarlierIssueList({ history, ppeType, label, onCorrect }: { history: PPEIssueHistoryEntry[]; ppeType: string; label: string; onCorrect?: (storedIndex: number, entry: PPEIssueHistoryEntry) => void }) {
  const entries = [...history].reverse();
  return (
    <ul className="mt-1 flex flex-col gap-1" aria-label={label}>
      {entries.map((h, i) => (
        <li key={i} className="flex items-start gap-2 rounded-control border border-line-subtle bg-surface px-2.5 py-1.5">
          <div className="min-w-0 flex-1">
            <p className="font-sans text-caption text-ink-muted tabular">{h.issue_date ? fmtDate(h.issue_date) : 'Date not recorded'} — {h.item_name || typeName(ppeType)}{h.size ? `, size ${h.size}` : ''}{h.bonus_issue === true ? ', bonus issue — next due unchanged' : h.expiry_date ? `, expired ${fmtDate(h.expiry_date)}` : ', no expiry'}{h.issued_by ? `, issued by ${h.issued_by}` : ''}{h.condition ? `, ${conditionMeta(h.condition).label}` : ''}{h.premature_failure === true ? ', premature failure' : ''}</p>
            {h.notes && <p className="font-sans text-caption text-ink-muted [overflow-wrap:anywhere]">Notes: {h.notes}</p>}
            {h.failure_reason && <p className="font-sans text-caption text-ink-muted [overflow-wrap:anywhere]">What failed: {h.failure_reason}</p>}
          </div>
          {onCorrect && <Button size="sm" variant="ghost" onClick={() => onCorrect(history.length - 1 - i, h)}>Correct</Button>}
        </li>
      ))}
    </ul>
  );
}

export function EmployeePPEDetail({ employee, onClose, onIssue, actions, readOnly = false, personnelHref, onArchiveAll, onCorrectIssue }: { employee: EmployeeWithPPE | null; onClose: () => void; onIssue: (e: EmployeeWithPPE) => void; actions: ItemActions; readOnly?: boolean; personnelHref?: string; onArchiveAll?: (e: EmployeeWithPPE) => void; onCorrectIssue?: CorrectIssueHandler }) {
  const e = employee;
  // One continuing record per item, newest issue first; standing badges still flag what is overdue or due soon.
  const items = e ? [...e.records].sort((a, b) => (b.issue_date ?? '').localeCompare(a.issue_date ?? '') || (a.expiry_date ?? '9999').localeCompare(b.expiry_date ?? '9999')) : [];
  const archivable = items.filter(r => r.status !== 'archived').length;
  const personnelLink = personnelHref ? <Button asChild variant="secondary" icon="employees"><Link href={personnelHref}>View personnel profile</Link></Button> : null;
  return (
    <Dialog placement="right"
      open={!!e} onOpenChange={o => { if (!o) onClose(); }} size="lg" zoomId={e ? `ppe:holder:${e.employee_id}` : undefined} title={e?.employee_name ?? 'Employee'} description={e ? [formatMineNumber(e.employee_id), e.position, e.section ? normalizeSection(e.section) : ''].filter(Boolean).join(', ') : undefined}
      footer={e && (readOnly ? (<DetailActions onClose={onClose}>{personnelLink}</DetailActions>) : (<DetailActions onClose={onClose}>{personnelLink}<ZoomLink zoomId="ppe:new" inline><Button variant="primary" icon="plus" onClick={() => onIssue(e)}>Issue PPE</Button></ZoomLink></DetailActions>))}
    >
      {e && (
        <>
        {readOnly && <p className="mb-2 font-sans text-caption text-ink-muted">Archived — kept for history. Un-archive this person on the Employees page to act on these records.</p>}
        {items.length === 0 ? <EmptyState icon="ppe" title="No PPE issued yet" description={`${e.employee_name} has nothing on record. Issue PPE to get started.`} /> : (<>
          <p className="mb-2 font-sans text-caption text-ink-muted">Items held — newest issue first. {items.length} {items.length === 1 ? 'item' : 'items'} on record; earlier issues open inside each item.</p>
          <ul className="flex flex-col gap-2" aria-label={`PPE held by ${e.employee_name}`}>
          {items.map(r => (
            <li key={r.id} className="flex items-center gap-3 rounded-control border border-line bg-surface-subtle px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-sans text-label font-medium text-ink [overflow-wrap:anywhere]">{typeName(r.ppe_type)}{r.size && <span className="font-normal text-ink-muted">, size {r.size}</span>}</p>
                <p className="font-sans text-caption text-ink-muted tabular">{r.item_name}{r.item_name && ', '}issued {fmtDate(r.issue_date)}{r.expiry_date ? `, expires ${fmtDate(r.expiry_date)}` : ', no expiry'}{r.issued_by ? `, issued by ${r.issued_by}` : ''}{r.condition ? `, ${conditionMeta(r.condition).label}` : ''}</p>
                {r.notes && <p className="font-sans text-caption text-ink-muted [overflow-wrap:anywhere]">Notes: {r.notes}</p>}
                {r.failure_reason && <p className="font-sans text-caption text-ink-muted [overflow-wrap:anywhere]">What failed: {r.failure_reason}</p>}
                {(r.issue_history?.length ?? 0) > 0 && (
                  <details className="mt-1">
                    <summary className="flex cursor-pointer list-none items-center gap-1 rounded-control font-sans text-caption font-medium text-action focus-ring [&::-webkit-details-marker]:hidden">
                      <Icon name="chevron-right" size="xs" className="shrink-0 transition-transform duration-[var(--mo-duration-base)] [details[open]_&]:rotate-90" />
                      Earlier issues ({r.issue_history!.length})
                    </summary>
                    <EarlierIssueList history={r.issue_history!} ppeType={r.ppe_type} label={`Earlier issues of ${r.item_name || typeName(r.ppe_type)} for ${r.employee_name}`} onCorrect={!readOnly && onCorrectIssue ? (index, entry) => onCorrectIssue(r, { kind: 'history', index, entry }) : undefined} />
                  </details>
                )}
              </div>
              <PrematureBadge r={r} />
              <BonusBadge r={r} />
              <StandingBadge r={r} />
              {readOnly ? <ZoomLink zoomId={`ppe:item:${r.id}`} inline><IconButton icon="eye" size="sm" variant="ghost" label={`View details for ${r.item_name || typeName(r.ppe_type)}, ${r.employee_name}`} onClick={() => actions.onView(r)} /></ZoomLink> : <ItemMenu r={r} a={actions} />}
            </li>
          ))}
          </ul>
          {!readOnly && onArchiveAll && archivable > 0 && (
            <div className="mt-3 flex justify-end">
              <Button variant="ghost" icon="archive" onClick={() => onArchiveAll(e)}>Archive all items</Button>
            </div>
          )}
        </>)}
        </>
      )}
    </Dialog>
  );
}

export function PPEItemDetail({ item: r, onClose, onEdit, readOnly = false, onCorrectIssue }: { item: PPERecord | null; onClose: () => void; onEdit: (r: PPERecord) => void; readOnly?: boolean; onCorrectIssue?: CorrectIssueHandler }) {
  const cond = r ? conditionMeta(r.condition) : null;
  const earlierIssues = r?.issue_history ?? [];
  return (
    <Dialog placement="right" open={!!r} onOpenChange={o => { if (!o) onClose(); }} size="md" zoomId={r ? `ppe:item:${r.id}` : undefined} title={r ? typeName(r.ppe_type) : 'PPE item'} description={r ? `${r.employee_name}, ${r.employee_id}` : undefined}
      footer={r && (<DetailActions onClose={onClose} onEdit={readOnly ? undefined : () => onEdit(r)}>{!readOnly && onCorrectIssue && <Button onClick={() => onCorrectIssue(r, { kind: 'current' })}>Correct date</Button>}</DetailActions>)}>
      {r && cond && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2"><StandingBadge r={r} /><StatusBadge tone={cond.tone}>{cond.label}</StatusBadge><PrematureBadge r={r} /><BonusBadge r={r} /></div>
          <FactList>
            <Fact label="Item or brand">{r.item_name}</Fact><Fact label="Size">{r.size}</Fact>
            <Fact label="Issued">{fmtDate(r.issue_date)}</Fact><Fact label="Expires">{r.expiry_date ? fmtDate(r.expiry_date) : 'Does not expire'}</Fact>
            <Fact label="Position">{r.position}</Fact><Fact label="Section">{r.mine_section}</Fact>
            <Fact label="Issued by">{r.issued_by}</Fact><Fact label="Location">{r.location}</Fact>
            {r.premature_failure === true && <Fact label="What failed" wide>{r.failure_reason || 'Not recorded'}</Fact>}
            {r.notes && <Fact label="Notes" wide>{r.notes}</Fact>}
          </FactList>
          {earlierIssues.length > 0 && (
            <div>
              <p className="mb-1.5 font-sans text-label font-medium text-ink">Earlier issues — {r.employee_name}, {typeName(r.ppe_type)} ({earlierIssues.length} {earlierIssues.length === 1 ? 'issue' : 'issues'})</p>
              <EarlierIssueList history={earlierIssues} ppeType={r.ppe_type} label={`Earlier issues for ${r.employee_name}`} onCorrect={!readOnly && onCorrectIssue ? (index, entry) => onCorrectIssue(r, { kind: 'history', index, entry }) : undefined} />
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

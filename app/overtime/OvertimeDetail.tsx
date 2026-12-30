// app/overtime/OvertimeDetail.tsx — one overtime request in full: who, when, how long, why, the spares used, the
// signature chain, and the actions that apply to it (sign the next level or
// reject while it is pending, sign again once rejected, edit, delete).
'use client';

import { Drawer, BottomSheet, Button, StatusBadge, Fact, FactList, DetailActions, useMediaQuery, DESKTOP_QUERY } from '@/components/ui-system';
import { fmtDate, fmtDateTime, formatCurrency } from '@/components/shared/utils';
import { overtimeCostCentre } from './calcOvertime';
import { payoutMeta, planningMeta, statusMeta, typeMeta } from './overtimeMeta';
import { recordHours, timeSpan } from './overtimeLogic';
import { RecordHistory } from '@/components/shared/RecordHistory';
import { SignatureChain } from '@/components/shared/SignatureChain';
import { canReject, canSignNextLevel, signActionLabel } from '@/components/shared/signatureLevels';
import { useAuth } from '@/lib/auth-context';
import type { OTRecord } from './types';
import type { TakenLieuLeave } from './useOvertimeData';

export function OvertimeDetail({ record, takenLeave, onClose, onEdit, onDelete, onApprove, onReject, onTakeAsLeave, onCancelRequest, onCopy }: {
  record: OTRecord | null; takenLeave?: TakenLieuLeave | null; onClose: () => void; onEdit: (r: OTRecord) => void; onDelete: (r: OTRecord) => void; onApprove: (r: OTRecord) => void; onReject: (r: OTRecord) => void; onTakeAsLeave?: (r: OTRecord) => void; onCopy?: (r: OTRecord) => void; /** Withdraws a pending or approved request without deleting it: it stays in the history as cancelled and no longer counts. */ onCancelRequest?: (r: OTRecord) => void;
}) {
  const { signableLevels, profile } = useAuth();
  const r = record;
  const canSign = r ? canSignNextLevel(r, signableLevels) : false;
  const hours = r ? recordHours(r) : 0;
  const status = r ? statusMeta(r.status) : null;
  const type = r ? typeMeta(r.overtime_type) : null;
  const planning = r ? planningMeta(r.planning_status) : null;
  const payout = r ? payoutMeta(r.payout_method) : null;
  // Pilot (26 Dec 2026): phones get the bottom sheet (slide-up + drag-down
  // dismiss); desktop keeps the side drawer with its card zoom.
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const Sheet = desktop ? Drawer : BottomSheet;
  return (
    <Sheet
      open={!!r} onOpenChange={o => { if (!o) onClose(); }} zoomId={desktop && r ? `overtime:rec:${r.id}` : undefined}
      title={r ? `${r.employee_name}` : 'Overtime request'} description={r ? [r.employee_id, r.position].filter(Boolean).join(', ') : undefined}
      footer={r && (
        <DetailActions onDelete={() => onDelete(r)} onClose={onClose} onEdit={() => onEdit(r)}>
          {onCancelRequest && (r.status === 'pending' || r.status === 'approved') && <Button onClick={() => onCancelRequest(r)}>Cancel request</Button>}
          {onCopy && <Button icon="copy" onClick={() => onCopy(r)}>Copy for another employee</Button>}
          {r.status === 'pending' && <>{canReject(signableLevels, profile?.role) && <Button icon="close" onClick={() => onReject(r)}>Reject</Button>}{canSign && <Button variant="primary" icon="success" onClick={() => onApprove(r)}>{signActionLabel(r)}</Button>}</>}
          {r.status === 'rejected' && canSign && <Button variant="primary" icon="success" onClick={() => onApprove(r)}>{signActionLabel(r)}</Button>}
          {r.status === 'approved' && r.payout_method === 'lieu' && !takenLeave && r.employee_id && onTakeAsLeave && <Button variant="primary" icon="clock" onClick={() => onTakeAsLeave(r)}>Mark as leave taken</Button>}
        </DetailActions>
      )}
    >
      {r && status && type && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            <StatusBadge tone={type.tone}>{type.label}</StatusBadge>
            {planning && <StatusBadge tone={planning.tone}>{planning.label}</StatusBadge>}
            {payout && !takenLeave && <StatusBadge tone={payout.tone}>{payout.label}</StatusBadge>}
            {r.payout_method === 'lieu' && takenLeave && <StatusBadge tone="success">Leave taken {fmtDate(takenLeave.start_date)}{takenLeave.end_date !== takenLeave.start_date ? ` → ${fmtDate(takenLeave.end_date)}` : ''}</StatusBadge>}
          </div>
          {r.status === 'approved' && r.payout_method === 'lieu' && !takenLeave && !r.employee_id &&
            <p className="text-body-sm text-ink-muted">Add the employee’s mine number in Personnel before recording leave in lieu.</p>}
          <FactList layout="rows">
            <Fact label="Date">{fmtDate(r.date)}</Fact>
            <Fact label="Time">{timeSpan(r)}</Fact>
            <Fact label="Duration">{hours > 0 ? `${hours.toFixed(1)} hours` : ''}</Fact>
            <Fact label="Cost centre">{overtimeCostCentre(r)}</Fact>
            <Fact label="Department">{r.department}</Fact>
            <Fact label="Contact">{r.contact_number}</Fact>
            <Fact label="Applied">{r.created_at ? fmtDate(r.created_at) : ''}</Fact>
            {r.approved_by && <Fact label="Approved by">{r.approved_by}{r.approved_at ? `, ${fmtDateTime(r.approved_at)}` : ''}</Fact>}
            {r.rejected_by && <Fact label="Rejected by">{r.rejected_by}{r.rejected_at ? `, ${fmtDateTime(r.rejected_at)}` : ''}</Fact>}
            <Fact label="Notes" wide>{r.notes ?? ''}</Fact>
          </FactList>
          <SignatureChain record={r} />
          <div className="rounded-control bg-surface-subtle p-3"><p className="font-sans text-caption text-ink-muted">Reason</p><p className="mt-1 whitespace-pre-wrap font-sans text-body text-ink [overflow-wrap:anywhere]">{r.reason || 'No reason given'}</p></div>
          <RecordHistory table="overtime" recordId={r.id} />
          {!!r.spares_used?.length && (
            <div className="rounded-control bg-surface-subtle p-3">
              <p className="mb-1.5 font-sans text-caption text-ink-muted">Spares used</p>
              <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto overscroll-contain pr-1">
                {r.spares_used.map((s, i) => (
                  <li key={i} className="flex justify-between gap-3 font-sans text-body-sm"><span className="[overflow-wrap:anywhere]">{s.name}{s.part_number && ` (${s.part_number})`}, {s.quantity} × {formatCurrency(s.unit_price || 0)}</span><span className="font-semibold tabular">{formatCurrency(s.total_cost || 0)}</span></li>
                ))}
              </ul>
            </div>
          )}

        </div>
      )}
    </Sheet>
  );
}

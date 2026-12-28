// app/leaves/LeaveDetails.tsx — one leave request in full, with the status actions. Signing the next signature
// level (Foreman → Section Head → HOD) or rejecting needs a signature (ApprovalGate; who may sign each level is
// the server's designation call); setting a request back to pending asks first, because it undoes a decision.
'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Drawer, BottomSheet, Button, Menu, MenuContent, MenuItem, MenuTrigger, StatusBadge, Fact, FactList, FactSection, DetailActions, useMediaQuery, DESKTOP_QUERY } from '@/components/ui-system';
import { ApprovalGate } from '@/components/shared/ApprovalGate';
import { SignatureChain } from '@/components/shared/SignatureChain';
import { SIGNATURE_LEVEL_NAMES, canSignNextLevel, nextSignatureLevel, signActionLabel } from '@/components/shared/signatureLevels';
import { useAuth } from '@/lib/auth-context';
import { fmtDate, fmtDateTime } from '@/components/shared/utils';
import { typeOf } from './leaveTypes';
import { daysText, statusMeta } from './leaveMeta';
import { RecordHistory } from '@/components/shared/RecordHistory';
import { printTable } from '@/app/documents/viewer/printing';
import type { Leave } from './types';

export function LeaveDetails({ leave, onClose, onEdit, onDelete, onStatus, initialAction }: {
  leave: Leave | null; onClose: () => void; onEdit: (l: Leave) => void; onDelete: (l: Leave) => void;
  /** Throws to say why a change was refused. The drawn signature rides along on a signing. */
  onStatus: (l: Leave, status: Leave['status'], approvalSignature?: string) => Promise<void>;
  /** Deep-link entry: open the approve/reject gate once for the given leave. */
  initialAction?: 'approved' | 'rejected' | null;
}) {
  const { signableLevels } = useAuth();
  const [pending, setPending] = useState<'approved' | 'rejected' | null>(null);
  // Deep-link entry, one shot per leave: adjusted during render (the
  // documented pattern for state derived from props), so closing the gate
  // never reopens it while the same leave is showing.
  const [actedFor, setActedFor] = useState<string | null>(null);
  if (leave && initialAction && actedFor !== leave.id) {
    setActedFor(leave.id);
    setPending(initialAction);
  }
  const type = leave ? typeOf(leave.leave_type) : null;
  const meta = leave ? statusMeta(leave.status) : null;
  // Phones get the bottom sheet (slide-up + drag-down dismiss); desktop
  // keeps the side drawer with its card zoom — same pilot as overtime.
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const Sheet = desktop ? Drawer : BottomSheet;

  return (
    <>
      <Sheet
        open={!!leave} onOpenChange={o => { if (!o) onClose(); }}
        title={leave ? `Leave request #${leave.id}` : 'Leave request'} description={leave ? `${leave.employee_name}, ${type?.name}` : undefined} zoomId={desktop && leave ? `leaves:rec:${leave.id}` : undefined}
        footer={leave && (
          <DetailActions onDelete={() => onDelete(leave)} onEdit={() => onEdit(leave)}>
            <Button variant="secondary" icon="print" onClick={() => {
              const sig = (n: 1 | 2 | 3) => { const by = leave[`sig_level_${n}_by` as keyof Leave] as string | null | undefined; const at = leave[`sig_level_${n}_at` as keyof Leave] as string | null | undefined; return by ? `${by}${at ? `, ${fmtDateTime(at)}` : ''}` : '________________________'; };
              void printTable([
                ['Field', 'Detail'],
                ['Name', leave.employee_name], ['Employee ID', leave.employee_id], ['Position', leave.position], ['Department', leave.department ?? ''],
                ['Leave type', type?.name ?? leave.leave_type], ['Start date', fmtDate(leave.start_date)], ['End date', fmtDate(leave.end_date)],
                ['Duration', daysText(leave.total_days)], ['Status', leave.status], ['Reason', leave.reason || ''],
                ['Foreman signature', sig(1)], ['Section Head signature', sig(2)], ['HOD signature', sig(3)],
              ], `Leave request #${leave.id}`, `${leave.employee_name} · printed from MyOffice Leaves`);
            }}>Print</Button>
            <Menu>
              <MenuTrigger asChild><Button variant="primary" iconAfter="chevron-down">Update status</Button></MenuTrigger>
              <MenuContent>
                {leave.status !== 'approved' && canSignNextLevel(leave, signableLevels) && <MenuItem icon="success" onSelect={() => setPending('approved')}>{signActionLabel(leave)}</MenuItem>}
                {leave.status !== 'rejected' && <MenuItem icon="close" tone="danger" onSelect={() => setPending('rejected')}>Reject</MenuItem>}
                {leave.status !== 'pending' && <MenuItem icon="undo" onSelect={() => { void onStatus(leave, 'pending').catch(e => toast.error(e instanceof Error ? e.message : 'The request could not be set back to pending.')); }}>Mark pending</MenuItem>}
              </MenuContent>
            </Menu>
          </DetailActions>
        )}
      >
        {leave && meta && type && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap gap-2"><StatusBadge tone={meta.tone} icon={meta.icon}>{meta.label}</StatusBadge><StatusBadge tone={type.tone} icon={type.icon}>{type.shortName}</StatusBadge></div>
            <FactSection title="Employee">
              <FactList layout="rows">
                <Fact label="Name">{leave.employee_name}</Fact><Fact label="Employee ID">{leave.employee_id}</Fact><Fact label="Position">{leave.position}</Fact>
                <Fact label="Department">{leave.department}</Fact><Fact label="Contact">{leave.contact_number}</Fact>
                {leave.emergency_contact && <Fact label="Emergency contact">{leave.emergency_contact}</Fact>}
              </FactList>
            </FactSection>
            <FactSection title="Leave">
              <FactList layout="rows">
                <Fact label="Type">{type.name}</Fact><Fact label="Start date">{fmtDate(leave.start_date)}</Fact><Fact label="End date">{fmtDate(leave.end_date)}</Fact>
                <Fact label="Duration" emphasis="headline"><span className="tabular">{daysText(leave.total_days)}</span></Fact>
                <Fact label="Day count">{leave.exclude_weekends_holidays ? <span title="No weekends or holidays">Working days only</span> : 'Calendar days'}</Fact>
                <Fact label="Applied">{fmtDateTime(leave.applied_date)}</Fact>
                {leave.handover_to && <Fact label="Handover to">{leave.handover_to}</Fact>}
                {leave.approved_by && <Fact label="Approved by">{leave.approved_by}{leave.approved_at ? `, ${fmtDateTime(leave.approved_at)}` : ''}</Fact>}
                {leave.rejected_by && <Fact label="Rejected by">{leave.rejected_by}{leave.rejected_at ? `, ${fmtDateTime(leave.rejected_at)}` : ''}</Fact>}
              </FactList>
            </FactSection>
            <SignatureChain record={leave} />
            {leave.reason && <FactSection title="Reason"><p className="whitespace-pre-wrap rounded-control bg-surface-subtle p-3 font-sans text-body text-ink [overflow-wrap:anywhere]">{leave.reason}</p></FactSection>}
            <RecordHistory table="leaves" recordId={leave.id} />
          </div>
        )}
      </Sheet>
      {pending && leave && (() => {
        const nextLevel = pending === 'approved' ? nextSignatureLevel(leave) : null;
        return (
          <ApprovalGate
            title={pending === 'approved'
              ? (nextLevel === 3 || nextLevel === null ? 'Approve leave request' : `${SIGNATURE_LEVEL_NAMES[nextLevel]} signature`)
              : 'Reject leave request'}
            description={`${leave.employee_name}, ${type?.name}, ${daysText(leave.total_days)}`}
            actionLabel={pending === 'approved' ? signActionLabel(leave) : 'Sign and reject'}
            requiredRole={pending === 'approved' ? undefined : 'manager'} variant={pending === 'approved' ? 'approve' : 'reject'} preferSavedSignature={pending === 'approved'}
            onConfirm={async sig => { await onStatus(leave, pending, pending === 'approved' ? sig.dataUrl : undefined); setPending(null); }}
            onCancel={() => setPending(null)}
          />
        );
      })()}
    </>
  );
}

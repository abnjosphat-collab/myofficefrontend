// app/services/ServiceDetail.tsx — one job in full, in the right-side panel every register shares:
// its details, the six approvals (each saved on its own), and its attachments, stacked in job order.
'use client';

import { Dialog, Progress, StatusBadge, Fact, FactList, FactSection, DetailActions } from '@/components/ui-system';
import { fmtDate } from '@/components/shared/utils';
import { AttachmentsPanel } from './AttachmentsPanel';
import { PipelineEditor } from './PipelineEditor';
import { STAGE_COUNT } from './meta';
import { references, statusOf, type StageDraft } from './serviceLogic';
import type { StageKey } from './meta';
import type { ServiceRecord } from './types';

export function ServiceDetail({ record, who, onClose, onEdit, onDelete, onSaveStage }: {
  record: ServiceRecord | null; who: string; onClose: () => void; onEdit: (r: ServiceRecord) => void; onDelete: (r: ServiceRecord) => void; onSaveStage: (id: string, key: StageKey, d: StageDraft, signature?: string) => Promise<void>;
}) {
  const status = record ? statusOf(record) : null;
  return (
    <Dialog
      placement="right"
      open={!!record} onOpenChange={o => { if (!o) onClose(); }} size="lg" zoomId={record ? `services:rec:${record.id}` : undefined}
      title={record?.description || 'Service'} description={record ? [record.supplier, record.date && fmtDate(record.date)].filter(Boolean).join(', ') || undefined : undefined}
      footer={record && (<DetailActions onDelete={() => onDelete(record)} onClose={onClose} onEdit={() => onEdit(record)} editLabel="Edit details" />)}
    >
      {record && status && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            {record.category && <StatusBadge tone="info">{record.category}</StatusBadge>}
            {references(record).map(r => <StatusBadge key={r} tone="neutral">{r}</StatusBadge>)}
          </div>
          <Progress value={(status.done / STAGE_COUNT) * 100} label={`${status.done} of ${STAGE_COUNT} approvals complete`} />

          <FactSection title="Details">
            <FactList layout="rows">
              <Fact label="Supplier">{record.supplier}</Fact>
              <Fact label="Contact person">{record.contact_person}</Fact>
              <Fact label="Amount">{record.amount}</Fact>
            </FactList>
            {record.general_comments && <div className="mt-4 rounded-control bg-surface-subtle p-3"><p className="font-sans text-caption text-ink-muted">General comments</p><p className="mt-1 whitespace-pre-wrap font-sans text-body text-ink [overflow-wrap:anywhere]">{record.general_comments}</p></div>}
          </FactSection>

          <FactSection title="Approvals">
            <PipelineEditor record={record} who={who} onSave={(key, d, signature) => onSaveStage(record.id, key, d, signature)} />
          </FactSection>

          <FactSection title="Attachments">
            <AttachmentsPanel serviceId={record.id} />
          </FactSection>
        </div>
      )}
    </Dialog>
  );
}

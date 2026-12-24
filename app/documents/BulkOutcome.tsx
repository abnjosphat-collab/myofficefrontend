// app/documents/BulkOutcome.tsx — what a bulk action did to each file. A batch that
// partly fails shows every failure with the server's own reason, by file name;
// the toast stays the headline, this dialog is the record. Nothing is swallowed.
'use client';

import { Button, Dialog, Icon } from '@/components/ui-system';
import { toBulkOutcomes } from './documentLogic';
import type { BulkResult } from './types';

export interface BulkOutcome { title: string; result: BulkResult }

export function BulkOutcomeDialog({ outcome, names, onClose }: {
  outcome: BulkOutcome | null; names: Readonly<Record<string, string>>; onClose: () => void;
}) {
  if (!outcome) return null;
  const items = toBulkOutcomes(outcome.result, id => names[id]);
  const done = items.filter(i => i.ok);
  const failed = items.filter(i => !i.ok);
  return (
    <Dialog
      open onOpenChange={open => { if (!open) onClose(); }} size="md"
      title={`${outcome.title}: ${done.length} of ${items.length} went through`}
      description="Each file that did not go through is listed below with the reason, in the server's own words."
      footer={<Button variant="primary" onClick={onClose}>Got it</Button>}
    >
      <div className="flex flex-col gap-3">
        {failed.length === 0 ? (
          <div role="status" className="flex items-center gap-3 rounded-card border border-success-line bg-success-soft px-3.5 py-2.5">
            <Icon name="success" size="lg" weight="emphasis" className="text-success" />
            <div className="min-w-0 flex-1">
              <p className="font-sans text-label font-semibold text-success">All done</p>
              <p className="mt-0.5 font-sans text-body-sm text-ink">{`All ${done.length} ${done.length === 1 ? 'file' : 'files'} went through.`}</p>
            </div>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {failed.map(f => (
              <li key={f.id} className="rounded-control border border-line bg-surface-subtle px-3 py-2">
                <p className="font-sans text-body-sm font-medium text-ink [overflow-wrap:anywhere]">{f.name ?? f.id}</p>
                <p className="font-sans text-body-sm text-ink-muted [overflow-wrap:anywhere]">{f.error}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

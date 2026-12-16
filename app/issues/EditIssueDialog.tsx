// app/issues/EditIssueDialog.tsx — correct an existing stock issue: who received
// it, who issued it, and the items with quantities. Saving sends only the changed
// record to PATCH /api/issues/{id}; the server moves stock by the difference
// between the old and new items, so correcting a quantity puts stock back or
// takes more off, exactly as recording or deleting does.
'use client';

import { useState } from 'react';
import { Button, Field, FormDialog, IconButton, Input, PersonNameInput, Textarea } from '@/components/ui-system';
import { fmtDateTime } from '@/components/shared/utils';
import type { StockIssue, StockMovement } from './types';

interface EditRow {
  stock_code: string;
  description: string;
  qty: string;
  unit: string;
  unit_price: string;
}

const toRow = (it: StockIssue['items'][number]): EditRow => ({
  stock_code: it.stock_code || '',
  description: it.description || '',
  qty: String(it.qty ?? ''),
  unit: it.unit || 'UN',
  unit_price: it.unit_price != null ? String(it.unit_price) : '',
});

export function EditIssueDialog({ issue, onClose, onSave }: {
  issue: StockIssue;
  onClose: () => void;
  onSave: (issue: StockIssue, payload: Record<string, unknown>) => Promise<StockMovement | null>;
}) {
  // Mounted fresh per record (keyed by the caller), so state initialises from the issue being edited.
  const [recipient, setRecipient] = useState(issue.recipient_name || '');
  const [recipientId, setRecipientId] = useState(issue.recipient_id || '');
  const [issuedBy, setIssuedBy] = useState(issue.issued_by || '');
  const [notes, setNotes] = useState(issue.notes || '');
  const [rows, setRows] = useState<EditRow[]>(() => (issue.items ?? []).map(toRow));
  const [error, setError] = useState<string | null>(null);

  const setRow = (index: number, patch: Partial<EditRow>) => setRows(prev => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const submit = async () => {
    if (!recipient.trim()) { setError('Enter who received the items.'); return false; }
    if (rows.length === 0) { setError('Add at least one item.'); return false; }
    const items = [];
    for (const [i, r] of rows.entries()) {
      const qty = Number(r.qty);
      if (!r.description.trim()) { setError(`Enter a description for item ${i + 1}.`); return false; }
      if (!Number.isFinite(qty) || qty <= 0) { setError(`Quantity for item ${i + 1} must be more than 0.`); return false; }
      const price = r.unit_price.trim() === '' ? null : Number(r.unit_price);
      if (price != null && (!Number.isFinite(price) || price < 0)) { setError(`Unit cost for item ${i + 1} cannot be negative.`); return false; }
      items.push({ stock_code: r.stock_code || null, description: r.description.trim(), qty, unit: r.unit.trim() || 'UN', unit_price: price });
    }
    setError(null);
    const result = await onSave(issue, {
      recipient_name: recipient.trim(),
      recipient_id: recipientId.trim() || null,
      issued_by: issuedBy.trim() || null,
      notes: notes.trim() || null,
      items,
      expected_updated_at: (issue as { updated_at?: string }).updated_at ?? null,
    });
    return result !== null;
  };

  return (
    <FormDialog
      open
      onOpenChange={open => { if (!open) onClose(); }}
      title={`Edit issue to ${issue.recipient_name}`}
      description={`${fmtDateTime(issue.issued_at)} · saving adjusts the Spares register by the difference.`}
      size="lg"
      submitLabel="Save changes"
      onSubmit={submit}
    >
      <div className="flex flex-col gap-4">
        {error && <p role="alert" className="font-sans text-body-sm font-medium text-danger">{error}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Issued to" required>
            <PersonNameInput value={recipient} onChange={setRecipient} placeholder="Type to search employees" />
          </Field>
          <Field label="Recipient ID" optional>
            <Input value={recipientId} onChange={e => setRecipientId(e.target.value)} />
          </Field>
          <Field label="Issued by" optional>
            <Input value={issuedBy} onChange={e => setIssuedBy(e.target.value)} />
          </Field>
        </div>

        <section aria-label="Items issued" className="flex flex-col gap-2">
          {rows.map((row, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2 rounded-control border border-line bg-surface-subtle px-3 py-2">
              {row.stock_code && <span className="w-24 shrink-0 truncate font-mono text-caption">{row.stock_code}</span>}
              <Field label={`Description, item ${i + 1}`} className="min-w-40 flex-1">
                <Input value={row.description} onChange={e => setRow(i, { description: e.target.value })} />
              </Field>
              <Field label={`Quantity, item ${i + 1}`} className="w-20">
                <Input inputMode="decimal" value={row.qty} onChange={e => setRow(i, { qty: e.target.value })} />
              </Field>
              <Field label={`Unit, item ${i + 1}`} className="w-16">
                <Input value={row.unit} onChange={e => setRow(i, { unit: e.target.value })} />
              </Field>
              <Field label={`Unit cost, item ${i + 1}`} optional className="w-24">
                <Input inputMode="decimal" value={row.unit_price} onChange={e => setRow(i, { unit_price: e.target.value })} />
              </Field>
              <IconButton icon="delete" size="sm" label={`Remove item ${i + 1}`} onClick={() => setRows(prev => prev.filter((_, x) => x !== i))} />
            </div>
          ))}
          <Button size="sm" variant="secondary" icon="plus" className="self-start" onClick={() => setRows(prev => [...prev, { stock_code: '', description: '', qty: '1', unit: 'UN', unit_price: '' }])}>
            Add item
          </Button>
        </section>

        <Field label="Notes" optional>
          <Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} />
        </Field>
      </div>
    </FormDialog>
  );
}

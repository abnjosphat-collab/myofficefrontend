// app/documents/CompletionWorks.tsx — the completion-of-works register.
// Signed completion paper circulates and must be findable afterwards. This
// register tracks prepared -> with signatory -> signed copy filed. The issued
// version is preserved: fixes after filing are a revision row, never an edit.
'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button, DataRegion, Dialog, EmptyState, Field, Input, Notice, StatusBadge, deriveDataStatus, isTransientStatus } from '@/components/ui-system';
import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import { formatDate } from '@/lib/format';
import { printTable } from './viewer/printing';

interface Work {
  id: string; reference: string; title: string; workRef: string; notes: string;
  status: 'prepared' | 'with_signatory' | 'signed_filed'; signatoryName: string; signedCopyRef: string;
  revisionOf: string | null; updatedAt: string;
}

const fromBackend = (d: Record<string, unknown>): Work => ({
  id: String(d.id), reference: String(d.reference ?? ''), title: String(d.title ?? ''), workRef: String(d.work_ref ?? ''),
  notes: String(d.notes ?? ''), status: (d.status as Work['status']) ?? 'prepared',
  signatoryName: String(d.signatory_name ?? ''), signedCopyRef: String(d.signed_copy_ref ?? ''),
  revisionOf: d.revision_of == null ? null : String(d.revision_of), updatedAt: String(d.updated_at ?? ''),
});

const STATUS_LABEL: Record<Work['status'], string> = { prepared: 'Prepared', with_signatory: 'With signatory', signed_filed: 'Signed copy filed' };

export function CompletionWorks({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const list = useApiList<Record<string, unknown>, Work>('/api/completion-works', fromBackend, { enabled: open });
  const [filter, setFilter] = useState<'all' | Work['status']>('all');
  const [title, setTitle] = useState('');
  const [workRef, setWorkRef] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [signatoryFor, setSignatoryFor] = useState<Work | null>(null);
  const [signatory, setSignatory] = useState('');
  const [fileFor, setFileFor] = useState<Work | null>(null);
  const [copyRef, setCopyRef] = useState('');

  const items = list.items.filter(w => filter === 'all' || w.status === filter);
  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: items.length, transient: isTransientStatus(list.errorStatus) });

  const act = async (key: string, run: () => Promise<void>, ok: string) => {
    setBusy(key);
    try { await run(); toast.success(ok); await list.refetch(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'That could not be saved.'); }
    finally { setBusy(null); }
  };

  const create = () => act('new', async () => {
    await api.post('/api/completion-works', { title: title.trim(), work_ref: workRef.trim(), notes: notes.trim() });
    setTitle(''); setWorkRef(''); setNotes('');
  }, 'Added to the register.');

  const revise = (w: Work) => act(`revise-${w.id}`, async () => {
    await api.post('/api/completion-works', { title: w.title, work_ref: w.workRef, notes: w.notes, revision_of: Number(w.id) });
  }, 'Revision prepared. The filed copy stays as issued.');

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Completion of works" description="Signed completion paper, tracked until the signed copy is filed. Print the register reference on the issued copy so the returned scan can be matched." size="xl">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 rounded-card border border-line bg-surface-subtle p-3">
          <Field label="What it covers" required><Input value={title} onChange={e => setTitle(e.target.value)} placeholder="For example, winder rope change — completion certificate" /></Field>
          <div className="flex flex-wrap gap-2">
            <Field label="Work order / job card (if known)"><Input value={workRef} onChange={e => setWorkRef(e.target.value)} placeholder="Optional" /></Field>
            <Field label="Notes"><Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional" /></Field>
          </div>
          <div><Button variant="primary" icon="plus" disabled={!title.trim() || busy === 'new'} pending={busy === 'new'} onClick={() => void create()}>Add to register</Button></div>
        </div>

        <div className="flex gap-1" role="group" aria-label="Status filter">
          <Button size="sm" variant={filter === 'all' ? 'primary' : 'secondary'} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</Button>
          {(['prepared', 'with_signatory', 'signed_filed'] as const).map(s => (
            <Button key={s} size="sm" variant={filter === s ? 'primary' : 'secondary'} aria-pressed={filter === s} onClick={() => setFilter(s)}>{s === 'with_signatory' ? 'Awaiting signature' : STATUS_LABEL[s]}</Button>
          ))}
        </div>

        <DataRegion status={status} subject="completion of works entries" error={list.error} onRetry={() => list.refetch()}
          empty={<EmptyState icon="check" title="Nothing in the register" description="Add the first completion of works above. Its reference (COW-…) identifies it on paper." />}>
          <ul className="flex flex-col divide-y divide-line rounded-card border border-line">
            {items.map(w => (
              <li key={w.id} className="flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-sans text-body font-semibold tabular text-ink">{w.reference}</span>
                  <span className="font-sans text-body text-ink">{w.title}</span>
                  <StatusBadge tone={w.status === 'signed_filed' ? 'success' : w.status === 'with_signatory' ? 'warning' : 'neutral'}>{STATUS_LABEL[w.status]}</StatusBadge>
                  {w.revisionOf && <StatusBadge tone="info">Revision</StatusBadge>}
                </div>
                <p className="font-sans text-caption text-ink-muted">{w.workRef ? `Work ref ${w.workRef} · ` : ''}{w.signatoryName ? `With ${w.signatoryName} · ` : ''}{w.signedCopyRef ? `Signed copy: ${w.signedCopyRef}` : 'No signed copy filed yet'}{w.notes ? ` · ${w.notes}` : ''}</p>
                {w.status !== 'signed_filed' && signatoryFor?.id !== w.id && fileFor?.id !== w.id && (
                  <div className="flex flex-wrap gap-1">
                    {w.status === 'prepared' && <Button size="sm" variant="secondary" onClick={() => { setSignatoryFor(w); setSignatory(w.signatoryName); }}>Send for signature</Button>}
                    <Button size="sm" variant="secondary" onClick={() => { setFileFor(w); setCopyRef(w.signedCopyRef); }}>File signed copy</Button>
                    <Button size="sm" variant="ghost" icon="print" onClick={() => void printTable([['Reference', w.reference], ['Covering', w.title], ['Work ref', w.workRef || '—'], ['Signatory', w.signatoryName || '—'], ['Signature', '________________________'], ['Date signed', '________________________']], `Completion of works ${w.reference}`)}>Print cover</Button>
                  </div>
                )}
                {w.status === 'signed_filed' && (
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="secondary" pending={busy === `revise-${w.id}`} disabled={busy !== null} onClick={() => void revise(w)}>New revision</Button>
                  </div>
                )}
                {signatoryFor?.id === w.id && (
                  <div className="flex flex-wrap items-end gap-2">
                    <Field label="Signatory"><Input value={signatory} onChange={e => setSignatory(e.target.value)} placeholder="Who it has gone to" /></Field>
                    <Button size="sm" variant="primary" disabled={!signatory.trim() || busy !== null} onClick={() => act(`sig-${w.id}`, async () => { await api.patch(`/api/completion-works/${w.id}`, { status: 'with_signatory', signatory_name: signatory.trim(), expected_updated_at: w.updatedAt || undefined }); setSignatoryFor(null); }, 'Marked as with signatory.')}>Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => setSignatoryFor(null)}>Cancel</Button>
                  </div>
                )}
                {fileFor?.id === w.id && (
                  <div className="flex flex-col gap-2">
                    <Notice tone="info" title="File the scan first">Upload the signed copy in Documents (name it with the register reference {w.reference}), then record its file name here.</Notice>
                    <div className="flex flex-wrap items-end gap-2">
                      <Field label="Signed copy file name"><Input value={copyRef} onChange={e => setCopyRef(e.target.value)} placeholder="For example, COW-2026-0001 signed.pdf" /></Field>
                      <Button size="sm" variant="primary" disabled={!copyRef.trim() || busy !== null} onClick={() => act(`file-${w.id}`, async () => { await api.patch(`/api/completion-works/${w.id}`, { status: 'signed_filed', signed_copy_ref: copyRef.trim(), expected_updated_at: w.updatedAt || undefined }); setFileFor(null); }, 'Signed copy filed.')}>File it</Button>
                      <Button size="sm" variant="ghost" onClick={() => setFileFor(null)}>Cancel</Button>
                    </div>
                  </div>
                )}
                <p className="font-sans text-caption text-ink-muted">Updated {formatDate(w.updatedAt.slice(0, 10))}</p>
              </li>
            ))}
          </ul>
        </DataRegion>
      </div>
    </Dialog>
  );
}

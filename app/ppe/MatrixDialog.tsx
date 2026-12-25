// app/ppe/MatrixDialog.tsx — how many months each kind of PPE lasts. Saving an interval also recalculates the expiry of every active item
// of that type; Recalculate resets them to issue date plus the interval. Both overwrite stored expiry dates and need a manager, and a
// refusal is shown against the row it came from. While the saved matrix cannot be read, editing is switched off and the dialog says so.
'use client';

import { useRef, useState } from 'react';
import { Button, Dialog, Field, Input, Notice, useDismissGuard } from '@/components/ui-system';
import { PPE_TYPES } from './ppeMeta';
import type { PPERecord } from './types';

export function MatrixDialog({ open, onOpenChange, matrix, loading, error, onRetry, records, onSetInterval, onRecalculate, onRecalculateAll }: {
  open: boolean; onOpenChange: (o: boolean) => void; matrix: Record<string, number>; loading: boolean; error: string | null; onRetry: () => void; records: PPERecord[];
  onSetInterval: (type: string, months: number) => Promise<void>; onRecalculate: (type: string) => Promise<void>; onRecalculateAll: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const busyRef = useRef(false);
  const off = loading || !!error;
  const dirty = Object.entries(draft).some(([key, v]) => Number(v) !== (matrix[key] ?? 0));
  const { guardClose } = useDismissGuard({ when: dirty && !busy, message: 'Changed intervals are not saved yet.' });
  const close = (o: boolean) => {
    if (busy) return;
    if (!o) { guardClose(() => { setDraft({}); setRowError({}); onOpenChange(false); }); return; }
    setDraft({}); setRowError({}); onOpenChange(true);
  };
  const run = async (key: string, fn: () => Promise<void>, after?: () => void) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(key); setRowError(e => ({ ...e, [key]: '' }));
    try { await fn(); after?.(); } catch (e) { setRowError(r => ({ ...r, [key]: e instanceof Error ? e.message : 'It did not work.' })); }
    finally { busyRef.current = false; setBusy(null); }
  };
  return (
    <Dialog
      open={open} onOpenChange={close} size="lg" title="Replacement matrix" description="How long each kind of PPE lasts. Saving an interval recalculates the expiry of every active item of that type."
      footer={<><Button onClick={() => close(false)} disabled={!!busy}>Close</Button><Button icon="refresh" disabled={off || !!busy} pending={busy === '__all__'} onClick={() => run('__all__', onRecalculateAll)}>Recalculate all types</Button></>}
    >
      <div className="flex flex-col gap-4">
        {loading && <Notice tone="info" title="Loading the saved matrix">Editing is off until it has loaded.</Notice>}
        {error && <Notice tone="danger" title="The saved matrix is unavailable" action={<Button size="sm" icon="refresh" onClick={onRetry}>Try again</Button>}>{error} Editing and recalculating are off.</Notice>}
        {rowError.__all__ && <Notice tone="danger" title="Recalculating all types failed">{rowError.__all__}</Notice>}
        <ul className="flex flex-col gap-2.5" aria-label="PPE types">
          {Object.entries(PPE_TYPES).map(([key, info]) => {
            const active = records.filter(r => r.ppe_type === key && r.status === 'active').length;
            const saved = matrix[key] ?? 0;
            const value = draft[key] ?? String(saved);
            const changed = draft[key] !== undefined && Number(draft[key]) !== saved;
            const bad = value === '' || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 120;
            return (
              <li key={key} className="flex flex-col gap-2 rounded-control border border-line bg-surface-subtle px-3 py-3 sm:flex-row sm:items-start sm:gap-3">
                <div className="min-w-0 flex-1"><p className="font-sans text-label font-medium text-ink">{info.name}</p><p className="font-sans text-caption text-ink-muted">{active} active {active === 1 ? 'item' : 'items'}{value === '0' ? ' — no expiry: items never go overdue' : ''}</p></div>
                {/* The action sits in the Field's control line beside the input, so its visible
                    top/bottom edges match the input's; the label stays above and validation
                    below that line (Field's error slot), so neither can displace the button. */}
                <Field label="Months" error={changed && bad ? '0 to 120.' : undefined}>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                    <Input type="number" min={0} max={120} value={value} disabled={off || !!busy} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} className="sm:w-28" />
                    <div className="flex sm:w-44 sm:shrink-0">
                      {changed ? (
                        <Button variant="primary" aria-label={`Save interval for ${info.name}`} disabled={off || bad || !!busy} pending={busy === `s-${key}`} onClick={() => run(`s-${key}`, () => onSetInterval(key, Number(value)), () => setDraft(d => { const n = { ...d }; delete n[key]; return n; }))}>Save interval</Button>
                      ) : (
                        <Button aria-label={`Recalculate ${info.name}`} disabled={off || active === 0 || !!busy} pending={busy === `r-${key}`} onClick={() => run(`r-${key}`, () => onRecalculate(key))}>Recalculate</Button>
                      )}
                    </div>
                  </div>
                </Field>
                {(rowError[`s-${key}`] || rowError[`r-${key}`]) && <p role="alert" className="font-sans text-caption font-medium text-danger sm:basis-full">{rowError[`s-${key}`] || rowError[`r-${key}`]}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}

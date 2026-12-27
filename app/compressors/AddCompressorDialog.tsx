// app/compressors/AddCompressorDialog.tsx — start tracking a compressor: choose an Equipment register unit
// that is not tracked yet, give its starting meter hours and status. The unit's name, model and location come
// from the register (the backend owns that link), so there is nothing to retype. The unit list loads when the
// dialog opens; a failed load is shown as a failure, never as "nothing to choose".
'use client';

import { useMemo, useState } from 'react';
import { FormDialog, Field, Input, Notice, SearchField, Select } from '@/components/ui-system';
import { useApiList } from '@/lib/useApiList';
import type { EquipmentItem } from '@/app/equipment/types';
import { STATUS_KEYS, STATUS_META } from './meta';
import type { NewCompressor } from './useCompressorsData';

const num = (v: string) => (v.trim() === '' ? NaN : Number(v));

export function AddCompressorDialog({ open, trackedEquipmentIds, onOpenChange, onAdd }: {
  open: boolean;
  /** Equipment ids already tracked as compressors — they are not offered again. */
  trackedEquipmentIds: ReadonlySet<number>;
  onOpenChange: (open: boolean) => void;
  onAdd: (input: NewCompressor) => Promise<void>;
}) {
  const units = useApiList<EquipmentItem>('/api/equipment');
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [initialRunning, setInitialRunning] = useState('');
  const [initialLoaded, setInitialLoaded] = useState('');
  const [status, setStatus] = useState<string>('standby');

  const available = useMemo(() => {
    const list = units.items.filter(u => !trackedEquipmentIds.has(Number(u.id)));
    // Register units meant to be compressors first, then everything else by name.
    return list.sort((a, b) => {
      const ac = /compressor/i.test(a.category ?? '') ? 0 : 1;
      const bc = /compressor/i.test(b.category ?? '') ? 0 : 1;
      return ac - bc || a.name.localeCompare(b.name);
    });
  }, [units.items, trackedEquipmentIds]);

  const shown = useMemo(() => {
    const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.length) return available;
    return available.filter(u => {
      const hay = [u.name, u.equipment_id, u.model, u.category, u.location].filter(Boolean).join(' ').toLowerCase();
      return tokens.every(t => hay.includes(t));
    });
  }, [available, search]);

  const submit = async () => {
    if (chosenId == null) throw new Error('Choose the equipment unit to track first.');
    const r = num(initialRunning); const l = num(initialLoaded);
    if (!Number.isFinite(r) || r < 0) throw new Error('Enter the starting running hours (0 if the meter reads zero).');
    if (!Number.isFinite(l) || l < 0) throw new Error('Enter the starting loaded hours (0 if the meter reads zero).');
    if (l > r) throw new Error('Loaded hours cannot exceed running hours.');
    await onAdd({ equipment_id: chosenId, status, initial_total_running: r, initial_total_loaded: l });
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add compressor"
      description="Choose a unit from the Equipment register that is not tracked yet, then give its starting meter hours."
      submitLabel="Start tracking"
      onSubmit={submit}
      onSaved={() => { setChosenId(null); setSearch(''); setInitialRunning(''); setInitialLoaded(''); setStatus('standby'); }}
    >
      <div className="flex flex-col gap-4">
        {units.error ? (
          <Notice tone="danger" title="Equipment register could not be loaded">
            {units.error} <button type="button" className="underline underline-offset-2" onClick={() => void units.refetch()}>Retry</button>
          </Notice>
        ) : !units.loaded ? (
          <p className="font-sans text-body-sm text-ink-muted">Loading equipment units…</p>
        ) : available.length === 0 ? (
          <p className="font-sans text-body-sm text-ink-muted">Every equipment unit is already tracked as a compressor. Add new units in the Equipment register first.</p>
        ) : (
          <>
            <SearchField value={search} onValueChange={setSearch} placeholder="Search equipment units" wrapperClassName="w-full" />
            <div role="radiogroup" aria-label="Equipment unit" className="flex max-h-64 flex-col gap-1 overflow-y-auto">
              {shown.length === 0 && <p className="font-sans text-caption text-ink-muted">No units match “{search.trim()}”.</p>}
              {shown.map(u => {
                const id = Number(u.id);
                const on = chosenId === id;
                return (
                  <button
                    key={u.id} type="button" role="radio" aria-checked={on}
                    onClick={() => setChosenId(id)}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-control border px-3 py-2 text-left transition-colors focus-ring ${on ? 'border-line-strong bg-surface-subtle' : 'border-line-subtle hover:bg-surface-subtle'}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-sans text-body-sm font-medium text-ink">{u.name}</span>
                      <span className="block truncate font-sans text-caption text-ink-muted">{[u.equipment_id, u.model, u.category, u.location].filter(Boolean).join(' · ')}</span>
                    </span>
                    {on && <span className="shrink-0 font-sans text-caption font-medium text-ink">Chosen</span>}
                  </button>
                );
              })}
            </div>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starting running hours"><Input type="number" inputMode="decimal" step="0.1" value={initialRunning} onChange={e => setInitialRunning(e.target.value)} placeholder="0" /></Field>
          <Field label="Starting loaded hours"><Input type="number" inputMode="decimal" step="0.1" value={initialLoaded} onChange={e => setInitialLoaded(e.target.value)} placeholder="0" /></Field>
        </div>
        <Field label="Status">
          <Select aria-label="Status" value={status} onValueChange={setStatus} options={STATUS_KEYS.map(k => ({ value: k, label: STATUS_META[k].label }))} />
        </Field>
      </div>
    </FormDialog>
  );
}

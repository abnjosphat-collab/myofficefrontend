// app/maintenance/ArtisanEntries.tsx — every artisan's own entry on a job, oldest first, plus the short
// "add my entry" form. Append-only: each artisan records what they did without overwriting anyone else (the
// summary Artisan report below stays the job record the foreman signs). Loads on open; a failed load says so
// with a retry, never an empty list. See docs/work-order-artisan-entries-2026-12-16.md.
'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, Field, Input, Notice, PersonNameInput, Textarea } from '@/components/ui-system';
import { fmtDate } from '@/components/shared/utils';
import { todayLocal } from '@/lib/dates';
import { addArtisanEntry, fetchArtisanEntries } from './api';
import { SignOffField } from './SignOffField';
import type { ArtisanEntry, WorkOrder } from './types';

const NAME_KEY = 'maint_artisan_name';
const savedName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };

export function ArtisanEntries({ order }: { order: WorkOrder }) {
  const [entries, setEntries] = useState<ArtisanEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState(() => order.artisan_name || order.allocated_to || savedName());
  const [workDone, setWorkDone] = useState('');
  const [cause, setCause] = useState('');
  const [started, setStarted] = useState('');
  const [finished, setFinished] = useState('');
  const [date, setDate] = useState(() => todayLocal());
  const [sign, setSign] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    fetchArtisanEntries(order.id).then(
      list => setEntries(list),
      () => { setEntries(null); setFailed(true); },
    );
  }, [order.id]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setError(null);
    if (!name.trim()) { setError('Say who did the work: enter the artisan name.'); return; }
    if (!workDone.trim()) { setError('Say what was done before saving the entry.'); return; }
    setPending(true);
    try {
      const created = await addArtisanEntry(order.id, {
        artisan_name: name.trim(),
        work_done: workDone.trim(),
        cause_of_failure: cause.trim() || undefined,
        time_work_started: started || undefined,
        time_work_finished: finished || undefined,
        entry_date: date || undefined,
        artisan_sign: sign || undefined,
      });
      try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* a convenience */ }
      toast.success('Your entry was added to this job.');
      setEntries(list => [...(list ?? []), created]);
      setWorkDone(''); setCause(''); setStarted(''); setFinished(''); setSign('');
      setDate(todayLocal());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The entry was not saved.');
    } finally { setPending(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      {failed ? (
        <p className="font-sans text-body-sm text-ink-muted">
          The artisan entries could not be loaded. <Button size="sm" variant="ghost" onClick={load}>Try again</Button>
        </p>
      ) : entries === null ? (
        <p className="font-sans text-body-sm text-ink-muted">Loading artisan entries…</p>
      ) : entries.length === 0 ? (
        <p className="font-sans text-body-sm text-ink-muted">No artisan has recorded work on this job yet. Add the first entry below.</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Artisan entries">
          {entries.map(e => (
            <li key={String(e.id)} className="rounded-card border border-line-subtle bg-surface-raised p-3">
              <p className="font-sans text-body-sm">
                <span className="font-semibold text-ink">{e.artisan_name}</span>
                {e.entry_date && <span className="text-ink-muted"> · {fmtDate(e.entry_date)}</span>}
              </p>
              <p className="mt-1 whitespace-pre-wrap font-sans text-body-sm text-ink">{e.work_done}</p>
              {(e.time_work_started || e.time_work_finished || e.cause_of_failure) && (
                <p className="mt-1 font-sans text-caption text-ink-muted">
                  {[e.time_work_started && e.time_work_finished ? `${e.time_work_started}–${e.time_work_finished}` : (e.time_work_started || e.time_work_finished),
                    e.cause_of_failure && `Cause: ${e.cause_of_failure}`].filter(Boolean).join(' · ')}
                </p>
              )}
              {e.artisan_sign?.startsWith('data:image') && (
                // eslint-disable-next-line @next/next/no-img-element -- a signature is a PNG data URL
                <img src={e.artisan_sign} alt={`Signature of ${e.artisan_name}`} className="mt-2 h-9 max-w-[8rem] rounded-xs border border-line bg-white object-contain" />
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-3 rounded-card border border-line p-3">
        <h3 className="font-sans text-label font-semibold text-ink">Add my entry</h3>
        <Field label="Artisan name">
          <PersonNameInput value={name} onChange={setName} placeholder="Type to search employees" />
        </Field>
        <Field label="What I did">
          <Textarea rows={3} value={workDone} onChange={e => setWorkDone(e.target.value)} placeholder="Describe the work you did on this job" />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Work started" optional><Input type="time" value={started} onChange={e => setStarted(e.target.value)} /></Field>
          <Field label="Work finished" optional><Input type="time" value={finished} onChange={e => setFinished(e.target.value)} /></Field>
          <Field label="Date"><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Cause" optional>
          <Input value={cause} onChange={e => setCause(e.target.value)} placeholder="Why the work was needed, if known" />
        </Field>
        <SignOffField label="Signature" signerName={name} value={sign} onChange={setSign} />
        {error && <Notice tone="danger" title="The entry was not saved">{error}</Notice>}
        <div className="flex justify-end">
          <Button variant="primary" icon="check" pending={pending} onClick={save}>Add my entry</Button>
        </div>
        <p className="font-sans text-caption text-ink-muted">Your entry is added to this job as shown. It cannot be edited afterwards, and it does not change the artisan report below.</p>
      </div>
    </div>
  );
}

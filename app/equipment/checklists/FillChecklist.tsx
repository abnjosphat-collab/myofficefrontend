// app/equipment/checklists/FillChecklist.tsx — phone-first checklist filling.
// One template at a time: header fields, then sections of items. Each item is one
// tap (OK / Defect / Not applicable); a defect opens a short note field. Drafts
// save and resume the same day; submitting with unanswered items asks first.
'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, Field, Input, useConfirm } from '@/components/ui-system';
import { todayLocal } from '@/lib/dates';
import { createRecord, getRecord, getRecords, getTemplate, updateRecord } from './useChecklistsData';
import type { ChecklistFull, Outcome } from './types';

const OUTCOME_OPTIONS: Array<{ value: Outcome; label: string }> = [
  { value: 'ok', label: 'OK' },
  { value: 'defect', label: 'Defect' },
  { value: 'na', label: 'Not applicable' },
];

type Answers = Record<number, { outcome: Outcome; note: string }>;

export function FillChecklist({ templateId, vehicleId, vehicleLabel, onDone, onCancel }: {
  templateId: number;
  vehicleId?: number | null;
  vehicleLabel?: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const confirm = useConfirm();
  const [template, setTemplate] = useState<ChecklistFull | null>(null);
  const [loadError, setLoadError] = useState('');
  const [recordId, setRecordId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [performedBy, setPerformedBy] = useState('');
  const [jobCard, setJobCard] = useState('');
  const [timeFrom, setTimeFrom] = useState('');
  const [timeTo, setTimeTo] = useState('');
  const [answers, setAnswers] = useState<Answers>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    getTemplate(templateId).then(t => { if (live) setTemplate(t); }).catch(e => { if (live) setLoadError((e as Error).message); });
    const today = todayLocal();
    getRecords({ template_id: templateId, status: 'draft', date_from: today, date_to: today })
      .then(async rows => {
        if (!live || rows.length === 0) return;
        const draft = rows[0];
        const full = await getRecord(draft.id).catch(() => null);
        if (!live) return;
        if (!full) { setLoadError('Today’s saved draft could not be loaded. Go back and try again.'); return; }
        setRecordId(draft.id);
        setPerformedBy(full?.performed_by || '');
        setJobCard(full?.job_card_ref || '');
        setTimeFrom(full?.time_from || '');
        setTimeTo(full?.time_to || '');
        if (full?.results) {
          setAnswers(Object.fromEntries(full.results.map(r => [r.item_id, { outcome: r.outcome, note: r.note || '' }])));
        }
      })
      .catch(e => { if (live) setLoadError(`Today’s draft could not be checked (${(e as Error).message}). Go back and try again.`); });
    return () => { live = false; };
  }, [templateId]);

  const items = useMemo(() => template?.sections.flatMap(s => s.items) ?? [], [template]);
  const answered = Object.keys(answers).length;
  const defects = Object.values(answers).filter(a => a.outcome === 'defect').length;

  const setAnswer = (itemId: number, outcome: Outcome) =>
    setAnswers(p => ({ ...p, [itemId]: { outcome, note: p[itemId]?.note || '' } }));
  const setNote = (itemId: number, note: string) =>
    setAnswers(p => (p[itemId] ? { ...p, [itemId]: { ...p[itemId], note } } : p));

  const payload = (status: 'draft' | 'submitted') => ({
    template_id: templateId,
    vehicle_id: vehicleId ?? null,
    checklist_date: date,
    performed_by: performedBy.trim() || null,
    job_card_ref: jobCard.trim() || null,
    time_from: timeFrom.trim() || null,
    time_to: timeTo.trim() || null,
    status,
    results: Object.entries(answers).map(([itemId, a]) => ({
      item_id: Number(itemId), outcome: a.outcome, note: a.note.trim() || null,
    })),
  });

  const save = async (status: 'draft' | 'submitted') => {
    setSaving(true);
    try {
      const saved = recordId ? await updateRecord(recordId, payload(status)) : await createRecord(payload(status));
      setRecordId(saved.id);
      toast.success(status === 'submitted' ? 'Checklist submitted.' : 'Draft saved.');
      if (status === 'submitted') onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    const left = items.length - answered;
    if (left > 0) {
      const ok = await confirm({
        title: `Submit with ${left} unanswered ${left === 1 ? 'item' : 'items'}?`,
        message: 'Unanswered items stay blank on the record. You can also save a draft and finish later.',
        confirmLabel: 'Submit anyway',
        destructive: false,
      });
      if (!ok) return;
    }
    await save('submitted');
  };

  if (loadError) {
    return (
      <div className="flex flex-col gap-3">
        <p className="font-sans text-body text-danger">This checklist could not be loaded: {loadError}</p>
        <Button variant="secondary" onClick={onCancel} className="w-fit">Back to checklists</Button>
      </div>
    );
  }
  if (!template) return <p className="font-sans text-body text-ink-muted">Loading checklist…</p>;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button variant="ghost" size="sm" onClick={onCancel}>← All checklists</Button>
        <h2 className="mt-1 font-display text-section font-semibold text-ink">{template.title}</h2>
        <p className="font-sans text-caption text-ink-muted">
          {template.machine_type} · {template.trade} · {template.frequency}
          {template.document_no ? ` · ${template.document_no}` : ''}
          {vehicleLabel ? ` · ${vehicleLabel}` : ''}
          {recordId ? ' · draft resumed' : ''}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Field label="Date" required><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="Performed by"><Input value={performedBy} onChange={e => setPerformedBy(e.target.value)} placeholder="Your name" /></Field>
        <Field label="Job card #"><Input value={jobCard} onChange={e => setJobCard(e.target.value)} placeholder="Optional" /></Field>
        <Field label="Time from"><Input type="time" value={timeFrom} onChange={e => setTimeFrom(e.target.value)} /></Field>
        <Field label="Time to"><Input type="time" value={timeTo} onChange={e => setTimeTo(e.target.value)} /></Field>
      </div>

      {template.sections.map(section => (
        <section key={section.id} aria-label={section.title} className="flex flex-col">
          <h3 className="font-display text-section font-semibold text-ink">{section.title}</h3>
          <ul className="flex flex-col">
            {section.items.map(item => {
              const a = answers[item.id];
              return (
                <li key={item.id} className="border-b border-line-subtle py-3">
                  <p className="font-sans text-body font-medium text-ink">{item.component}</p>
                  <p className="font-sans text-body text-ink">{item.task}</p>
                  {(item.method || item.standard) && (
                    <p className="font-sans text-caption text-ink-muted">
                      {[item.method, item.standard].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <div className="mt-2 flex gap-2" role="group" aria-label={`Result for ${item.component}`}>
                    {OUTCOME_OPTIONS.map(o => (
                      <Button
                        key={o.value}
                        size="sm"
                        className="min-h-11 flex-1"
                        variant={a?.outcome === o.value ? (o.value === 'defect' ? 'danger' : o.value === 'ok' ? 'primary' : 'secondary') : 'ghost'}
                        aria-pressed={a?.outcome === o.value}
                        onClick={() => setAnswer(item.id, o.value)}
                      >
                        {o.label}
                      </Button>
                    ))}
                  </div>
                  {a?.outcome === 'defect' && (
                    <div className="mt-2">
                      <Input value={a.note} onChange={e => setNote(item.id, e.target.value)}
                        placeholder="What is wrong? (for the job card)" aria-label={`Defect note for ${item.component}`} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-line-subtle bg-surface py-3">
        <span className="font-sans text-body-sm tabular text-ink-muted">
          {answered} of {items.length} answered{defects ? ` · ${defects} ${defects === 1 ? 'defect' : 'defects'}` : ''}
        </span>
        <span className="flex-1" />
        <Button variant="secondary" pending={saving} onClick={() => void save('draft')}>Save draft</Button>
        <Button variant="primary" pending={saving} onClick={() => void submit()}>Submit checklist</Button>
      </div>
    </div>
  );
}

// components/app-shell/ReminderAlarm.tsx — the app-wide alarm for Tasks &
// Events reminders. Mounted once by AppShell; active only for manager accounts
// (the board itself is manager-only). Polls the bounded due-reminders endpoint
// on the shared auto-refresh tick, then sounds a looping alarm with a dialog
// until the person marks the item complete, snoozes it, opens it, or dismisses
// this firing. Fired firings are remembered per account on this device, and a
// short cross-tab claim keeps a second tab quiet while the first is alarming.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AnimatedIcon, Button, Dialog } from '@/components/ui-system';
import { fmtDateTime } from '@/components/shared/utils';
import { useAuth } from '@/lib/auth-context';
import { api, apiFetch } from '@/lib/apiClient';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { browserStorage, claimDue, loadFired, markFired, selectAlarms, startAlarmSound, unlockAlarmAudio, type DueReminder } from './reminderAlarmEngine';

const SNOOZES = [10, 60] as const;

export function ReminderAlarm() {
  const { profile, isAtLeast } = useAuth();
  const router = useRouter();
  const userId = profile?.id ?? null;
  const enabled = !!profile && isAtLeast('manager');
  const [current, setCurrent] = useState<DueReminder | null>(null);
  const [queue, setQueue] = useState<DueReminder[]>([]);
  const [busy, setBusy] = useState(false);
  const activeRef = useRef(false);

  const openTask = useCallback((id: number) => {
    router.push(`/tasks-events?open=${id}`);
  }, [router]);

  /** Browser notification (when permission was granted) + focus on click. */
  const notify = useCallback((due: DueReminder) => {
    try {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const n = new Notification(`Reminder: ${due.title}`, {
        body: `Due ${fmtDateTime(due.reminder_at)} — open MyOffice to deal with it.`,
        tag: `task-reminder-${due.id}`,
      });
      n.onclick = () => { window.focus(); openTask(due.id); };
    } catch { /* notifications are best-effort; the in-app alarm still fires */ }
  }, [openTask]);

  const check = useCallback(async () => {
    if (!enabled || !userId) return;
    let rows: DueReminder[] = [];
    try {
      const res = await apiFetch('/api/tasks-events/due-reminders');
      if (!res.ok) return;
      const data = await res.json().catch(() => null) as unknown;
      if (!Array.isArray(data)) return;
      rows = data as DueReminder[];
    } catch {
      return; // a watcher that cannot reach the server stays quiet, never errors at the user
    }
    const storage = browserStorage();
    const candidates = selectAlarms(rows, loadFired(storage, userId)).filter(d => claimDue(storage, d));
    if (candidates.length === 0) return;
    const [first, ...rest] = candidates;
    if (!activeRef.current) {
      activeRef.current = true;
      setCurrent(first);
      setQueue(rest);
      notify(first);
    } else {
      setQueue(q => [...q, ...candidates]);
    }
  }, [enabled, userId, notify]);

  useAutoRefresh(check, { every: 30_000, enabled });
  useEffect(() => { void check(); }, [check]);
  // Returning to the tab is also a check moment: an alarm due while away
  // sounds as soon as the person comes back, not up to a tick later.
  useEffect(() => {
    if (!enabled) return undefined;
    const onFocus = () => { void check(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [enabled, check]);

  // Browser autoplay policy: the first gesture anywhere unlocks the alarm tone.
  useEffect(() => {
    const unlock = () => unlockAlarmAudio();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Sound while an alarm is showing; stops on any action (the item changes).
  const currentKey = current ? `${current.id}:${current.reminder_at}` : null;
  useEffect(() => {
    if (!current) return undefined;
    return startAlarmSound();
  }, [currentKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const advance = useCallback(() => {
    if (!current || !userId) return;
    markFired(browserStorage(), userId, current);
    setQueue(q => {
      const [next, ...rest] = q;
      if (next) {
        setCurrent(next);
        notify(next);
      } else {
        activeRef.current = false;
        setCurrent(null);
      }
      return rest;
    });
  }, [current, userId, notify]);

  const act = async (run: () => Promise<void>, failure: string) => {
    if (!current || busy) return;
    setBusy(true);
    try {
      await run();
      advance();
    } catch (e) {
      toast.error(`${failure}: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const complete = () => current && act(
    async () => {
      await api.patch(`/api/tasks-events/${current.id}`, {
        status: 'completed',
        completed_by: profile?.email || profile?.id || '',
        completed_at: new Date().toISOString(),
      });
      toast.success('Marked complete.');
    },
    `Could not mark "${current.title}" complete`,
  );

  const snooze = (minutes: number) => current && act(
    async () => {
      await api.patch(`/api/tasks-events/${current.id}`, {
        reminder_at: new Date(Date.now() + minutes * 60_000).toISOString(),
      });
      toast.success(minutes === 60 ? 'Snoozed for 1 hour.' : `Snoozed for ${minutes} minutes.`);
    },
    `Could not snooze "${current.title}"`,
  );

  const open = () => {
    if (!current) return;
    const id = current.id;
    advance();
    openTask(id);
  };

  return (
    <Dialog
      open={!!current}
      onOpenChange={o => { if (!o) advance(); }}
      title="Reminder due"
      description={current ? `${current.title} — reminder set for ${fmtDateTime(current.reminder_at)}` : undefined}
      footer={current ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon="check" pending={busy} onClick={complete}>Mark complete</Button>
          {SNOOZES.map(m => (
            <Button key={m} variant="secondary" disabled={busy} onClick={() => snooze(m)}>{m === 60 ? 'Snooze 1 hour' : `Snooze ${m} min`}</Button>
          ))}
          <Button variant="secondary" disabled={busy} onClick={open}>Open task</Button>
          <Button variant="ghost" disabled={busy} onClick={advance}>Dismiss</Button>
        </div>
      ) : undefined}
    >
      {current && (
        <div className="flex flex-col items-start gap-3">
          <AnimatedIcon name="bell" effect="wiggle" trigger={currentKey} repeat={3} size={40} label="Reminder due" />
          <p className="font-sans text-body text-ink">
            This is the reminder time for <span className="font-medium">{current.title}</span>.
            {queue.length > 0 && <> {queue.length} more {queue.length === 1 ? 'reminder is' : 'reminders are'} waiting.</>}
          </p>
        </div>
      )}
    </Dialog>
  );
}

// components/app-shell/ShellNotifications.tsx — the bell. One list, one place (the old shell had
// a second copy in the bottom bar). The panel is an unread inbox only: opening it changes nothing,
// a row marks itself read when it is clicked (and leaves the panel), and the header offers Mark
// all read. The header also names the live unread total, so every mark-read counts it down by
// one in plain sight. The badge and group headers count the true unread over each whole backlog (the panel
// shows a slice; "showing X of Y" says so when the slice hides rows); unrelated history lives
// behind each group's View-all link. Backlog sources render grouped; the activity tail below
// stays a plain list, as before. A failed source is reported in the panel instead of being shown
// as "nothing to report".
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { BellBadge, Button, Glyph, IconButton, MotionList, MotionListItem, Notice, Popover, PopoverContent, PopoverTrigger, Presence, cn, LoadingPulse } from '@/components/ui-system';
import { playSound, useSoundPrefs } from '@/lib/notificationSound';
import { useNotifications, type BellGroup, type Notification } from './useNotifications';
import { useRiseKey } from './useRiseKey';
import type { SourceResult } from './useDashboardData';

/** Source order, not alphabetical: your own jobs first, then approvals, notices next — the merged feed's own order. */
const GROUP_ORDER: BellGroup[] = ['mywork', 'pw', 'leave', 'overtime', 'sheq', 'workorders', 'signoff', 'tasks', 'feedback', 'notices'];
const GROUP_META: Record<BellGroup, { title: string; viewAll: string }> = {
  pw: { title: 'Password resets', viewAll: '/admin' },
  leave: { title: 'Leave approvals', viewAll: '/leaves?status=pending' },
  overtime: { title: 'Overtime approvals', viewAll: '/overtime?status=pending' },
  sheq: { title: 'SHEQ follow-ups', viewAll: '/sheq_inspection' },
  workorders: { title: 'Overdue work orders', viewAll: '/maintenance' },
  signoff: { title: 'Waiting for sign-off', viewAll: '/maintenance' },
  mywork: { title: 'Assigned to me', viewAll: '/maintenance' },
  tasks: { title: 'Overdue tasks', viewAll: '/tasks-events' },
  feedback: { title: 'Feedback', viewAll: '/usage-analyzer#feedback' },
  notices: { title: 'Notices', viewAll: '/noticeboard' },
};

/** Pure — the bell's grouped sections in source order; empty groups are omitted. Exported for tests. */
export function groupBellItems(items: Notification[]): Array<{ group: BellGroup; items: Notification[] }> {
  const out: Array<{ group: BellGroup; items: Notification[] }> = [];
  for (const group of GROUP_ORDER) {
    const members = items.filter(n => n.group === group);
    if (members.length > 0) out.push({ group, items: members });
  }
  return out;
}

/** Pure — the panel shows unread rows only; a read row leaves the inbox at once. */
export function bellVisibleItems(items: Notification[]): Notification[] {
  return items.filter(n => n.unread);
}

/** Pure — "5" when everything is shown, "showing 5 of 12" when the slice hides backlog. */
export function groupCountText(total: number, shown: number): string {
  return total > shown ? `showing ${shown} of ${total}` : `${total}`;
}

/** Pure — the shell bell is urgent when an unread notification is critical (an unresolved SHEQ inspection, an overdue work order or task). Pending approvals stay dark green. */
export function bellHasUrgentUnread(items: Array<Pick<Notification, 'unread' | 'status'>>): boolean {
  return items.some(n => n.unread && n.status === 'critical');
}

/** Pure — "just now" stands alone; longer spans take "ago" ("5 min ago", never "just now ago"). */
export function bellTimeText(time: string): string {
  if (!time) return '';
  return time === 'just now' ? time : `${time} ago`;
}

/** Pure — the row's accessible name: action, its call to action, then module · time · person. */
export function bellRowLabel(item: Pick<Notification, 'action' | 'actionLabel' | 'module' | 'time' | 'user'>): string {
  const head = item.actionLabel ? `${item.action}. ${item.actionLabel}` : item.action;
  const detail = [item.module, bellTimeText(item.time), item.user].filter(Boolean).join(' · ');
  return detail ? `${head} — ${detail}` : head;
}

/** Pure — the bell's accessible label. When sources failed to load, the count
 * understates the inbox, so the label says so instead of sounding complete. */
export function bellLabel(unreadCount: number, failedCount: number): string {
  const base = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';
  return failedCount > 0 ? `${base} — some could not be loaded` : base;
}

/** Pure — "X could not be loaded", "X and Y could not be loaded", "X, Y and Z could not be loaded". */
export function failedSourcesTitle(failed: SourceResult[]): string {
  const names = failed.map(s => s.label);
  const joined = names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${joined} could not be loaded`;
}

/** Pure — the failure notice's copy: name up to three sources in the title; beyond that a short
 *  title with the names in the detail line, so a cold-start wall of failures stays two lines
 *  (owner, 19 Dec 2026 — the eleven-name title plus eleven buttons buried the panel). */
export function failedNoticeCopy(failed: SourceResult[]): { title: string; detail: string } {
  if (failed.length <= 3) return { title: failedSourcesTitle(failed), detail: 'What you see below may be incomplete.' };
  return {
    title: 'Some notifications could not be loaded',
    detail: `${failed.map(s => s.label).join(', ')} could not be loaded. What you see below may be incomplete.`,
  };
}

function BellRow({ item, onNavigate, onMarkRead }: { item: Notification; onNavigate: (id: string) => void; onMarkRead: (id: string) => void }) {
  const timeText = bellTimeText(item.time);
  return (
    <MotionListItem as="li" className="flex items-start border-b border-line-subtle last:border-b-0">
      <Link
        href={item.href}
        onClick={() => onNavigate(item.id)}
        aria-label={bellRowLabel(item)}
        className="focus-ring flex min-w-0 flex-1 items-start gap-3 px-3.5 py-3 transition-colors hover:bg-surface-subtle"
      >
        <Glyph as={item.icon} size="md" className={cn('mt-0.5 shrink-0', item.status === 'critical' ? 'text-danger' : 'text-ink-muted')} />
        <div className="min-w-0 flex-1">
          <p className="font-sans text-body-sm text-ink">{item.action}</p>
          <p className="mt-0.5 font-sans text-caption text-ink-muted">
            {item.module}{timeText ? ` · ${timeText}` : ''}{item.user ? ` · ${item.user}` : ''}
            {item.actionLabel ? <span className="font-semibold text-action"> · {item.actionLabel}</span> : null}
          </p>
        </div>
        <Presence visible={item.unread} fadeOnly><span className="mt-1.5 block size-2 shrink-0 rounded-full bg-action" aria-label="Unread" /></Presence>
      </Link>
      <span className="shrink-0 pr-1.5 pt-2">
        <IconButton icon="check" variant="ghost" size="sm" label={`Mark read: ${item.action}`} onClick={() => onMarkRead(item.id)} />
      </span>
    </MotionListItem>
  );
}

export function ShellNotifications() {
  const [open, setOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const onRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try { await retryAll(); } finally { setRetrying(false); }
  };
  const { notifications, unreadCount, groupUnread, urgentUnread, loading, failedSources, retryAll, markAllRead, markRead } = useNotifications();
  const failedCopy = useMemo(() => failedNoticeCopy(failedSources), [failedSources]);
  const bounceKey = useRiseKey(unreadCount);
  const visible = useMemo(() => bellVisibleItems(notifications), [notifications]);
  const groups = useMemo(() => groupBellItems(visible), [visible]);
  // The activity tail renders below the groups as a plain list, exactly as before — no header, no counts.
  const activityTail = useMemo(
    () => visible.filter(n => n.group === 'activity' || !n.group),
    [visible],
  );
  const onNavigate = (id: string) => { markRead([id]); setOpen(false); };
  const onMarkRow = (id: string) => markRead([id]);

  // Urgent arrivals sound once (Settings voice/mute), after the first loaded
  // answer has seeded what is already there — and only after the person has
  // interacted with the page, which browsers require for audio anyway.
  const { muted: soundMuted, voice: soundVoice } = useSoundPrefs();
  const urgentSeen = useRef<Set<string> | null>(null);
  const interacted = useRef(false);
  useEffect(() => {
    const hear = () => { interacted.current = true; };
    window.addEventListener('pointerdown', hear);
    window.addEventListener('keydown', hear);
    return () => { window.removeEventListener('pointerdown', hear); window.removeEventListener('keydown', hear); };
  }, []);
  useEffect(() => {
    if (loading) return;
    const urgentIds = notifications.filter(n => n.unread && n.status === 'critical').map(n => n.id);
    if (urgentSeen.current === null) { urgentSeen.current = new Set(urgentIds); return; }
    const fresh = urgentIds.some(id => !urgentSeen.current!.has(id));
    urgentSeen.current = new Set(urgentIds);
    if (fresh && !soundMuted && interacted.current) playSound('alert', soundVoice);
  }, [notifications, loading, soundMuted, soundVoice]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <span className="relative inline-flex">
        <PopoverTrigger asChild>
          <IconButton icon="bell" label={bellLabel(unreadCount, failedSources.length)} variant="shell" size="shell" bounceTrigger={bounceKey} />
        </PopoverTrigger>
        {unreadCount > 0 && <BellBadge value={unreadCount} urgent={urgentUnread ?? bellHasUrgentUnread(notifications)} />}
      </span>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between gap-2 border-b border-line-subtle px-3.5 py-2.5">
          <h2 className="font-display text-title font-semibold text-ink">Notifications</h2>
          {unreadCount > 0 && (
            <span className="flex shrink-0 items-center gap-2">
              <span role="status" className="font-sans text-caption tabular-nums text-ink-muted">{unreadCount} unread</span>
              <Button variant="ghost" size="sm" onClick={() => markAllRead()}>Mark all read</Button>
            </span>
          )}
        </div>
        <div className="max-h-[min(24rem,70dvh)] overflow-y-auto">
          {failedSources.length > 0 && (
            <div className="p-2.5">
              <Notice
                tone="warning"
                title={failedCopy.title}
                action={<Button size="sm" icon="refresh" pending={retrying} disabled={retrying} onClick={() => void onRetry()}>Retry</Button>}
              >
                {failedCopy.detail}
              </Notice>
            </div>
          )}
          {loading && notifications.length === 0 ? (
            <div className="p-3"><LoadingPulse compact label="Loading notifications" /></div>
          ) : visible.length === 0 ? (
            failedSources.length === 0 && <p className="px-4 py-8 text-center font-sans text-body-sm text-ink-muted">Nothing new. Approvals, notices and activity will appear here.</p>
          ) : (
            <div>
              {groups.map(({ group, items }) => {
                // Notices load whole (no producer slice); cap the panel display like every other group.
                const shownItems = group === 'notices' ? items.slice(0, 5) : items;
                return (
                <section key={group} aria-labelledby={`bell-group-${group}`} className="border-b border-line-subtle last:border-b-0">
                  <div className="flex items-center justify-between gap-2 px-3.5 pb-1 pt-2.5">
                    <h3 id={`bell-group-${group}`} className="font-sans text-caption font-medium uppercase tracking-wide text-ink-muted">
                      {GROUP_META[group].title} · {groupCountText(groupUnread?.[group] ?? items.length, shownItems.length)}
                    </h3>
                    <Link href={GROUP_META[group].viewAll} onClick={() => setOpen(false)} className="focus-ring shrink-0 rounded font-sans text-body-sm font-medium text-action hover:underline">
                      View all
                    </Link>
                  </div>
                  <MotionList as="ul">
                    {shownItems.map(item => <BellRow key={item.id} item={item} onNavigate={onNavigate} onMarkRead={onMarkRow} />)}
                  </MotionList>
                </section>
                );
              })}
              {activityTail.length > 0 && (
                <MotionList as="ul">
                  {activityTail.map(item => <BellRow key={item.id} item={item} onNavigate={onNavigate} onMarkRead={onMarkRow} />)}
                </MotionList>
              )}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

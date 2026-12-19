// components/app-shell/useNotifications.ts — thin layer over the live activity feed
// (useDashboardData's work-orders/breakdowns + useMyWorkAlerts' assigned-to-me + useOperationalAlerts' pending leave/
// overtime approvals, unresolved SHEQ inspections, and overdue work orders) that adds
// read/unread state. Notifications themselves are real, backend-derived; this hook
// just remembers which ones the user has already seen so the bell badge can reflect
// a genuine unread count rather than "is anything urgent". The seen set lives on the
// server per account (GET/POST /api/notifications/read(s)); localStorage is the offline
// cache, and ids marked while the server is unreachable stay queued there until a save lands.
'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/apiClient';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { useDashboardData, type ActivityItem, type DashActivitySource, type SourceResult } from './useDashboardData';
import { OP_GROUPS, useOperationalAlerts, type GroupTotal, type OpGroup } from './useOperationalAlerts';
import { useMyWorkAlerts } from './useMyWorkAlerts';
import { useNoticeAlerts } from './useNoticeAlerts';

const SEEN_KEY = 'oz_notifSeen';
const PENDING_KEY = 'oz_notifPending';
const SEEN_EVENT = 'oz-notif-seen-changed';

/** The stored list exactly as written: a string, so React can compare snapshots by value. */
function readSeenRaw(): string {
  try { return window.localStorage.getItem(SEEN_KEY) ?? ''; } catch { return ''; }
}

function parseSeen(raw: string): string[] {
  try {
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function readSeen(): string[] {
  if (typeof window === 'undefined') return [];
  return parseSeen(readSeenRaw());
}

// Another tab (storage) or another component on this page (SEEN_EVENT) changed the list.
function subscribeSeen(onChange: () => void) {
  window.addEventListener(SEEN_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(SEEN_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function writeSeen(ids: string[]) {
  if (typeof window === 'undefined') return;
  try {
    // Cap so the seen-list can't grow unbounded as activity ids churn (matches the server's keep-newest-500).
    const capped = ids.slice(-500);
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(capped));
    // Defer so a caller inside another component's setState batch (e.g. the bell
    // toggle) doesn't synchronously setState in every useNotifications subscriber.
    queueMicrotask(() => window.dispatchEvent(new CustomEvent(SEEN_EVENT)));
  } catch { /* storage unavailable — non-fatal */ }
}

function readPending(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const arr = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function writePending(ids: string[]) {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(PENDING_KEY, JSON.stringify(ids.slice(-500))); } catch { /* storage unavailable — non-fatal */ }
}

let syncStarted = false;
let flushInFlight: Promise<void> | null = null;
let lastPendingToast = 0;
/** Ids marked read in this page load. A sync that lands after its save succeeded must not wipe it back to unread. */
const markedThisLoad = new Set<string>();

/** POSTs queued read ids to the server; ids stay queued (and read locally) until the server confirms. */
function flushPending(): Promise<void> {
  if (flushInFlight) return flushInFlight;
  const run = (async () => {
    try {
      const ids = readPending();
      if (ids.length === 0) return;
      const res = await apiFetch('/api/notifications/read', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error('read save failed');
      const done = new Set(ids);
      writePending(readPending().filter(id => !done.has(id)));
    } catch {
      if (Date.now() - lastPendingToast > 60_000) {
        lastPendingToast = Date.now();
        toast.warning('Reads kept on this device only for now', { description: 'Marking read could not reach the server; it will retry automatically.' });
      }
    }
  })();
  flushInFlight = run;
  void run.finally(() => { if (flushInFlight === run) flushInFlight = null; });
  return run;
}

function queuePending(ids: string[]) {
  if (ids.length === 0) return;
  for (const id of ids) markedThisLoad.add(id);
  writePending(Array.from(new Set([...readPending(), ...ids])));
  void flushPending();
}

/** One server sync per page load: the account's read ids become the local seen set
 *  (plus anything still queued offline), so another account sharing this browser
 *  starts from its own reads, not the previous account's. */
async function syncReads(): Promise<void> {
  if (syncStarted || typeof window === 'undefined') return;
  syncStarted = true;
  try {
    const res = await apiFetch('/api/notifications/reads');
    if (!res.ok) throw new Error('reads load failed');
    const data = await res.json().catch(() => null) as { ids?: unknown } | null;
    const serverIds = Array.isArray(data?.ids) ? data.ids.filter((x): x is string => typeof x === 'string') : [];
    writeSeen(Array.from(new Set([...serverIds, ...readPending(), ...markedThisLoad])));
    void flushPending();
  } catch {
    syncStarted = false;
    void flushPending();
  }
}

export interface Notification extends ActivityItem {
  unread: boolean;
}

/** The bell groups with backlog counts: the approval/follow-up sources plus assigned-to-me and notices. The activity feed has none. */
export type BellGroup = OpGroup | 'mywork' | 'notices';
export type BellTotals = Record<BellGroup, GroupTotal>;

/** Pure — how many of a group's backlog ids are still unseen. Exact, because the
 *  producers carry every backlog id, not just the slice shown in the panel. */
export function countUnseen(ids: readonly string[] | undefined, seen: ReadonlySet<string>): number {
  if (!ids) return 0;
  let n = 0;
  for (const id of ids) if (!seen.has(id)) n += 1;
  return n;
}

/** Groups whose every backlog row is critical: any unseen id there makes the bell urgent. */
const CRITICAL_GROUPS: readonly BellGroup[] = ['sheq', 'workorders', 'tasks'];

const EMPTY_OP_BACKLOG: Record<OpGroup, string[]> = {
  pw: [], leave: [], overtime: [], sheq: [], workorders: [], signoff: [], tasks: [], feedback: [],
};

/** Share read status; syncs the account's server reads once per page load and retries queued saves on focus. */
export function useNotificationReadState() {
  const seenRaw = useSyncExternalStore(subscribeSeen, readSeenRaw, () => '');
  const seenSet = useMemo(() => new Set(parseSeen(seenRaw)), [seenRaw]);
  useEffect(() => {
    void syncReads();
    const retry = () => { void syncReads(); void flushPending(); };
    window.addEventListener('focus', retry);
    return () => window.removeEventListener('focus', retry);
  }, []);
  const markRead = useCallback((ids: string[]) => {
    writeSeen(Array.from(new Set([...readSeen(), ...ids])));
    queuePending(ids);
  }, []);
  return { seenSet, markRead };
}

export function useNotifications() {
  const { activity, loading: activityLoading, activityFailed, sources: dashSources, reloadSource: reloadDash } = useDashboardData();
  const { alerts, loading: alertsLoading, failed: alertsFailed, totals: opTotals, backlogIdsByGroup: opBacklogRaw, sources: opSources, reloadSource: reloadOp, reloadSources: reloadOps } = useOperationalAlerts();
  const { alerts: noticeAlerts, loading: noticeLoading, failed: noticeFailed, sources: noticeSources, reload: reloadNotices } = useNoticeAlerts();
  const { alerts: myWorkAlerts, loading: myWorkLoading, failed: myWorkFailed, total: myWorkTotal, backlogIds: myBacklogRaw, sources: myWorkSources, reloadSource: reloadMyWork } = useMyWorkAlerts();
  const opBacklog = opBacklogRaw ?? EMPTY_OP_BACKLOG;
  const myBacklog = useMemo(() => myBacklogRaw ?? [], [myBacklogRaw]);
  /** True when any source could not be loaded, so an empty list is not mistaken for "nothing to report". */
  const failed = activityFailed || alertsFailed || noticeFailed || myWorkFailed;
  const loading = activityLoading || alertsLoading || noticeLoading || myWorkLoading;
  // Read straight from the store: the server render (and hydration) sees nothing marked read, then the browser's list.
  const { seenSet, markRead } = useNotificationReadState();

  // Your own jobs surface first — then the alerts (pending approvals, unresolved SHEQ, overdue work orders),
  // they're the ones with an actual action attached, not just "here's what happened."
  // Notices come next — still worth seeing promptly, but not a personal approval queue.
  const merged = useMemo(() => [...myWorkAlerts, ...alerts, ...noticeAlerts, ...activity], [myWorkAlerts, alerts, noticeAlerts, activity]);

  const notifications = useMemo<Notification[]>(
    () => merged.map(a => ({ ...a, unread: !seenSet.has(a.id) })),
    [merged, seenSet],
  );

  // True unread per group, over the whole backlog — not just the slice the
  // panel shows. Notices load whole, so theirs is the loaded unread count.
  const groupUnread = useMemo<Record<BellGroup, number>>(() => {
    const out = {} as Record<BellGroup, number>;
    // Exact over the backlog when its ids are carried; a producer that
    // supplies none (failed source, older payload) falls back to the loaded
    // unread count rather than pretending the group is fully read.
    const loadedUnread = (g: BellGroup) => notifications.filter(n => n.group === g && n.unread).length;
    for (const g of OP_GROUPS) {
      const ids = opBacklog[g];
      out[g] = ids && ids.length > 0 ? countUnseen(ids, seenSet) : loadedUnread(g);
    }
    out.mywork = myBacklog.length > 0 ? countUnseen(myBacklog, seenSet) : loadedUnread('mywork');
    out.notices = noticeAlerts.filter(n => !seenSet.has(n.id)).length;
    return out;
  }, [opBacklog, myBacklog, noticeAlerts, seenSet, notifications]);

  const tailUnread = useMemo(
    () => notifications.filter(n => n.unread && (n.group === 'activity' || !n.group)).length,
    [notifications],
  );

  const unreadCount = useMemo(
    () => tailUnread + Object.values(groupUnread).reduce((sum, n) => sum + n, 0),
    [groupUnread, tailUnread],
  );

  /** Urgent when a loaded critical row is unread, or unseen backlog remains in a critical group. */
  const urgentUnread = useMemo(
    () => notifications.some(n => n.unread && n.status === 'critical') || CRITICAL_GROUPS.some(g => (groupUnread[g] ?? 0) > 0),
    [notifications, groupUnread],
  );

  // Notices are never sliced, so their total is what arrived; the backlog
  // sources report the count behind their slice from useOperationalAlerts.
  const totals = useMemo<BellTotals>(() => ({
    ...opTotals,
    mywork: myWorkTotal,
    notices: { total: noticeAlerts.length, shown: noticeAlerts.length },
  }), [opTotals, noticeAlerts, myWorkTotal]);

  // Loaded rows plus every backlog id behind the slices, so Mark all read
  // honestly empties the badge instead of leaving unshown rows unread.
  // (The seen/pending stores cap at the server's newest-500 retention.)
  const markAllRead = useCallback(() => {
    markRead([
      ...merged.map(a => a.id),
      ...OP_GROUPS.flatMap(g => opBacklog[g] ?? []),
      ...myBacklog,
    ]);
  }, [merged, markRead, opBacklog, myBacklog]);

  /** Every asked source that did not answer, in feed order: the bell warning names these. */
  const failedSources = useMemo<SourceResult[]>(
    () => [...myWorkSources, ...opSources, ...noticeSources, ...dashSources].filter(s => !s.ok),
    [myWorkSources, opSources, noticeSources, dashSources],
  );

  /** Route a bell Retry to the hook that owns the source; unknown keys are ignored. */
  const retry = useCallback(async (source: string) => {
    if (source === 'notices') { reloadNotices(); return; }
    if (source === 'mywork') { await reloadMyWork(); return; }
    if (source === 'activity-workorders' || source === 'activity-breakdowns') {
      await reloadDash(source as DashActivitySource);
      return;
    }
    if ((OP_GROUPS as readonly string[]).includes(source)) await reloadOp(source as OpGroup);
  }, [reloadOp, reloadDash, reloadNotices, reloadMyWork]);

  /** Retry every failed source at once (the bell's single Retry button, and the self-heal tick):
   *  operational groups rebuild together in one merge; the rest route individually. */
  const retryAll = useCallback(async () => {
    const opFailed = failedSources.filter(s => (OP_GROUPS as readonly string[]).includes(s.source)).map(s => s.source as OpGroup);
    const rest = failedSources.filter(s => !(OP_GROUPS as readonly string[]).includes(s.source));
    await Promise.all([
      ...(opFailed.length > 0 ? [reloadOps(opFailed)] : []),
      ...rest.map(s => retry(s.source)),
    ]);
  }, [failedSources, retry, reloadOps]);

  // Self-heal while anything is failed: bell reads ride out a waking service at mount
  // (fetchOrNull caps its wait), and the per-hook quiet ticks are 60-120 s, so a cold start
  // left the panel latched in failure long after the service answered. While failures
  // remain, retry every 15 s and on focus; the loop disables itself the moment all heal.
  useAutoRefresh(retryAll, { every: 15_000, focus: true, enabled: failedSources.length > 0 });

  return { notifications, unreadCount, groupUnread, urgentUnread, loading, failed, markAllRead, markRead, totals, failedSources, retry, retryAll };
}

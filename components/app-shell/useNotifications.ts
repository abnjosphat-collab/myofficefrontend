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
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/apiClient';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { useDashboardData, type ActivityItem, type DashActivitySource, type SourceResult } from './useDashboardData';
import { OP_GROUPS, useOperationalAlerts, type GroupTotal, type OpGroup } from './useOperationalAlerts';
import { useMyWorkAlerts } from './useMyWorkAlerts';
import { useNoticeAlerts } from './useNoticeAlerts';

const SEEN_KEY = 'oz_notifSeen';
/** Pre-fix unscoped pending queue. Never flushed under another account: dropped on first per-account sync. */
const LEGACY_PENDING_KEY = 'oz_notifPending';
const pendingKey = (userId: string) => `oz_notifPending:${userId}`;
/** Seen cache is per account (owner audit, 22 Dec 2026): the old single unscoped key showed the
 *  previous account's reads on a shared browser until the server sync landed — and indefinitely
 *  when it could not. Signed-out renders keep the legacy key; the server copy replaces it per
 *  account on sync, and the legacy key is removed then. */
const seenKeyFor = (userId: string | null) => (userId ? `oz_notifSeen:${userId}` : SEEN_KEY);
/** Local seen/pending caps, matching the server's per-account retention (backend KEEP). 500 was
 *  too small: marks aged out while their items were still in a live backlog and resurrected. */
const SEEN_CAP = 5000;
/** Per-request post size for read saves (the server payload limit); larger queues post in chunks. */
const READ_POST_CHUNK = 500;
const SEEN_EVENT = 'oz-notif-seen-changed';

/** The stored list exactly as written: a string, so React can compare snapshots by value. */
function readSeenRaw(key: string = SEEN_KEY): string {
  try { return window.localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function parseSeen(raw: string): string[] {
  try {
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function readSeen(key: string = SEEN_KEY): string[] {
  if (typeof window === 'undefined') return [];
  return parseSeen(readSeenRaw(key));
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

function writeSeen(ids: string[], key: string = SEEN_KEY) {
  if (typeof window === 'undefined') return;
  try {
    // Cap so the seen-list can't grow unbounded as activity ids churn (matches the server's retention).
    const capped = ids.slice(-SEEN_CAP);
    window.localStorage.setItem(key, JSON.stringify(capped));
    // Defer so a caller inside another component's setState batch (e.g. the bell
    // toggle) doesn't synchronously setState in every useNotifications subscriber.
    queueMicrotask(() => window.dispatchEvent(new CustomEvent(SEEN_EVENT)));
  } catch { /* storage unavailable — non-fatal */ }
}

function readPendingFor(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const arr = JSON.parse(window.localStorage.getItem(key) ?? '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function writePendingFor(key: string, ids: string[]) {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(key, JSON.stringify(ids.slice(-SEEN_CAP))); } catch { /* storage unavailable — non-fatal */ }
}

let syncForUser: string | null = null;
/** Last successful server sync per account (epoch ms): focus re-syncs are throttled to this window. */
const lastSyncAt = new Map<string, number>();
const RESYNC_MS = 30_000;
/** One flush in flight per account; a second account's queue never waits on (or is dropped by) the first's. */
const flushInFlight = new Map<string, Promise<void>>();
let lastPendingToast = 0;
/** Ids marked read in this page load, by account. A sync that lands after its save succeeded must not wipe it back to unread. */
const markedThisLoad = new Map<string, string>();

/** POSTs one account's queued read ids to the server (in per-request chunks); ids stay queued
 *  (and read locally) until the server confirms each chunk. */
function flushPending(userId: string | null): Promise<void> {
  if (!userId) return Promise.resolve();
  const existing = flushInFlight.get(userId);
  if (existing) return existing;
  const key = pendingKey(userId);
  const run = (async () => {
    try {
      for (;;) {
        const ids = readPendingFor(key).slice(0, READ_POST_CHUNK);
        if (ids.length === 0) return;
        const res = await apiFetch('/api/notifications/read', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }),
        });
        if (!res.ok) throw new Error('read save failed');
        const done = new Set(ids);
        writePendingFor(key, readPendingFor(key).filter(id => !done.has(id)));
      }
    } catch {
      if (Date.now() - lastPendingToast > 60_000) {
        lastPendingToast = Date.now();
        toast.warning('Reads kept on this device only for now', { description: 'Marking read could not reach the server; it will retry automatically.' });
      }
    }
  })();
  flushInFlight.set(userId, run);
  void run.finally(() => { if (flushInFlight.get(userId) === run) flushInFlight.delete(userId); });
  return run;
}

function queuePending(ids: string[], userId: string | null) {
  if (ids.length === 0 || !userId) return;
  for (const id of ids) markedThisLoad.set(id, userId);
  const key = pendingKey(userId);
  writePendingFor(key, Array.from(new Set([...readPendingFor(key), ...ids])));
  void flushPending(userId);
}

/** Server sync of the account's read ids into its scoped local seen set (union: server ids,
 *  anything still queued offline for that account, this load's marks, and what this device
 *  already had — a re-sync never un-reads anything). Runs once per account per page load, then
 *  again on focus throttled to RESYNC_MS, so reads made on another machine land here without a
 *  reload. Another account sharing this browser starts from its own scoped set, never the
 *  previous account's, and never flushes the previous account's queued ids under its own token. */
async function syncReads(userId: string | null, force = false): Promise<void> {
  if (!userId || typeof window === 'undefined') return;
  if (syncForUser === userId && (!force || Date.now() - (lastSyncAt.get(userId) ?? 0) < RESYNC_MS)) return;
  syncForUser = userId;
  const key = pendingKey(userId);
  const seenKey = seenKeyFor(userId);
  try { window.localStorage.removeItem(LEGACY_PENDING_KEY); window.localStorage.removeItem(SEEN_KEY); } catch { /* storage unavailable */ }
  try {
    const res = await apiFetch('/api/notifications/reads');
    if (!res.ok) throw new Error('reads load failed');
    const data = await res.json().catch(() => null) as { ids?: unknown } | null;
    const serverIds = Array.isArray(data?.ids) ? data.ids.filter((x): x is string => typeof x === 'string') : [];
    const mineMarked = [...markedThisLoad].filter(([, u]) => u === userId).map(([id]) => id);
    writeSeen(Array.from(new Set([...readSeen(seenKey), ...serverIds, ...readPendingFor(key), ...mineMarked])), seenKey);
    lastSyncAt.set(userId, Date.now());
    void flushPending(userId);
  } catch {
    syncForUser = null;
    void flushPending(userId);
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

/** Pure — the underlying record a notification id belongs to. One work order surfaces under up to
 *  four producer ids (assigned-to-me `wo-mine-`, overdue `wo-overdue-`, awaiting sign-off
 *  `wo-signoff-`, activity tail `wo-`); counting or marking those as separate notifications
 *  inflated the badge and left sibling rows unread after a click (owner audit, 22 Dec 2026). */
export function entityKeyOf(id: string): string {
  const wo = /^(?:wo-mine-|wo-overdue-|wo-signoff-|wo-)(.+)$/.exec(id);
  return wo ? `wo:${wo[1]}` : id;
}

/** Pure — the given ids plus every sibling id in the universe belonging to the same entities. */
export function expandSiblingIds(ids: readonly string[], universe: readonly string[]): string[] {
  const wanted = new Set(ids.map(entityKeyOf));
  return Array.from(new Set([...ids, ...universe.filter(id => wanted.has(entityKeyOf(id)))]));
}

/** Pure — distinct entities in an id list that no seen id belongs to (an entity is read when
 *  any of its producer ids was marked, even before sibling expansion runs). */
export function countUnseenEntities(ids: readonly string[] | undefined, seen: ReadonlySet<string>): number {
  if (!ids) return 0;
  const seenEntities = new Set([...seen].map(entityKeyOf));
  const entities = new Set<string>();
  for (const id of ids) {
    const key = entityKeyOf(id);
    if (!seenEntities.has(key)) entities.add(key);
  }
  return entities.size;
}

/** Groups whose every backlog row is critical: any unseen id there makes the bell urgent. */
const CRITICAL_GROUPS: readonly BellGroup[] = ['sheq', 'workorders', 'tasks'];

const EMPTY_OP_BACKLOG: Record<OpGroup, string[]> = {
  pw: [], leave: [], overtime: [], sheq: [], workorders: [], signoff: [], tasks: [], feedback: [],
};

/** Share read status; syncs the account's server reads once per account per
 *  page load, re-syncs (throttled) and retries queued saves on focus. */
export function useNotificationReadState() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const seenKey = seenKeyFor(userId);
  const getSeenRaw = useCallback(() => readSeenRaw(seenKey), [seenKey]);
  const seenRaw = useSyncExternalStore(subscribeSeen, getSeenRaw, () => '');
  const seenSet = useMemo(() => new Set(parseSeen(seenRaw)), [seenRaw]);
  useEffect(() => {
    void syncReads(userId);
    const retry = () => { void syncReads(userId, true); void flushPending(userId); };
    window.addEventListener('focus', retry);
    return () => window.removeEventListener('focus', retry);
  }, [userId]);
  const markRead = useCallback((ids: string[]) => {
    writeSeen(Array.from(new Set([...readSeen(seenKey), ...ids])), seenKey);
    queuePending(ids, userId);
  }, [userId, seenKey]);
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

  // Every id any producer currently knows (loaded rows plus both backlogs): the universe the
  // entity-level read state is expanded over.
  const universe = useMemo(() => Array.from(new Set([
    ...merged.map(a => a.id),
    ...OP_GROUPS.flatMap(g => opBacklog[g] ?? []),
    ...myBacklog,
  ])), [merged, opBacklog, myBacklog]);

  // An entity is read when any of its producer ids was marked (sibling marks land together now,
  // but older seen sets may hold only one): expand the seen set over the universe.
  const effectiveSeen = useMemo(() => {
    const seenEntities = new Set<string>();
    for (const id of universe) if (seenSet.has(id)) seenEntities.add(entityKeyOf(id));
    if (seenEntities.size === 0) return seenSet;
    const out = new Set(seenSet);
    for (const id of universe) if (seenEntities.has(entityKeyOf(id))) out.add(id);
    return out;
  }, [seenSet, universe]);

  // One row per underlying record (first producer wins — your own jobs outrank the shared
  // queues, which outrank the activity tail, per the merge order above).
  const notifications = useMemo<Notification[]>(() => {
    const byEntity = new Map<string, Notification>();
    for (const a of merged) {
      const key = entityKeyOf(a.id);
      if (!byEntity.has(key)) byEntity.set(key, { ...a, unread: !effectiveSeen.has(a.id) });
    }
    return [...byEntity.values()];
  }, [merged, effectiveSeen]);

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
      out[g] = ids && ids.length > 0 ? countUnseenEntities(ids, effectiveSeen) : loadedUnread(g);
    }
    out.mywork = myBacklog.length > 0 ? countUnseenEntities(myBacklog, effectiveSeen) : loadedUnread('mywork');
    out.notices = noticeAlerts.filter(n => !effectiveSeen.has(n.id)).length;
    return out;
  }, [opBacklog, myBacklog, noticeAlerts, effectiveSeen, notifications]);

  // The badge counts distinct records, not producer ids: one work order in two queues is one
  // unread notification (its group headers still count their own queue's unseen entities).
  const unreadCount = useMemo(() => {
    const entities = new Set<string>();
    const addUnseen = (ids: readonly string[]) => { for (const id of ids) if (!effectiveSeen.has(id)) entities.add(entityKeyOf(id)); };
    for (const g of OP_GROUPS) addUnseen(opBacklog[g] ?? []);
    addUnseen(myBacklog);
    addUnseen(noticeAlerts.map(n => n.id));
    for (const n of notifications) if (n.unread) entities.add(entityKeyOf(n.id));
    return entities.size;
  }, [opBacklog, myBacklog, noticeAlerts, notifications, effectiveSeen]);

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

  // Marks expand to every sibling id of the same record, so one click settles the entity in
  // every queue and on every device (the panel's row click and check button both land here).
  const markReadExpanded = useCallback((ids: string[]) => {
    markRead(expandSiblingIds(ids, universe));
  }, [markRead, universe]);

  return { notifications, unreadCount, groupUnread, urgentUnread, loading, failed, markAllRead, markRead: markReadExpanded, totals, failedSources, retry, retryAll };
}

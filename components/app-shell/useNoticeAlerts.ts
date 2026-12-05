// components/app-shell/useNoticeAlerts.ts — folds active Noticeboard notices into the
// bell notification system (useNotifications merges this alongside useDashboardData's
// activity feed and useOperationalAlerts' pending-approval alerts). Previously the
// Noticeboard module had zero presence in the notification system at all — posting a
// notice notified nobody outside the Noticeboard page itself.
//
// Unlike useOperationalAlerts, this is NOT manager-gated — notices are for all
// employees. The one real per-audience filter available is `target_audience ===
// 'Management Only'`, checked the same way useOperationalAlerts checks manager-ness;
// the other target_audience values (Department Specific, Remote Workers, New Hires)
// have no backing employee attribute anywhere in this app to filter by, so those are
// shown to everyone rather than faking targeting the data model can't support.
'use client';

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiListScope } from '@/lib/apiListScope';
import { readShellData } from './readShellData';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { Bell, Pin, type LucideIcon } from '@/components/ui-system';
import { timeAgo, type ActivityItem, type SourceResult } from './useDashboardData';
import { getAllNotices } from '@/app/noticeboard/useNoticeboardData';
import type { Notice } from '@/app/noticeboard/types';

const PRIORITY_RANK: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };

function noticeStatus(priority: string): ActivityItem['status'] {
  if (priority === 'Critical') return 'critical';
  if (priority === 'Low') return 'normal';
  return 'pending';
}

function toActivityItem(n: Notice): ActivityItem {
  const icon: LucideIcon = n.is_pinned ? Pin : Bell;
  return {
    id: `notice-${n.id}`,
    href: `/noticeboard?open=${n.id}`,
    group: 'notices',
    action: n.title,
    module: 'Noticeboard',
    icon,
    time: timeAgo(n.date),
    timestamp: new Date(n.date).getTime(),
    status: noticeStatus(n.priority),
    user: n.author ?? undefined,
  };
}

/** Pure — filters out expired and (for non-managers) Management-Only notices, sorts
 *  pinned-first then by priority then by date descending. Exported so this shaping
 *  logic is directly testable without mocking fetch/auth. */
export function buildNoticeAlerts(
  notices: Notice[],
  isManager: boolean,
  now: Date = new Date(),
): { notices: Notice[]; alerts: ActivityItem[] } {
  const eligible = notices.filter(n => {
    if (n.expires_at && new Date(n.expires_at) < now) return false;
    if (n.target_audience === 'Management Only' && !isManager) return false;
    return true;
  });

  const sorted = [...eligible].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    const priorityDelta = (PRIORITY_RANK[a.priority] ?? 4) - (PRIORITY_RANK[b.priority] ?? 4);
    if (priorityDelta !== 0) return priorityDelta;
    return new Date(b.date).getTime() - new Date(a.date).getTime();
  });

  return { notices: sorted, alerts: sorted.map(toActivityItem) };
}

const NOTICE_REFRESH_MS = 60_000;

export function useNoticeAlerts({ enabled = true, refresh = true } = {}) {
  const { user, isAtLeast } = useAuth();
  const scope = useContext(ApiListScope);
  const isManager = isAtLeast('manager');
  const [notices, setNotices] = useState<Notice[]>([]);
  const [alerts, setAlerts] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(enabled && !!user);
  const [failed, setFailed] = useState(false);
  const [seenScope, setSeenScope] = useState(scope);
  if (seenScope !== scope) {
    setSeenScope(scope);
    setNotices([]); setAlerts([]); setLoading(enabled && !!user); setFailed(false);
  }
  // A retry re-runs the load below (same cancelled-guard, same shaping); single source, no per-source routing needed.
  const [reloadTick, setReloadTick] = useState(0);
  /** The pending reload is a silent background tick, not a manual retry. */
  const pendingReload = useRef<'initial' | 'quiet' | 'manual'>('initial');
  /** Consecutive quiet failures; the bell warning waits for the second one. */
  const quietFails = useRef(0);
  const reload = useCallback((quiet = false) => { pendingReload.current = quiet ? 'quiet' : 'manual'; setReloadTick(t => t + 1); }, []);
  const sources: SourceResult[] = user ? [{ source: 'notices', label: 'Notices', ok: !failed }] : [];

  const quietReload = useCallback(() => reload(true), [reload]);
  useAutoRefresh(quietReload, { every: NOTICE_REFRESH_MS, enabled: enabled && refresh && !!user });

  useEffect(() => {
    if (!enabled || !user) { setNotices([]); setAlerts([]); setLoading(false); return; }
    const mode = pendingReload.current;
    const quiet = mode === 'quiet';
    pendingReload.current = 'initial';
    if (!quiet) quietFails.current = 0;
    let cancelled = false;

    async function load() {
      try {
        const all = await readShellData(scope, '/api/notices?status=Active', mode === 'initial' ? NOTICE_REFRESH_MS : 0,
          () => getAllNotices({ status: 'Active' }));
        if (cancelled) return;
        const built = buildNoticeAlerts(all, isManager);
        setNotices(built.notices);
        setAlerts(built.alerts);
        setFailed(false);
        quietFails.current = 0;
      } catch {
        // A failed background refresh keeps the shown notices and stays silent
        // the first time; from the second failure in a row the bell says so.
        if (cancelled) return;
        if (!quiet || ++quietFails.current >= 2) {
          setFailed(true);
          if (!quiet) { setNotices([]); setAlerts([]); }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [enabled, user, isManager, reloadTick, scope]);

  return { notices, alerts, loading, failed, sources, reload };
}

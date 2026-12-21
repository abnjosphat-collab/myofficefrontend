// components/app-shell/useDashboardData.ts — live homepage stats + activity feed,
// derived from EXISTING backend endpoints (no mock data). Replaces the hardcoded
// KPI_DATA / RECENT_ACTIVITIES that used to live in app/page.tsx and modules.ts.
//
// Deliberately conservative about what counts as "real": every number here traces
// back to an actual API response. Metrics with no honest backing source (a safety
// "score", server/API/cache latency with no health-check endpoint) are NOT faked —
// see DASHBOARD_STATS in app/page.tsx for what's shown instead.
//
// This hook reads a handful of endpoints through the shared shell cache and
// derives everything client-side (the PPE expiry figure is server-counted). If/when
// a proper aggregation endpoint (e.g. GET /api/dashboard/stats) is deployed, swap
// the body of `load()` for a single fetch — the return shape here should stay the
// same so call sites don't need to change.
'use client';

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '@/lib/config';
import { useAuth } from '@/lib/auth-context';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { fetchOrNull } from './fetchOrNull';
import { readShellData } from './readShellData';
import { PAGE_CACHE_MAX_AGE_MS } from '@/lib/apiListCache';
import { ApiListScope } from '@/lib/apiListScope';
import {
  ClipboardPlus, AlertTriangle, type LucideIcon,
} from '@/components/ui-system';

export interface DashboardStats {
  employeeCount: number | null;
  activeWorkOrders: number | null;
  openBreakdowns: number | null;
  /** Pending overtime approvals. Null when unasked (not manager+) or the source failed; `approvalsAsked` tells the two apart. */
  pendingOvertime: number | null;
  /** Pending leave approvals, same contract as pendingOvertime. */
  pendingLeave: number | null;
  /** Active PPE records expired or expiring within 30 days (server-counted). */
  ppeExpiring: number | null;
  /** Whether the approval queues were asked at all (manager+ accounts only, like the bell). */
  approvalsAsked: boolean;
}

/** Which bell group an activity item belongs to. Producers tag it; the bell reads it; the dashboard page ignores it. */
export type AlertGroup = 'pw' | 'leave' | 'overtime' | 'sheq' | 'workorders' | 'signoff' | 'mywork' | 'tasks' | 'feedback' | 'notices' | 'activity';

/**
 * One bell-feeding fetch and whether it answered. Unasked (role-gated)
 * sources are absent from the list, never present with ok: false.
 */
export interface SourceResult { source: string; label: string; ok: boolean }

/** The two dashboard endpoints that feed the bell (the stats endpoints don't — a failed stat is not a bell warning). */
export type DashActivitySource = 'activity-workorders' | 'activity-breakdowns';

export interface ActivityItem {
  id: string;
  action: string;
  module: string;
  icon: LucideIcon;
  time: string;
  timestamp: number;
  status: 'critical' | 'pending' | 'normal';
  user?: string;
  /** Bell grouping key — set by the producer, read only by the bell. */
  group?: AlertGroup;
  /** Where the bell row goes — every alert lands on its record (U3.1 link map). */
  href: string;
  /** What the destination offers (e.g. "Review and sign"); shown only where the row names an action. */
  actionLabel?: string;
}

const EMPTY_STATS: DashboardStats = {
  employeeCount: null, activeWorkOrders: null, openBreakdowns: null,
  pendingOvertime: null, pendingLeave: null, ppeExpiring: null, approvalsAsked: false,
};

export function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'}`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'}`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

// The fields this hook reads from each endpoint (all optional: a partial row must not break the homepage).
interface WorkOrderStats { pending?: number; in_progress?: number }
interface EmployeeRow { archived?: boolean | null }
interface BreakdownOverview { metrics?: { open_breakdowns?: number } }
interface PpeStatsSummary { expiring_soon?: number; expired?: number }
interface WorkOrderRow { id: number | string; work_order_number?: string | null; job_request_details?: string | null; created_at?: string | null; date_raised?: string | null; status?: string | null; requested_by?: string }
interface BreakdownRow { id: number | string; machine_name?: string | null; machine_id?: string | null; created_at?: string | null; breakdown_date?: string | null; priority?: string | null; artisan_name?: string }

interface DashboardLoadResult { stats: DashboardStats; activity: ActivityItem[]; activityFailed: boolean }

// The dashboard and notification shell can mount together or on separate routes.
const DASH_URLS = {
  employees: `${API_BASE}/api/employees?view=lookup`,
  woStats: `${API_BASE}/api/maintenance/work-orders/stats/summary`,
  breakdownOverview: `${API_BASE}/api/breakdowns/dashboard/overview`,
  // Only the newest 6 are ever shown (sliced below) — no reason to pull
  // the entire table over the wire on every page load.
  workOrders: `${API_BASE}/api/maintenance/work-orders?limit=6`,
  breakdowns: `${API_BASE}/api/breakdowns/get-breakdowns?limit=6`,
  // Pending-approval counts. Same URLs the bell reads, so the shared shell
  // cache answers both from one fetch. Asked only for manager+ (below).
  overtimePending: `${API_BASE}/api/overtime?status=pending`,
  leavePending: `${API_BASE}/api/leaves?status=pending`,
  // Server-counted PPE expiry figure — one small JSON answer, not the register.
  ppeStats: `${API_BASE}/api/ppe/stats/summary`,
};

/** One answer per endpoint, loosely typed at the boundary; buildDash re-asserts each shape. */
export interface DashRaw {
  employees: unknown;
  woStats: unknown;
  breakdownOverview: unknown;
  workOrders: unknown;
  breakdowns: unknown;
  overtimePending: unknown;
  leavePending: unknown;
  ppeStats: unknown;
}

const DASH_FETCH = {
  employees: () => fetchOrNull<unknown[]>(DASH_URLS.employees),
  woStats: () => fetchOrNull<WorkOrderStats>(DASH_URLS.woStats),
  breakdownOverview: () => fetchOrNull<BreakdownOverview>(DASH_URLS.breakdownOverview),
  workOrders: () => fetchOrNull<WorkOrderRow[]>(DASH_URLS.workOrders),
  breakdowns: () => fetchOrNull<BreakdownRow[] | { data?: BreakdownRow[] }>(DASH_URLS.breakdowns),
  overtimePending: () => fetchOrNull<unknown[]>(DASH_URLS.overtimePending),
  leavePending: () => fetchOrNull<unknown[]>(DASH_URLS.leavePending),
  ppeStats: () => fetchOrNull<PpeStatsSummary>(DASH_URLS.ppeStats),
};

const DASHBOARD_REFRESH_MS = 120_000;

function readDashboardSource(scope: string | null, source: keyof DashRaw, maxAge: number): Promise<unknown> {
  return readShellData<unknown>(scope, DASH_URLS[source], maxAge, DASH_FETCH[source]).catch(() => null);
}

async function loadDashboardData(scope: string | null, approvalsAsked: boolean): Promise<DashRaw> {
  const read = (source: keyof DashRaw) => readDashboardSource(scope, source, PAGE_CACHE_MAX_AGE_MS);
  // Approval queues are manager+ (the bell asks the same way); unasked reads
  // as an empty answer here and is told apart by `approvalsAsked` in buildDash.
  const [employees, woStats, breakdownOverview, workOrders, breakdowns, overtimePending, leavePending, ppeStats] = await Promise.all([
    read('employees'), read('woStats'),
    read('breakdownOverview'), read('workOrders'), read('breakdowns'),
    approvalsAsked ? read('overtimePending') : Promise.resolve<unknown>([]),
    approvalsAsked ? read('leavePending') : Promise.resolve<unknown>([]),
    read('ppeStats'),
  ]);
  return { employees, woStats, breakdownOverview, workOrders, breakdowns, overtimePending, leavePending, ppeStats };
}

/** Pure — whether each bell-feeding dashboard endpoint answered. */
export function dashActivitySources(raw: DashRaw): SourceResult[] {
  return [
    { source: 'activity-workorders', label: 'Work order activity', ok: raw.workOrders !== null },
    { source: 'activity-breakdowns', label: 'Breakdown activity', ok: raw.breakdowns !== null },
  ];
}

/** Pure — stats + activity from one answer per endpoint. Shared by the initial load and per-source retries. */
function buildDash(raw: DashRaw, approvalsAsked: boolean): DashboardLoadResult {
  const employees = raw.employees as EmployeeRow[] | null;
  const woStats = raw.woStats as WorkOrderStats | null;
  const breakdownOverview = raw.breakdownOverview as BreakdownOverview | null;
  const ppeStats = raw.ppeStats as PpeStatsSummary | null;
  const workOrders = raw.workOrders as WorkOrderRow[] | null;
  const breakdowns = raw.breakdowns as BreakdownRow[] | { data?: BreakdownRow[] } | null;

  // The register keeps departures as archived rows — the homepage counts
  // active team members only, matching the personnel register's Active staff
  // view (summarise) and the shared useEmployees lookup.
  const employeeCount = Array.isArray(employees)
    ? employees.filter(e => e?.archived !== true).length
    : null;

  const activeWorkOrders = woStats
    ? (woStats.pending ?? 0) + (woStats.in_progress ?? 0)
    : null;

  const openBreakdowns = breakdownOverview?.metrics?.open_breakdowns ?? null;

  // Pending-approval counts are list lengths (the answers are already fetched
  // for the bell); unasked (not manager+) stays null so the tile hides instead
  // of implying an empty queue, and a failed answer is null = "No data".
  const pendingOvertime = approvalsAsked ? (Array.isArray(raw.overtimePending) ? raw.overtimePending.length : null) : null;
  const pendingLeave = approvalsAsked ? (Array.isArray(raw.leavePending) ? raw.leavePending.length : null) : null;

  // PPE expiring = already expired + due within 30 days, server-counted.
  const ppeExpiring = ppeStats && typeof ppeStats.expiring_soon === 'number' && typeof ppeStats.expired === 'number'
    ? ppeStats.expiring_soon + ppeStats.expired
    : null;

  // Activity feed: merge the newest work orders + breakdowns into one timeline.
  const woItems: ActivityItem[] = Array.isArray(workOrders)
    ? workOrders.slice(0, 6).map(w => ({
      id: `wo-${w.id}`,
      href: `/maintenance?open=${w.id}`,
      group: 'activity',
      action: `Work order ${w.work_order_number ? `#${w.work_order_number}` : ''} — ${w.job_request_details || 'raised'}`.slice(0, 80),
      module: 'Maintenance',
      icon: ClipboardPlus,
      time: timeAgo(w.created_at || w.date_raised),
      timestamp: new Date(w.created_at || w.date_raised || 0).getTime(),
      status: w.status === 'pending' ? 'pending' : 'normal',
      user: w.requested_by,
    }))
    : [];

  const breakdownRecords: BreakdownRow[] = Array.isArray(breakdowns) ? breakdowns : (breakdowns?.data ?? []);
  const bdItems: ActivityItem[] = Array.isArray(breakdownRecords)
    ? breakdownRecords.slice(0, 6).map(b => ({
      id: `bd-${b.id}`,
      href: `/breakdowns?open=${b.id}`,
      group: 'activity',
      action: `Breakdown reported — ${b.machine_name || b.machine_id || 'equipment'}`,
      module: 'Breakdowns',
      icon: AlertTriangle,
      time: timeAgo(b.created_at || b.breakdown_date),
      timestamp: new Date(b.created_at || b.breakdown_date || 0).getTime(),
      status: (b.priority === 'critical' || b.priority === 'high') ? 'critical' : 'normal',
      user: b.artisan_name,
    }))
    : [];

  const activity = [...woItems, ...bdItems]
    .filter(i => i.timestamp > 0)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 8);

  return {
    stats: { employeeCount, activeWorkOrders, openBreakdowns, pendingOvertime, pendingLeave, ppeExpiring, approvalsAsked },
    activity,
    // A null response means the request failed (safeJson swallows it); an empty feed is a valid answer.
    activityFailed: workOrders === null || breakdowns === null,
  };
}

export function useDashboardData() {
  const scope = useContext(ApiListScope);
  const { isAtLeast } = useAuth();
  const approvalsAsked = isAtLeast('manager');
  const [snapshot, setSnapshot] = useState<{ scope: string | null; raw: DashRaw } | null>(null);
  const raw = snapshot?.scope === scope ? snapshot.raw : null;
  const result = useMemo(() => raw ? buildDash(raw, approvalsAsked) : null, [raw, approvalsAsked]);
  const sources = useMemo(() => raw ? dashActivitySources(raw) : [], [raw]);

  /** Re-fetch one bell-feeding endpoint (a bell Retry); other endpoints keep their answers. */
  const reloadSource = useCallback(async (source: DashActivitySource) => {
    const field = source === 'activity-workorders' ? 'workOrders' : 'breakdowns';
    const value = await readDashboardSource(scope, field, 0);
    setSnapshot(prev => prev?.scope === scope ? { scope, raw: { ...prev.raw, [field]: value } } : prev);
  }, [scope]);

  /** Consecutive quiet failures per endpoint; a source is named from its second one. */
  const quietFails = useRef<Record<string, number>>({});

  /** Re-fetch every endpoint (a background tick): successes merge over the last
   *  good answers, failures keep them — until the second failure in a row, when
   *  the source is honestly named as failed. */
  const reloadAllQuiet = useCallback(async () => {
    if (!raw) return;
    const fresh = await loadDashboardData(scope, approvalsAsked);
    const updates: Partial<DashRaw> = {};
    for (const key of Object.keys(fresh) as (keyof DashRaw)[]) {
      if (fresh[key] != null) {
        updates[key] = fresh[key];
        quietFails.current[key] = 0;
      } else {
        quietFails.current[key] = (quietFails.current[key] ?? 0) + 1;
        if (quietFails.current[key] >= 2) updates[key] = null;
      }
    }
    setSnapshot(prev => prev?.scope === scope ? { scope, raw: { ...prev.raw, ...updates } } : prev);
  }, [scope, raw, approvalsAsked]);

  useAutoRefresh(reloadAllQuiet, { every: DASHBOARD_REFRESH_MS });

  useEffect(() => {
    let cancelled = false;

    quietFails.current = {};
    void loadDashboardData(scope, approvalsAsked).then(raw => {
      if (!cancelled) setSnapshot({ scope, raw });
    });
    return () => { cancelled = true; };
  }, [scope, approvalsAsked]);

  return {
    stats: result?.stats ?? EMPTY_STATS,
    activity: result?.activity ?? [],
    loading: raw === null,
    activityFailed: result?.activityFailed ?? false,
    sources,
    reloadSource,
  };
}

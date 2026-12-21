import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDashboardData } from './useDashboardData';
import { useOperationalAlerts } from './useOperationalAlerts';
import { useNoticeAlerts } from './useNoticeAlerts';
import { useMyWorkAlerts } from './useMyWorkAlerts';
import { countUnseen, useNotifications, type Notification } from './useNotifications';

vi.mock('./useDashboardData', () => ({ useDashboardData: vi.fn() }));
vi.mock('./useOperationalAlerts', () => ({
  useOperationalAlerts: vi.fn(),
  OP_GROUPS: ['pw', 'leave', 'overtime', 'sheq', 'workorders', 'tasks'],
}));
vi.mock('./useNoticeAlerts', () => ({ useNoticeAlerts: vi.fn() }));
vi.mock('./useMyWorkAlerts', () => ({ useMyWorkAlerts: vi.fn() }));
vi.mock('@/lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 'test-user' } }) }));

import { apiFetch } from '@/lib/apiClient';
const apiMock = vi.mocked(apiFetch);
const jsonRes = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

const dashMock = vi.mocked(useDashboardData);
const opMock = vi.mocked(useOperationalAlerts);
const noticeMock = vi.mocked(useNoticeAlerts);
const myWorkMock = vi.mocked(useMyWorkAlerts);
const reloadDash = vi.fn();
const reloadOp = vi.fn();
const reloadOps = vi.fn();
const reloadNotices = vi.fn();
const reloadMyWork = vi.fn();

const item = (id: string, group: Notification['group']) => ({
  id, group, action: id, module: 'M', icon: (() => null) as never,
  time: '', timestamp: 1, status: 'normal' as const, href: '/x',
});

const OP_TOTALS = {
  pw: { total: 1, shown: 1 }, leave: { total: 7, shown: 5 }, overtime: { total: 0, shown: 0 },
  sheq: { total: 2, shown: 2 }, workorders: { total: 0, shown: 0 }, signoff: { total: 0, shown: 0 }, tasks: { total: 3, shown: 3 },
  feedback: { total: 0, shown: 0 },
};

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  apiMock.mockResolvedValue(jsonRes({ ids: [] }));
  dashMock.mockReturnValue({
    stats: { employeeCount: null, activeWorkOrders: null, openBreakdowns: null, pendingOvertime: null, pendingLeave: null, ppeExpiring: null, approvalsAsked: false },
    activity: [item('wo-1', 'activity')], loading: false, activityFailed: false,
    sources: [
      { source: 'activity-workorders', label: 'Work order activity', ok: true },
      { source: 'activity-breakdowns', label: 'Breakdown activity', ok: false },
    ],
    reloadSource: reloadDash,
  });
  opMock.mockReturnValue({
    alerts: [item('leave-1', 'leave'), item('leave-2', 'leave')], loading: false, failed: false, totals: OP_TOTALS,
    backlogIdsByGroup: {
      pw: [], leave: ['leave-1', 'leave-2', 'leave-3', 'leave-4', 'leave-5', 'leave-6', 'leave-7'],
      overtime: [], sheq: ['sheq-1', 'sheq-2'], workorders: [], signoff: [], tasks: [], feedback: [],
    },
    sources: [
      { source: 'leave', label: 'Leave approvals', ok: true },
      { source: 'overtime', label: 'Overtime approvals', ok: false },
    ],
    reloadSource: reloadOp,
    reloadSources: reloadOps,
  });
  noticeMock.mockReturnValue({
    notices: [], alerts: [item('notice-1', 'notices')], loading: false, failed: false,
    sources: [{ source: 'notices', label: 'Notices', ok: true }], reload: reloadNotices,
  });
  myWorkMock.mockReturnValue({
    alerts: [], loading: false, failed: false, total: { total: 0, shown: 0 }, backlogIds: [],
    sources: [], reloadSource: reloadMyWork,
  });
});

describe('useNotifications totals and merge (U3.2)', () => {
  // Runs first: the server sync is once-per-page-load by design.
  it('syncs the account server reads on first load', async () => {
    apiMock.mockImplementation(async (path: string) => jsonRes(path.includes('/reads') ? { ids: ['leave-1'] } : { saved: 1 }));
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications.find(n => n.id === 'leave-1')?.unread).toBe(false));
    // Exact over the backlog: leave 6 unseen of 7 (leave-1 read), sheq 2 unseen
    // behind the slice, notice 1, activity tail 1.
    expect(result.current.groupUnread.leave).toBe(6);
    expect(result.current.unreadCount).toBe(10);
    expect(result.current.urgentUnread).toBe(true);
  });

  it('merges backlog totals with the unsliced notice count', () => {
    const { result } = renderHook(() => useNotifications());
    expect(result.current.totals.leave).toEqual({ total: 7, shown: 5 });
    expect(result.current.totals.sheq).toEqual({ total: 2, shown: 2 });
    expect(result.current.totals.notices).toEqual({ total: 1, shown: 1 });
  });

  it('orders approvals first, then notices, then activity', () => {
    const { result } = renderHook(() => useNotifications());
    expect(result.current.notifications.map(n => n.id)).toEqual(['leave-1', 'leave-2', 'notice-1', 'wo-1']);
  });

  it('marks one row read on click and all on mark-all', async () => {
    const { result } = renderHook(() => useNotifications());
    expect(result.current.unreadCount).toBe(11);
    act(() => { result.current.markRead(['leave-1']); });
    await waitFor(() => expect(result.current.unreadCount).toBe(10));
    await waitFor(() => expect(apiMock.mock.calls.some(([p, init]) => String(p).includes('/api/notifications/read') && (JSON.parse(String((init as RequestInit | undefined)?.body ?? '{}')).ids as string[]).includes('leave-1'))).toBe(true));
    expect(result.current.notifications.find(n => n.id === 'leave-1')?.unread).toBe(false);
    act(() => { result.current.markAllRead(); });
    await waitFor(() => expect(result.current.unreadCount).toBe(0));
  });
});

describe('useNotifications failures and retry (U3.3)', () => {
  it('merges failed sources in feed order', () => {
    const { result } = renderHook(() => useNotifications());
    expect(result.current.failedSources).toEqual([
      { source: 'overtime', label: 'Overtime approvals', ok: false },
      { source: 'activity-breakdowns', label: 'Breakdown activity', ok: false },
    ]);
  });

  it('routes each retry to the hook that owns the source', () => {
    const { result } = renderHook(() => useNotifications());
    result.current.retry('overtime');
    result.current.retry('notices');
    result.current.retry('activity-breakdowns');
    expect(reloadOp).toHaveBeenCalledWith('overtime');
    expect(reloadNotices).toHaveBeenCalledTimes(1);
    expect(reloadDash).toHaveBeenCalledWith('activity-breakdowns');
  });

  it('retryAll rebuilds failed operational groups together and routes the rest', async () => {
    const { result } = renderHook(() => useNotifications());
    await act(async () => { await result.current.retryAll(); });
    expect(reloadOps).toHaveBeenCalledWith(['overtime']);
    expect(reloadOp).not.toHaveBeenCalled();
    expect(reloadDash).toHaveBeenCalledWith('activity-breakdowns');
  });

  it('ignores an unknown source key', () => {
    const { result } = renderHook(() => useNotifications());
    result.current.retry('bogus');
    expect(reloadOp).not.toHaveBeenCalled();
    expect(reloadDash).not.toHaveBeenCalled();
    expect(reloadNotices).not.toHaveBeenCalled();
  });
});
describe('useNotifications assigned-to-me (M8)', () => {
  it('surfaces your own jobs first, with their backlog total', () => {
    myWorkMock.mockReturnValue({
      alerts: [{ id: 'mine-1', group: 'mywork', action: 'mine-1', module: 'M', icon: (() => null), time: '', timestamp: 1, status: 'pending', href: '/x' }],
      loading: false, failed: false, total: { total: 3, shown: 1 }, backlogIds: ['mine-1', 'mine-2', 'mine-3'],
      sources: [{ source: 'mywork', label: 'Assigned to me', ok: true }], reloadSource: reloadMyWork,
    });
    const { result } = renderHook(() => useNotifications());
    expect(result.current.notifications.map(n => n.id)).toEqual(['mine-1', 'leave-1', 'leave-2', 'notice-1', 'wo-1']);
    expect(result.current.totals.mywork).toEqual({ total: 3, shown: 1 });
  });

  it('names a failed mywork source first and routes its retry', () => {
    myWorkMock.mockReturnValue({
      alerts: [], loading: false, failed: true, total: { total: 0, shown: 0 }, backlogIds: [],
      sources: [{ source: 'mywork', label: 'Assigned to me', ok: false }], reloadSource: reloadMyWork,
    });
    const { result } = renderHook(() => useNotifications());
    expect(result.current.failed).toBe(true);
    expect(result.current.failedSources[0]).toEqual({ source: 'mywork', label: 'Assigned to me', ok: false });
    result.current.retry('mywork');
    expect(reloadMyWork).toHaveBeenCalledTimes(1);
  });
});

describe('countUnseen', () => {
  it('counts unseen backlog ids exactly, including behind the shown slice', () => {
    expect(countUnseen(['a', 'b', 'c'], new Set(['a']))).toBe(2);
    expect(countUnseen(['a', 'b'], new Set(['a', 'b']))).toBe(0);
    expect(countUnseen([], new Set())).toBe(0);
    expect(countUnseen(undefined, new Set())).toBe(0);
  });
});

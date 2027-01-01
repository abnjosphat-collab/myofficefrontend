import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchOrNull } from './fetchOrNull';
import { useDashboardData } from './useDashboardData';
import { ApiListScope } from '@/lib/apiListScope';
import { invalidateApiLists, PAGE_CACHE_MAX_AGE_MS } from '@/lib/apiListCache';
import { createElement, type PropsWithChildren } from 'react';

vi.mock('./fetchOrNull', () => ({ fetchOrNull: vi.fn() }));

const authState = vi.hoisted(() => ({ signedIn: true }));
vi.mock('@/lib/auth-context', () => ({
  // The approval gate is now "profile loaded", not role-based: isAtLeast stays false here on
  // purpose, so a passing run proves a viewer-level account still gets its tiles asked.
  useAuth: () => ({ profile: authState.signedIn ? { id: 'u1', role: 'viewer' } : null, isAtLeast: () => false }),
}));

const fetchMock = vi.mocked(fetchOrNull);

beforeEach(() => {
  vi.clearAllMocks();
  authState.signedIn = true;
  invalidateApiLists();
  fetchMock.mockImplementation((async (url: string) => {
    const u = String(url);
    if (u.includes('/api/maintenance/work-orders?limit=6')) {
      return [{ id: 7, work_order_number: 'WO-7', job_request_details: 'Fix belt', created_at: '2026-10-17T10:00:00Z', status: 'pending', requested_by: 'Ann' }];
    }
    if (u.includes('/api/breakdowns/get-breakdowns')) {
      return [{ id: 9, machine_name: 'Pump 3', created_at: '2026-10-17T10:00:00Z', priority: 'high', artisan_name: 'Bob' }];
    }
    if (u.includes('/api/employees')) return [];
    if (u.includes('/api/ppe/stats/summary')) return { expiring_soon: 2, expired: 1 };
    if (u.includes('/api/overtime?status=pending')) return [{ id: 1 }, { id: 2 }];
    if (u.includes('/api/leaves?status=pending')) return [{ id: 1 }];
    if (u.includes('/summary')) return { pending: 0, in_progress: 0 };
    if (u.includes('/overview')) return { metrics: {} };
    return [];
  }) as never);
});

describe('dashboard navigation', () => {
  it('shares five reads across consumers, reuses them after navigation, and refreshes after expiry', async () => {
    const clock = vi.spyOn(Date, 'now');
    const started = new Date('2026-12-05T10:00:00Z').getTime();
    clock.mockReturnValue(started);
    const wrapper = ({ children }: PropsWithChildren) => createElement(ApiListScope.Provider, { value: 'engineering' }, children);
    const mount = () => renderHook(() => useDashboardData(), { wrapper });
    try {
      const first = mount();
      const second = mount();
      await waitFor(() => expect(second.result.current.loading).toBe(false));
      expect(fetchMock).toHaveBeenCalledTimes(5);
      first.unmount();
      second.unmount();
      const reopened = mount();
      await waitFor(() => expect(reopened.result.current.loading).toBe(false));
      expect(fetchMock).toHaveBeenCalledTimes(5);
      reopened.unmount();
      clock.mockReturnValue(started + PAGE_CACHE_MAX_AGE_MS);
      const expired = mount();
      await waitFor(() => expect(expired.result.current.loading).toBe(false));
      expect(fetchMock).toHaveBeenCalledTimes(10);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('useDashboardData approval and PPE figures', () => {
  it('counts pending overtime and leave, and PPE due and near due separately', async () => {
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.stats.approvalsAsked).toBe(true);
    expect(result.current.stats.pendingOvertime).toBe(2);
    expect(result.current.stats.pendingLeave).toBe(1);
    expect(result.current.stats.ppeDue).toBe(1);
    expect(result.current.stats.ppeNearDue).toBe(2);
  });

  it('asks the approval queues for a viewer-level signed-in account', async () => {
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.stats.approvalsAsked).toBe(true);
    expect(result.current.stats.pendingOvertime).toBe(2);
    expect(result.current.stats.pendingLeave).toBe(1);
    const asked = fetchMock.mock.calls.map(c => String(c[0]));
    expect(asked.some(u => u.includes('/api/overtime?status=pending'))).toBe(true);
    expect(asked.some(u => u.includes('/api/leaves?status=pending'))).toBe(true);
  });

  it('does not ask the approval queues before a profile has loaded', async () => {
    authState.signedIn = false;
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.stats.approvalsAsked).toBe(false);
    expect(result.current.stats.pendingOvertime).toBeNull();
    expect(result.current.stats.pendingLeave).toBeNull();
    const asked = fetchMock.mock.calls.map(c => String(c[0]));
    expect(asked.some(u => u.includes('/api/overtime?status=pending'))).toBe(false);
    expect(asked.some(u => u.includes('/api/leaves?status=pending'))).toBe(false);
  });
});

describe('useDashboardData activity link map (U3.1)', () => {
  it('links work-order and breakdown activity to their records', async () => {
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    const hrefOf = (id: string) => result.current.activity.find(a => a.id === id)?.href;
    expect(hrefOf('wo-7')).toBe('/maintenance?open=7');
    expect(hrefOf('bd-9')).toBe('/breakdowns?open=9');
    expect(result.current.activityFailed).toBe(false);
  });
});

describe('useDashboardData sources and retry (U3.3)', () => {
  const mockFeeds = (bd: () => unknown) => fetchMock.mockImplementation((async (url: string) => {
    const u = String(url);
    if (u.includes('/api/maintenance/work-orders?limit=6')) {
      return [{ id: 7, work_order_number: 'WO-7', job_request_details: 'Fix belt', created_at: '2026-10-17T10:00:00Z', status: 'pending', requested_by: 'Ann' }];
    }
    if (u.includes('/api/breakdowns/get-breakdowns')) return bd();
    if (u.includes('/api/employees')) return [];
    if (u.includes('/api/ppe/stats/summary')) return { expiring_soon: 0, expired: 0 };
    if (u.includes('/summary')) return { pending: 0, in_progress: 0 };
    if (u.includes('/overview')) return { metrics: {} };
    return [];
  }) as never);

  it('reports the two bell-feeding endpoints', async () => {
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.sources).toEqual([
      { source: 'activity-workorders', label: 'Work order activity', ok: true },
      { source: 'activity-breakdowns', label: 'Breakdown activity', ok: true },
    ]);
  });

  it('names the failed feed when breakdowns cannot be read', async () => {
    mockFeeds(() => null);
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.activityFailed).toBe(true);
    expect(result.current.sources[1]).toEqual({ source: 'activity-breakdowns', label: 'Breakdown activity', ok: false });
    expect(result.current.activity.some(a => a.id === 'bd-9')).toBe(false);
  });

  it('reloadSource re-fires only that feed and keeps the other answers', async () => {
    const box: { bd: unknown } = { bd: null };
    mockFeeds(() => box.bd);
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    const callsFor = (part: string) => fetchMock.mock.calls.filter(([url]) => String(url).includes(part)).length;
    box.bd = [{ id: 9, machine_name: 'Pump 3', created_at: '2026-10-17T10:00:00Z', priority: 'high', artisan_name: 'Bob' }];
    await act(async () => { await result.current.reloadSource('activity-breakdowns'); });
    await waitFor(() => expect(result.current.activity.some(a => a.id === 'bd-9')).toBe(true));
    expect(callsFor('/api/breakdowns/get-breakdowns')).toBe(2);
    expect(callsFor('/api/maintenance/work-orders?limit=6')).toBe(1);
    expect(callsFor('/api/employees')).toBe(0); // the team count was removed with the old Operations tiles
    expect(result.current.activityFailed).toBe(false);
  });
});

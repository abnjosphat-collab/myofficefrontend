import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolsNotifications } from '@/app/tools/ToolsNotifications';
import { playSound } from '@/lib/notificationSound';
import { ShellNotifications, bellHasUrgentUnread, bellLabel, bellRowLabel, bellTimeText, bellVisibleItems, failedNoticeCopy, failedSourcesTitle, groupBellItems, groupCountText } from './ShellNotifications';
import { useNotifications, type BellGroup, type BellTotals, type Notification } from './useNotifications';

vi.mock('./useNotifications', () => ({ useNotifications: vi.fn() }));
vi.mock('@/lib/notificationSound', () => ({
  useSoundPrefs: () => ({ muted: false, voice: 'chime' }),
  playSound: vi.fn(),
}));
const hook = vi.mocked(useNotifications);
const retryAllSpy = vi.fn();
const markReadSpy = vi.fn();
const playSpy = vi.mocked(playSound);

const n = (id: string, group: Notification['group']): Notification => ({
  id, group, action: id, module: 'M', icon: (() => null) as never,
  time: '', timestamp: 1, status: 'normal', href: '/x', unread: true,
});

const emptyTotals = (): BellTotals => ({
  pw: { total: 0, shown: 0 }, leave: { total: 0, shown: 0 }, overtime: { total: 0, shown: 0 },
  sheq: { total: 0, shown: 0 }, workorders: { total: 0, shown: 0 }, signoff: { total: 0, shown: 0 }, mywork: { total: 0, shown: 0 }, tasks: { total: 0, shown: 0 },
  notices: { total: 0, shown: 0 }, feedback: { total: 0, shown: 0 },
});

describe('groupBellItems', () => {
  it('orders groups by source, omits empties, excludes the activity tail', () => {
    const items = [n('wo-1', 'activity'), n('leave-2', 'leave'), n('leave-1', 'leave'), n('notice-1', 'notices')];
    const groups = groupBellItems(items);
    expect(groups.map(g => g.group)).toEqual(['leave', 'notices']);
    expect(groups[0].items.map(i => i.id)).toEqual(['leave-2', 'leave-1']);
  });

  it('returns no groups for activity-only items', () => {
    expect(groupBellItems([n('wo-1', 'activity'), n('bd-2', undefined)])).toEqual([]);
  });

  it('puts your own jobs first, then approvals and sign-off (M8)', () => {
    const items = [n('leave-1', 'leave'), n('mine-1', 'mywork'), n('sign-1', 'signoff'), n('od-1', 'workorders')];
    expect(groupBellItems(items).map(g => g.group)).toEqual(['mywork', 'leave', 'workorders', 'signoff']);
  });
});

describe('bellVisibleItems', () => {
  it('keeps only unread rows, in feed order', () => {
    const items = [{ ...n('a', 'leave'), unread: true }, { ...n('b', 'leave'), unread: false }, { ...n('c', 'activity'), unread: true }];
    expect(bellVisibleItems(items).map(i => i.id)).toEqual(['a', 'c']);
    expect(bellVisibleItems([])).toEqual([]);
  });
});

describe('groupCountText', () => {
  it('names the backlog only when the slice hides rows', () => {
    expect(groupCountText(12, 5)).toBe('showing 5 of 12');
    expect(groupCountText(5, 5)).toBe('5');
    expect(groupCountText(0, 0)).toBe('0');
  });
});

describe('failedSourcesTitle', () => {
  const src = (label: string) => ({ source: label, label, ok: false });
  it('joins one, two and three names in words', () => {
    expect(failedSourcesTitle([src('Notices')])).toBe('Notices could not be loaded');
    expect(failedSourcesTitle([src('Overtime approvals'), src('Notices')])).toBe('Overtime approvals and Notices could not be loaded');
    expect(failedSourcesTitle([src('Leave approvals'), src('Overtime approvals'), src('Notices')])).toBe(
      'Leave approvals, Overtime approvals and Notices could not be loaded',
    );
  });
});

describe('failedNoticeCopy', () => {
  const src = (label: string) => ({ source: label, label, ok: false });
  it('names up to three failed sources in the title', () => {
    expect(failedNoticeCopy([src('Notices')])).toEqual({
      title: 'Notices could not be loaded', detail: 'What you see below may be incomplete.',
    });
    expect(failedNoticeCopy([src('Leave approvals'), src('Overtime approvals'), src('Notices')]).title)
      .toBe('Leave approvals, Overtime approvals and Notices could not be loaded');
  });

  it('collapses a wall of failures to a short title with the names in the detail', () => {
    const copy = failedNoticeCopy([src('A'), src('B'), src('C'), src('D')]);
    expect(copy.title).toBe('Some notifications could not be loaded');
    expect(copy.detail).toBe('A, B, C, D could not be loaded. What you see below may be incomplete.');
  });
});

describe('ShellNotifications failure panel', () => {
  beforeEach(() => { hook.mockReset(); retryAllSpy.mockReset(); });

  it('offers one Retry for every failed source, not one button per source', () => {
    const src = (label: string) => ({ source: label, label, ok: false });
    hook.mockReturnValue({
      notifications: [], unreadCount: 0, groupUnread: {} as Record<BellGroup, number>, urgentUnread: false,
      loading: false, failed: true, markAllRead: () => {}, markRead: () => {},
      totals: emptyTotals(),
      failedSources: [src('leave'), src('overtime'), src('sheq'), src('notices')],
      retry: async () => {}, retryAll: retryAllSpy,
    });
    render(<ShellNotifications />);
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    const buttons = screen.getAllByRole('button', { name: 'Retry' });
    expect(buttons).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Retry leave/ })).toBeNull();
    fireEvent.click(buttons[0]);
    expect(retryAllSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores a second Retry tap while the first retry is still running', async () => {
    const src = (label: string) => ({ source: label, label, ok: false });
    retryAllSpy.mockImplementation(() => new Promise(() => {}));
    hook.mockReturnValue({
      notifications: [], unreadCount: 0, groupUnread: {} as Record<BellGroup, number>, urgentUnread: false,
      loading: false, failed: true, markAllRead: () => {}, markRead: () => {},
      totals: emptyTotals(),
      failedSources: [src('leave')],
      retry: async () => {}, retryAll: retryAllSpy,
    });
    render(<ShellNotifications />);
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    const retry = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(retryAllSpy).toHaveBeenCalledTimes(1);
    expect(retry).toBeDisabled();
  });
});

describe('ShellNotifications unread count', () => {
  beforeEach(() => { hook.mockReset(); markReadSpy.mockReset(); });

  const value = (unreadCount: number, notifications: Notification[]) => ({
    notifications, unreadCount, groupUnread: {} as Record<BellGroup, number>, urgentUnread: false,
    loading: false, failed: false, markAllRead: () => {}, markRead: markReadSpy,
    totals: emptyTotals(), failedSources: [], retry: async () => {}, retryAll: async () => {},
  });

  it('shows the live total and counts down by one when a row is marked read', () => {
    hook.mockReturnValue(value(2, [n('leave-1', 'leave'), n('leave-2', 'leave')]));
    const { rerender } = render(<ShellNotifications />);
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(screen.getByRole('status')).toHaveTextContent('2 unread');
    fireEvent.click(screen.getByRole('button', { name: /Mark read: leave-1/ }));
    expect(markReadSpy).toHaveBeenCalledWith(['leave-1']);
    hook.mockReturnValue(value(1, [n('leave-2', 'leave')]));
    rerender(<ShellNotifications />);
    expect(screen.getByRole('status')).toHaveTextContent('1 unread');
  });
});

describe('bellTimeText and bellRowLabel', () => {
  it('never says "just now ago"', () => {
    expect(bellTimeText('just now')).toBe('just now');
    expect(bellTimeText('5 min')).toBe('5 min ago');
    expect(bellTimeText('')).toBe('');
  });

  it('names the action, its call to action, then module, time and person', () => {
    expect(bellRowLabel({ action: 'Leave pending approval — Ann (Annual, 2d)', actionLabel: 'Review and sign', module: 'Leaves', time: 'just now', user: 'Ann Alpha' }))
      .toBe('Leave pending approval — Ann (Annual, 2d). Review and sign — Leaves · just now · Ann Alpha');
    expect(bellRowLabel({ action: 'Work order overdue — #WO-1', module: 'Maintenance', time: '3 hour' }))
      .toBe('Work order overdue — #WO-1 — Maintenance · 3 hour ago');
  });
});

describe('ShellNotifications rows', () => {
  beforeEach(() => { hook.mockReset(); markReadSpy.mockReset(); playSpy.mockClear(); });

  const shown = (items: Notification[], groupUnread: Record<string, number> = {}) => {
    const totals = emptyTotals();
    for (const item of items) {
      if (item.group && item.group in totals) { const t = totals[item.group as keyof BellTotals]; t.total += 1; t.shown += 1; }
    }
    hook.mockReturnValue({
      notifications: items, unreadCount: items.filter(i => i.unread).length,
      groupUnread, urgentUnread: bellHasUrgentUnread(items),
      loading: false, failed: false, markAllRead: () => {}, markRead: markReadSpy,
      totals, failedSources: [], retry: async () => {}, retryAll: retryAllSpy,
    });
    return render(<ShellNotifications />);
  };

  it('marks one row read from its check button without navigating', () => {
    shown([{ ...n('leave-1', 'leave'), action: 'Leave pending approval — Ann' }]);
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mark read: Leave pending approval/ }));
    expect(markReadSpy).toHaveBeenCalledWith(['leave-1']);
  });

  it('caps the notices display at five and says so', () => {
    const items = Array.from({ length: 7 }, (_, i) => n(`notice-${i + 1}`, 'notices'));
    shown(items, { notices: 7 });
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(screen.getByText(/showing 5 of 7/)).toBeInTheDocument();
    expect(screen.getByText('notice-5')).toBeInTheDocument();
    expect(screen.queryByText('notice-7')).toBeNull();
  });

  it('sounds once for a new urgent arrival after interaction, never for the seeded load', () => {
    const crit = (id: string) => ({ ...n(id, 'sheq'), status: 'critical' as const });
    const { rerender } = shown([crit('sheq-1')]);
    expect(playSpy).not.toHaveBeenCalled();
    // A new critical arrives before any interaction: still silent (autoplay policy).
    hook.mockReturnValue({ notifications: [crit('sheq-1'), crit('sheq-2')], unreadCount: 2, groupUnread: { sheq: 2 }, urgentUnread: true, loading: false, failed: false, markAllRead: () => {}, markRead: markReadSpy, totals: emptyTotals(), failedSources: [], retry: async () => {}, retryAll: retryAllSpy } as never);
    rerender(<ShellNotifications />);
    expect(playSpy).not.toHaveBeenCalled();
    fireEvent.pointerDown(window);
    hook.mockReturnValue({ notifications: [crit('sheq-1'), crit('sheq-2'), crit('sheq-3')], unreadCount: 3, groupUnread: { sheq: 3 }, urgentUnread: true, loading: false, failed: false, markAllRead: () => {}, markRead: markReadSpy, totals: emptyTotals(), failedSources: [], retry: async () => {}, retryAll: retryAllSpy } as never);
    rerender(<ShellNotifications />);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(playSpy).toHaveBeenCalledWith('alert', 'chime');
  });
});

describe('bellLabel', () => {
  it('names the unread count, and admits incomplete loading when sources failed', () => {
    expect(bellLabel(0, 0)).toBe('Notifications');
    expect(bellLabel(3, 0)).toBe('Notifications, 3 unread');
    expect(bellLabel(0, 2)).toBe('Notifications — some could not be loaded');
    expect(bellLabel(3, 2)).toBe('Notifications, 3 unread — some could not be loaded');
  });
});

describe('bellHasUrgentUnread', () => {
  const item = (unread: boolean, status: Notification['status']): Notification => ({ ...n('x', 'sheq'), unread, status });
  it('is true only for an unread critical notification', () => {
    expect(bellHasUrgentUnread([item(true, 'critical')])).toBe(true);
    expect(bellHasUrgentUnread([item(false, 'critical')])).toBe(false);
    expect(bellHasUrgentUnread([item(true, 'pending')])).toBe(false);
    expect(bellHasUrgentUnread([item(true, 'normal')])).toBe(false);
    expect(bellHasUrgentUnread([])).toBe(false);
  });
});

describe('ShellNotifications badge tone', () => {
  beforeEach(() => { hook.mockReset(); });
  const show = (items: Notification[]) => {
    const totals = emptyTotals();
    for (const item of items) {
      if (item.group && item.group in totals) {
        const t = totals[item.group as keyof BellTotals];
        t.total += 1; t.shown += 1;
      }
    }
    const groupUnread: Record<string, number> = {};
    for (const i of items) if (i.unread && i.group) groupUnread[i.group] = (groupUnread[i.group] ?? 0) + 1;
    hook.mockReturnValue({
      notifications: items, unreadCount: items.filter(i => i.unread).length,
      groupUnread, urgentUnread: bellHasUrgentUnread(items),
      loading: false, failed: false, markAllRead: () => {}, markRead: () => {},
      totals, failedSources: [], retry: async () => {}, retryAll: retryAllSpy,
    });
    render(<ShellNotifications />);
  };

  it('is red when an unread critical notification is present', () => {
    show([{ ...n('sheq-1', 'sheq'), status: 'critical', unread: true }]);
    expect(screen.getByText('1', { selector: '[aria-hidden="true"]' }).closest('[class*="bg-danger"]')).not.toBeNull();
  });

  it('is dark green when only pending approvals are unread', () => {
    show([{ ...n('leave-1', 'leave'), status: 'pending', unread: true }]);
    expect(screen.getByText('1', { selector: '[aria-hidden="true"]' }).closest('[class*="bg-action"]')).not.toBeNull();
  });

  it('shows the exact count, never a 9+ cap (owner, 19 Dec 2026)', () => {
    hook.mockReturnValue({
      notifications: [], unreadCount: 247, groupUnread: {} as Record<BellGroup, number>, urgentUnread: false,
      loading: false, failed: false, markAllRead: () => {}, markRead: () => {},
      totals: emptyTotals(), failedSources: [], retry: async () => {}, retryAll: retryAllSpy,
    });
    render(<ShellNotifications />);
    expect(screen.getByText('247', { selector: '[aria-hidden="true"]' })).toBeInTheDocument();
    expect(screen.queryByText('9+')).toBeNull();
  });

  it('both bells render the same badge for the same counts', () => {
    const toolsBase = { unread: 0, onRetry: () => {}, onViewed: () => {}, onShowOverdue: () => {}, onShowInspection: () => {}, onShowAccounts: () => {}, onShowFeedback: () => {}, onShowToolbox: () => {} };
    const toolsZero = { overdue: 0, attention: 0, inspectionDue: 0, investigationsOverdue: 0, overdueEscalations: 0, passwordRequests: 0, feedback: 0, toolboxDue: 0, toolboxOverdue: 0 };
    // Urgent pair: unread critical here, an overdue return there.
    show([{ ...n('sheq-1', 'sheq'), status: 'critical', unread: true }]);
    const shellUrgent = (screen.getByText('1', { selector: '[aria-hidden="true"]' }).closest('span.inline-flex') as HTMLElement).className;
    cleanup();
    render(<ToolsNotifications {...toolsBase} counts={{ ...toolsZero, overdue: 1 }} unread={1} />);
    expect((screen.getByText('1', { selector: '[aria-hidden="true"]' }).closest('span.inline-flex') as HTMLElement).className).toBe(shellUrgent);
    // Normal pair: a pending approval here, a scheduled check there.
    cleanup();
    show([{ ...n('leave-1', 'leave'), status: 'pending', unread: true }]);
    const shellNormal = (screen.getByText('1', { selector: '[aria-hidden="true"]' }).closest('span.inline-flex') as HTMLElement).className;
    cleanup();
    render(<ToolsNotifications {...toolsBase} counts={{ ...toolsZero, inspectionDue: 1 }} unread={1} />);
    expect((screen.getByText('1', { selector: '[aria-hidden="true"]' }).closest('span.inline-flex') as HTMLElement).className).toBe(shellNormal);
  });
});

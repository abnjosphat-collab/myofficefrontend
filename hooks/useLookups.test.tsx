// Employee lookup results expire after five minutes and refresh on remount
// or window focus, so a
// record added elsewhere appears without a reload. Each test re-imports the
// module for fresh cache state; Date.now is frozen only around the check.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';

vi.mock('@/lib/apiClient', () => ({
  api: { get: vi.fn() },
  ApiError: class extends Error { status = 0; },
}));

async function fresh() {
  vi.resetModules();
  const lookups = await import('@/hooks/useLookups');
  const apiMod = await import('@/lib/apiClient');
  const { ApiListScope } = await import('@/lib/apiListScope');
  const wrapper = ({ children }: PropsWithChildren) => <ApiListScope.Provider value="test-employee">{children}</ApiListScope.Provider>;
  const mount = () => renderHook(() => lookups.useEmployees(), { wrapper });
  return { mount, get: apiMod.api.get as unknown as ReturnType<typeof vi.fn> };
}

const ALICE = [{ id: 1, employee_id: 'E1', full_name: 'Alice' }];
const ALICE_BOB = [...ALICE, { id: 2, employee_id: 'E2', full_name: 'Bob' }];

describe('lookup cache TTL (F-17)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('serves the cache within the TTL without refetching', async () => {
    const { mount, get } = await fresh();
    get.mockResolvedValue(ALICE);
    const first = mount();
    await waitFor(() => expect(first.result.current).toHaveLength(1));
    expect(get).toHaveBeenCalledTimes(1);
    first.unmount();

    expect(get).toHaveBeenCalledWith('/api/employees?view=lookup');
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 299_000);
    const second = mount();
    await waitFor(() => expect(second.result.current).toHaveLength(1));
    expect(get).toHaveBeenCalledTimes(1);
    nowSpy.mockRestore();
    second.unmount();
  });

  it('refetches on remount after the TTL, showing the new person', async () => {
    const { mount, get } = await fresh();
    get.mockResolvedValueOnce(ALICE).mockResolvedValueOnce(ALICE_BOB);
    const first = mount();
    await waitFor(() => expect(first.result.current).toHaveLength(1));
    first.unmount();

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 301_000);
    const second = mount();
    await waitFor(() => expect(second.result.current).toHaveLength(2));
    expect(get).toHaveBeenCalledTimes(2);
    nowSpy.mockRestore();
    second.unmount();
  });

  it('refetches on window focus after the TTL', async () => {
    const { mount, get } = await fresh();
    get.mockResolvedValueOnce(ALICE).mockResolvedValueOnce(ALICE_BOB);
    const rendered = mount();
    await waitFor(() => expect(rendered.result.current).toHaveLength(1));
    expect(get).toHaveBeenCalledTimes(1);

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 301_000);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(rendered.result.current).toHaveLength(2));
    expect(get).toHaveBeenCalledTimes(2);
    nowSpy.mockRestore();
    rendered.unmount();
  });

  it('ignores window focus while the cache is fresh', async () => {
    const { mount, get } = await fresh();
    get.mockResolvedValue(ALICE);
    const rendered = mount();
    await waitFor(() => expect(rendered.result.current).toHaveLength(1));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    rendered.unmount();
  });
});

// lib/reportTargets.test.ts — the cached report targets: server values win
// field by field (finite numbers only), a failed load keeps the defaults
// and is retried on the next refresh, and saves merge the server echo.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const put = vi.fn();
vi.mock('@/lib/apiClient', () => ({
  api: {
    get: (...args: unknown[]) => get(...args),
    put: (...args: unknown[]) => put(...args),
  },
}));

type TargetsModule = typeof import('./reportTargets');
let mod: TargetsModule;

beforeEach(async () => {
  vi.resetModules();
  get.mockReset();
  put.mockReset();
  mod = await import('./reportTargets');
});

describe('reportTargets', () => {
  it('starts from the original defaults', () => {
    expect(mod.getReportTargets()).toEqual({
      breakdownsPerMonth: 20, mttrHours: 4, workOrderCompletionPct: 90, recoveryPct: 92, tonnesPerDay: 1900,
    });
  });

  it('merges finite server numbers over the defaults, field by field', async () => {
    get.mockResolvedValue({ mttrHours: 6, recoveryPct: 'high', tonnesPerDay: 2100 });
    const merged = await mod.refreshReportTargets();
    expect(merged.mttrHours).toBe(6);
    expect(merged.recoveryPct).toBe(92); // non-number ignored
    expect(merged.tonnesPerDay).toBe(2100);
    expect(merged.breakdownsPerMonth).toBe(20);
  });

  it('keeps defaults after a failed load and retries on the next refresh', async () => {
    get.mockRejectedValueOnce(new Error('offline'));
    await expect(mod.refreshReportTargets()).resolves.toMatchObject({ mttrHours: 4 });
    get.mockResolvedValueOnce({ mttrHours: 9 });
    await expect(mod.refreshReportTargets()).resolves.toMatchObject({ mttrHours: 9 });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('loads once per session unless forced', async () => {
    get.mockResolvedValue({ mttrHours: 6 });
    await mod.refreshReportTargets();
    await mod.refreshReportTargets();
    expect(get).toHaveBeenCalledTimes(1);
    await mod.refreshReportTargets(true);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('merges the server echo after a save', async () => {
    put.mockResolvedValue({ mttrHours: 5, recoveryPct: 88 });
    const saved = await mod.saveReportTargets({
      breakdownsPerMonth: 20, mttrHours: 5, workOrderCompletionPct: 90, recoveryPct: 88, tonnesPerDay: 1900,
    });
    expect(put).toHaveBeenCalledWith('/api/settings/report-targets', expect.objectContaining({ mttrHours: 5 }));
    expect(saved.mttrHours).toBe(5);
    expect(saved.recoveryPct).toBe(88);
    expect(mod.getReportTargets().mttrHours).toBe(5);
  });
});

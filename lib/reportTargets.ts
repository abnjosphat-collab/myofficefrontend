// lib/reportTargets.ts — the CMMS report targets, editable by an admin in
// Settings instead of living only in code. The defaults below are the
// original values; the server copy (app_settings.report_targets, written
// via PUT /api/settings/report-targets) overrides them field by field.
// Reads are cached per session; a failed load keeps the defaults and is
// retried on the next refresh — never shown as an empty success.
import { api } from './apiClient';

export interface ReportTargets {
  breakdownsPerMonth: number;
  mttrHours: number;
  workOrderCompletionPct: number;
  recoveryPct: number;
  tonnesPerDay: number;
}

export const DEFAULT_REPORT_TARGETS: ReportTargets = {
  breakdownsPerMonth: 20,
  mttrHours: 4,
  workOrderCompletionPct: 90,
  recoveryPct: 92,
  tonnesPerDay: 1900,
};

export const REPORT_TARGET_FIELDS: { key: keyof ReportTargets; label: string; hint: string }[] = [
  { key: 'breakdownsPerMonth', label: 'Breakdowns per month', hint: 'Target ceiling for the monthly breakdown count.' },
  { key: 'mttrHours', label: 'Mean time to repair (hours)', hint: 'Target ceiling for average repair time.' },
  { key: 'workOrderCompletionPct', label: 'Work order completion (%)', hint: 'Share of planned work orders expected complete.' },
  { key: 'recoveryPct', label: 'Recovery (%)', hint: 'Plant recovery target shown on the report.' },
  { key: 'tonnesPerDay', label: 'Tonnes per day', hint: 'Daily milling target line on the production chart.' },
];

let cache: ReportTargets = { ...DEFAULT_REPORT_TARGETS };
let loaded = false;

/** The current targets (defaults until the server copy has loaded). */
export function getReportTargets(): ReportTargets {
  return cache;
}

/** Load the server copy once (or again when forced). Failures keep the
 * current values and leave `loaded` false so the next call retries. */
export async function refreshReportTargets(force = false): Promise<ReportTargets> {
  if (loaded && !force) return cache;
  try {
    const server = await api.get<Partial<ReportTargets>>('/api/settings/report-targets');
    const merged = { ...cache };
    for (const field of REPORT_TARGET_FIELDS) {
      const value = server?.[field.key];
      if (typeof value === 'number' && Number.isFinite(value)) merged[field.key] = value;
    }
    cache = merged;
    loaded = true;
  } catch {
    // Keep defaults/current values; the next refresh retries.
  }
  return cache;
}

/** Persist edited targets (admin only on the server). Returns the merged set. */
export async function saveReportTargets(next: ReportTargets): Promise<ReportTargets> {
  const saved = await api.put<Partial<ReportTargets>>('/api/settings/report-targets', next);
  const merged = { ...cache };
  for (const field of REPORT_TARGET_FIELDS) {
    const value = saved?.[field.key];
    if (typeof value === 'number' && Number.isFinite(value)) merged[field.key] = value;
  }
  cache = merged;
  loaded = true;
  return cache;
}

// app/compressors/exports.ts — the register download, as Excel (.xlsx) through the shared DownloadButton.
import type { DLColumn } from '@/components/shared/DownloadButton';
import { calculateEfficiency, calculateNextService } from './calcCompressors';
import { statusLabel } from './meta';
import type { Compressor } from './types';

const h1 = (v: unknown) => (v == null || v === '' || Number.isNaN(Number(v)) ? '' : Number(v).toFixed(1));

/** The fleet register: one row per compressor, with its next service and (optionally) whether the day's reading is in. */
export const REGISTER_COLUMNS: DLColumn[] = [
  { key: 'name', label: 'Compressor', width: 22 },
  { key: 'model', label: 'Model', width: 16 },
  { key: 'capacity', label: 'Capacity', width: 12 },
  { key: 'location', label: 'Location', width: 16 },
  { key: 'status', label: 'Status', width: 13, format: v => statusLabel(String(v ?? '')) },
  { key: 'total_running_hours', label: 'Running hours', width: 15, format: h1 },
  { key: 'total_loaded_hours', label: 'Loaded hours', width: 15, format: h1 },
  { key: 'loaded_share', label: 'Loaded %', width: 11 },
  { key: 'next_service', label: 'Next service (h)', width: 16 },
  { key: 'hours_to_service', label: 'Hours to service', width: 16 },
  { key: 'reading', label: 'Reading for the day', width: 18 },
];
export function registerRows(compressors: Compressor[], recordedIds?: ReadonlySet<number>): Record<string, unknown>[] {
  return compressors.map(c => {
    const next = calculateNextService(c.total_running_hours || 0);
    return {
      ...c,
      loaded_share: c.total_running_hours ? `${calculateEfficiency(c.total_running_hours, c.total_loaded_hours)}%` : '',
      next_service: next?.interval ?? 'All passed',
      hours_to_service: next ? next.hoursRemaining.toFixed(1) : '',
      reading: recordedIds ? (recordedIds.has(c.id) ? 'Recorded' : 'Due') : '',
    };
  });
}

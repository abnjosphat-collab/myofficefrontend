// app/compressors/meta.ts — how a compressor's status is shown (tone + icon + words).
import type { IconMeaning, Tone } from '@/components/ui-system';
import { statusTone } from '@/lib/status';

export const STATUS_META: Record<string, { label: string; tone: Tone; icon: IconMeaning }> = {
  running: { label: 'Running', tone: statusTone('running'), icon: 'active' },
  standby: { label: 'Standby', tone: statusTone('standby'), icon: 'pending' },
  maintenance: { label: 'Maintenance', tone: statusTone('maintenance'), icon: 'maintenance' },
  offline: { label: 'Offline', tone: statusTone('offline'), icon: 'inactive' },
};
export const STATUS_KEYS = Object.keys(STATUS_META);
export const statusLabel = (s: string) => STATUS_META[s]?.label ?? s;

/** Hours with the unit kept to the number; a missing value is a dash, never a made-up 0. */
export const hours = (n: number | null | undefined) => (n == null || Number.isNaN(Number(n)) ? '—' : `${Number(n).toFixed(1)} h`);

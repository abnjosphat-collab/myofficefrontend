// app/training/certificationStatus.tsx — the register's status vocabulary and
// expiry countdowns, shared by the register page and the certification dialog.
'use client';

import { StatusBadge, type Tone } from '@/components/ui-system';
import { statusTone } from '@/lib/status';

export const STATUS_ORDER: Record<string, number> = { Expired: 3, 'Due Soon': 2, Valid: 1 };
const STATUS: Record<string, { tone: Tone; label: string; icon: 'valid' | 'due-soon' | 'expired' }> = {
  Valid: { tone: statusTone('valid'), label: 'Valid', icon: 'valid' }, 'Due Soon': { tone: statusTone('due_soon'), label: 'Due soon', icon: 'due-soon' }, Expired: { tone: statusTone('expired'), label: 'Expired', icon: 'expired' },
};

// A cert missing or with a malformed expiry would otherwise leak "NaNd remaining" onto the register.
// A training with no expiry never lapses; callers keep it out of countdowns and say so explicitly.
export function daysUntilExpiry(d: string | null | undefined): number {
  if (!d) return 0;
  const t = new Date(d).getTime();
  return Number.isNaN(t) ? 0 : Math.ceil((t - Date.now()) / 86400000);
}
export const StatusTag = ({ status }: { status: string }) => { const s = STATUS[status] ?? { tone: 'neutral' as Tone, label: status || 'Unknown', icon: 'info' as never }; return <StatusBadge tone={s.tone} icon={s.icon}>{s.label}</StatusBadge>; };
export const DaysLeft = ({ expiry }: { expiry: string | null }) => {
  if (!expiry) return <span className="text-caption tabular text-ink-muted">Does not expire</span>;
  const days = daysUntilExpiry(expiry);
  const tone = days < 0 ? 'text-danger' : days <= 90 ? 'text-warning' : 'text-ink-muted';
  return <span className={`text-caption tabular ${tone}`}>{days < 0 ? `${Math.abs(days)} days overdue` : `${days} days left`}</span>;
};
export const complianceTone = (pct: number): 'success' | 'warning' | 'danger' => (pct >= 90 ? 'success' : pct >= 70 ? 'warning' : 'danger');

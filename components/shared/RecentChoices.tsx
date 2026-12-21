// components/shared/RecentChoices.tsx — the values this person types most often for a free-text field, as buttons under it.
// Shares its storage with the older PredictiveInput (same key, same format), so history already collected carries over —
// including the account-synced copy, which refreshes the chips when it lands.
'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui-system';
import { HISTORY_EVENT, loadHistory, saveToHistory } from '@/components/shared/PredictiveInput';

export const rememberChoice = (historyKey: string, value: string) => { try { saveToHistory(historyKey, value.trim()); } catch { /* history is a convenience */ } };

export function RecentChoices({ historyKey, onPick, limit = 4, label = 'Recently used' }: { historyKey: string; onPick: (value: string) => void; limit?: number; label?: string }) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion(v => v + 1);
    window.addEventListener(HISTORY_EVENT, bump);
    return () => window.removeEventListener(HISTORY_EVENT, bump);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version is the refresh counter for account-merged history
  const choices = useMemo(() => { try { return loadHistory(historyKey).slice(0, limit).map(e => e.value); } catch { return []; } }, [historyKey, limit, version]);
  if (choices.length === 0) return null;
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <span className="font-sans text-caption font-medium text-ink-muted">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {choices.map(c => <Button key={c} size="sm" variant="secondary" className="max-w-56 truncate rounded-full" title={c} onClick={() => onPick(c)}>{c.length > 40 ? `${c.slice(0, 39)}…` : c}</Button>)}
      </div>
    </div>
  );
}

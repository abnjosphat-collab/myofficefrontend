// app/ppe/FollowupsView.tsx — the clerk's chase list: lines flagged "Follow up" and not yet issued, grouped by
// person so each person is chased once for everything outstanding. Flagging happens on the line itself (To order
// and Ordered tabs); a line clears itself here the moment it is stamped issued, and unticking clears it by hand.
'use client';

import { Button, EmptyState, ZoomLink } from '@/components/ui-system';
import { fmtDate } from '@/components/shared/utils';
import { formatMineNumber } from '@/lib/registerMatch';
import { type FollowUpGroup, type OrderListEntry } from './calcPPE';
import { typeName } from './ppeMeta';

/** One-tap flag on a line; pressed reads "Following up" so the chase is visible wherever the line sits. */
export function FollowUpToggle({ entry, onToggle }: { entry: OrderListEntry; onToggle: (id: string, on: boolean) => void }) {
  const on = entry.follow_up === true;
  return <Button size="sm" variant={on ? undefined : 'ghost'} aria-pressed={on} onClick={() => onToggle(entry.record_id, !on)}>{on ? 'Following up' : 'Follow up'}</Button>;
}

const itemLabel = (e: OrderListEntry) => `${typeName(e.ppe_type)}${e.size ? `, size ${e.size}` : ''}${(e.qty ?? 1) > 1 ? ` ×${e.qty}` : ''}`;

const stateLabel = (e: OrderListEntry) => (e.slip_id ? 'On collection slip' : e.ordered_at ? `Ordered ${fmtDate(e.ordered_at)}` : 'To order');

export function FollowupsView({ groups, onToggleFollowUp, onIssue }: {
  groups: FollowUpGroup[];
  onToggleFollowUp: (id: string, on: boolean) => void;
  onIssue: (entry: OrderListEntry) => void;
}) {
  const lineCount = groups.reduce((n, g) => n + g.lines.length, 0);
  if (lineCount === 0) {
    return <EmptyState icon="check" title="Nothing to follow up" description="Flag a line with Follow up when you want to check the person actually got the item. It clears itself once the item is issued." />;
  }
  return (
    <section aria-labelledby="followups-h" className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card">
      <h2 id="followups-h" className="font-display text-title font-semibold text-ink">Follow-ups <span className="font-sans text-body-sm font-normal text-ink-muted">{groups.length} {groups.length === 1 ? 'person' : 'people'} · {lineCount} {lineCount === 1 ? 'item' : 'items'} still outstanding</span></h2>
      <ul className="flex flex-col gap-3" aria-label="People to follow up">
        {groups.map(g => (
          <li key={g.key}>
            <h3 className="font-sans text-body-sm font-semibold text-ink">{g.employee_name || 'Free line'} <span className="font-normal text-ink-muted">{formatMineNumber(g.employee_id)}</span></h3>
            <ul className="flex flex-col divide-y divide-line-subtle">
              {g.lines.map(({ entry: e, waitingDays }) => (
                <li key={e.record_id} className="flex flex-wrap items-center gap-x-3 py-1.5 font-sans text-body-sm">
                  <span className="min-w-0 flex-1 text-ink">{itemLabel(e)}<span className="text-caption text-ink-muted"> · {e.item_name}</span></span>
                  <span className="shrink-0 text-caption text-ink-muted">{stateLabel(e)} · {waitingDays === 0 ? 'waiting today' : `waiting ${waitingDays} ${waitingDays === 1 ? 'day' : 'days'}`}</span>
                  <FollowUpToggle entry={e} onToggle={onToggleFollowUp} />
                  {e.slip_id && <ZoomLink zoomId="ppe:new" inline><Button size="sm" icon="plus" onClick={() => onIssue(e)}>Issue</Button></ZoomLink>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

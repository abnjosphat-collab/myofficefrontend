// app/breakdowns/BreakdownDetail.tsx — one breakdown in full, in the right-side panel every register
// shares: what happened and who attended, the times with downtime and repair worked out, the work
// done and recommendations, and the parts used with their cost.
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, Dialog, StatusBadge, Fact, FactList, FactSection, DetailActions } from '@/components/ui-system';
import { fmtDate, formatCurrency } from '@/components/shared/utils';
import { statusMeta as workOrderStatusMeta } from '../maintenance/meta';
import { minutesToDisplay } from './calcBreakdowns';
import { priorityMeta, statusMeta, typeMeta } from './breakdownMeta';
import { costOf, downtimeOf, partsOf, repairOf } from './breakdownLogic';
import type { Breakdown } from './types';
import { useLinkedWorkOrder } from './useBreakdownsData';

const time = (t?: string | null) => (t ? t.slice(0, 5) : '');
export function BreakdownDetail({ record: b, onClose, onEdit, onDelete, onRaiseWorkOrder }: { record: Breakdown | null; onClose: () => void; onEdit: (b: Breakdown) => void; onDelete: (b: Breakdown) => void; onRaiseWorkOrder?: (b: Breakdown) => Promise<void> }) {
  const linked = useLinkedWorkOrder(b?.work_order_id ?? null);
  const [raising, setRaising] = useState(false);
  const parts = b ? partsOf(b) : [];
  const down = b ? downtimeOf(b) : 0; const repair = b ? repairOf(b) : 0;
  const range = (a?: string | null, z?: string | null) => (a && z ? `${time(a)} to ${time(z)}` : a ? `from ${time(a)}` : '');
  return (
    <Dialog
      placement="right"
      open={!!b} onOpenChange={o => { if (!o) onClose(); }} size="lg" title={b?.machine_name ?? 'Breakdown'} description={b ? [b.machine_id, b.breakdown_date ? fmtDate(b.breakdown_date) : ''].filter(Boolean).join(', ') : undefined}
      footer={b && (<DetailActions onDelete={() => onDelete(b)} onClose={onClose} onEdit={() => onEdit(b)} />)} zoomId={b ? `breakdowns:rec:${b.id}` : undefined}
    >
      {b && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={statusMeta(b.status).tone}>{statusMeta(b.status).label}</StatusBadge>
            <StatusBadge tone={priorityMeta(b.priority).tone}>{priorityMeta(b.priority).label} priority</StatusBadge>
            <StatusBadge tone="neutral">{typeMeta(b.breakdown_type).label}</StatusBadge>
          </div>

          <FactSection title="Breakdown">
            <FactList layout="rows">
              <Fact label="What happened" wide>{b.breakdown_description || b.machine_description}</Fact>
              <Fact label="Work order">
                {!b.work_order_id ? (
                  onRaiseWorkOrder ? (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <span className="text-ink-muted">No work order yet.</span>
                      <Button size="sm" variant="secondary" pending={raising} onClick={async () => { setRaising(true); try { await onRaiseWorkOrder(b); } finally { setRaising(false); } }}>Raise work order</Button>
                    </span>
                  ) : 'No work order yet.'
                ) : linked.loading ? (
                  `Work order #${b.work_order_id}…`
                ) : (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span>{linked.order ? `${linked.order.work_order_number} · ${workOrderStatusMeta(linked.order.status).label}` : `Work order #${b.work_order_id}`}</span>
                    <Button size="sm" variant="secondary" asChild><Link href={`/maintenance?open=${b.work_order_id}`}>Open work order</Link></Button>
                  </span>
                )}
              </Fact>
              <Fact label="Artisan">{b.artisan_name}</Fact>
              <Fact label="Location">{b.location}</Fact>
              <Fact label="Department">{b.department}</Fact>
              <Fact label="Nature of the breakdown">{b.breakdown_nature}</Fact>
            </FactList>
          </FactSection>

          <FactSection title="Times and downtime">
            <FactList layout="rows">
              <Fact label="Breakdown">{range(b.breakdown_start, b.breakdown_end)}</Fact>
              <Fact label="Downtime">{down > 0 ? minutesToDisplay(down) : ''}</Fact>
              <Fact label="Work">{range(b.work_start, b.work_end)}</Fact>
              <Fact label="Repair time">{repair > 0 ? minutesToDisplay(repair) : ''}</Fact>
            </FactList>
          </FactSection>

          <FactSection title="Report">
            <FactList layout="rows">
              <Fact label="Work done" wide>{b.work_done}</Fact>
              <Fact label="Recommendations" wide>{b.artisan_recommendations}</Fact>
            </FactList>
          </FactSection>

          {parts.length > 0 && (
            <FactSection title="Parts used" aside={<>Total <span className="font-semibold tabular text-ink">{formatCurrency(costOf(b))}</span></>}>
              <ul className="flex flex-col gap-1.5">
                {parts.map((s, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 rounded-control border border-line bg-surface px-3 py-2 font-sans text-body-sm">
                    <span className="min-w-0 [overflow-wrap:anywhere]">{s.name}{s.part_number && <span className="text-ink-muted"> ({s.part_number})</span>} <span className="text-ink-muted tabular">× {s.quantity}</span></span>
                    <span className="shrink-0 font-semibold tabular text-ink">{formatCurrency(Number(s.total_cost) || (Number(s.quantity) || 0) * (Number(s.unit_price) || 0))}</span>
                  </li>
                ))}
              </ul>
            </FactSection>
          )}
        </div>
      )}
    </Dialog>
  );
}

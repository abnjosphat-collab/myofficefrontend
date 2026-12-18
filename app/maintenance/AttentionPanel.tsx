// app/maintenance/AttentionPanel.tsx — the B5 simplification landing strip:
// everything that needs a human today, in one place, each row one tap from the
// record. Advisory only: a failed side fetch says so (with the link) instead of
// silently omitting its row, and the panel renders nothing when all is well.
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Panel } from '@/components/ui-system';
import { todayLocal } from '@/lib/dates';
import { getDefects } from '@/app/equipment/checklists/useChecklistsData';
import { api } from '@/lib/apiClient';

interface VehicleRow {
  service?: { state?: string } | null;
}

export function AttentionPanel({ overdueCount, onShowOverdue }: {
  overdueCount: number;
  onShowOverdue: () => void;
}) {
  const [defects, setDefects] = useState<number | null>(null);
  const [vehiclesDue, setVehiclesDue] = useState<number | null>(null);
  const [defectsFailed, setDefectsFailed] = useState(false);
  const [vehiclesFailed, setVehiclesFailed] = useState(false);

  useEffect(() => {
    let live = true;
    const weekAgo = new Date(`${todayLocal()}T00:00:00`);
    weekAgo.setDate(weekAgo.getDate() - 7);
    const from = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`;
    getDefects({ limit: 200 })
      .then(rows => { if (live) setDefects(rows.filter(r => (r.checklist_records?.checklist_date ?? '') >= from).length); })
      .catch(() => { if (live) setDefectsFailed(true); });
    api.get<VehicleRow[]>('/api/vehicles/dashboard')
      .then(rows => { if (live) setVehiclesDue(rows.filter(v => v.service?.state === 'due').length); })
      .catch(() => { if (live) setVehiclesFailed(true); });
    return () => { live = false; };
  }, []);

  const any = overdueCount > 0 || (defects ?? 0) > 0 || (vehiclesDue ?? 0) > 0 || defectsFailed || vehiclesFailed;
  if (!any) return null;

  return (
    <Panel title="Needs attention" description="Overdue work, fresh checklist defects, and vehicles due a service.">
      <ul className="flex flex-col gap-2">
        {overdueCount > 0 && (
          <li className="flex flex-wrap items-center gap-2">
            <span className="font-sans text-body text-ink">
              <strong>{overdueCount} {overdueCount === 1 ? 'work order is' : 'work orders are'} overdue</strong>
            </span>
            <Button size="sm" variant="danger" onClick={onShowOverdue}>Show overdue</Button>
          </li>
        )}
        {(defects ?? 0) > 0 && (
          <li className="flex flex-wrap items-center gap-2">
            <span className="font-sans text-body text-ink">
              <strong>{defects} checklist {defects === 1 ? 'defect' : 'defects'}</strong> in the last 7 days
            </span>
            <Button size="sm" variant="secondary" asChild><Link href="/equipment/checklists">See defects</Link></Button>
          </li>
        )}
        {defectsFailed && (
          <li className="flex flex-wrap items-center gap-2">
            <span className="font-sans text-body text-ink">
              Checklist defects could not be checked just now
            </span>
            <Button size="sm" variant="secondary" asChild><Link href="/equipment/checklists">See defects</Link></Button>
          </li>
        )}
        {vehiclesFailed && (
          <li className="flex flex-wrap items-center gap-2">
            <span className="font-sans text-body text-ink">
              Vehicles due a service could not be checked just now
            </span>
            <Button size="sm" variant="secondary" asChild><Link href="/vehicles">Open fleet</Link></Button>
          </li>
        )}
        {(vehiclesDue ?? 0) > 0 && (
          <li className="flex flex-wrap items-center gap-2">
            <span className="font-sans text-body text-ink">
              <strong>{vehiclesDue} {vehiclesDue === 1 ? 'vehicle is' : 'vehicles are'} due a service</strong>
            </span>
            <Button size="sm" variant="secondary" asChild><Link href="/vehicles">Open fleet</Link></Button>
          </li>
        )}
      </ul>
    </Panel>
  );
}

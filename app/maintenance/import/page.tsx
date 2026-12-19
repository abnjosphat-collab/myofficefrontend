// app/maintenance/import/page.tsx — M7: import eMaint assets and PM schedules.
// Two tabs over one flow; ?kind=schedules lands on the PM tab (the schedules
// page links here that way). The cutover guide (how a job moves + the switch
// checklist) lives here, under the import it describes — not on the daily
// Maintenance screen.
'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui-system';
import { EmaintImportFlow } from './EmaintImportFlow';
import { GuideView } from '../GuideView';
import type { ImportKind } from './emaintImport';

function ImportContent() {
  const params = useSearchParams();
  const { isAtLeast } = useAuth();
  const initial: ImportKind = params.get('kind') === 'schedules' ? 'schedules' : 'assets';
  return (
    <div className="flex flex-col gap-6">
      <Tabs defaultValue={initial} key={initial}>
        <TabsList aria-label="What to import">
          <TabsTrigger value="assets" icon="equipment">Assets</TabsTrigger>
          <TabsTrigger value="schedules" icon="clock">PM schedules</TabsTrigger>
        </TabsList>
        <TabsContent value="assets" className="mt-4"><EmaintImportFlow kind="assets" /></TabsContent>
        <TabsContent value="schedules" className="mt-4"><EmaintImportFlow kind="schedules" /></TabsContent>
      </Tabs>
      <section aria-labelledby="cutover-guide">
        <h2 id="cutover-guide" className="mb-3 font-display text-section font-semibold text-ink">Cutover guide</h2>
        <GuideView canManage={isAtLeast('manager')} />
      </section>
    </div>
  );
}

export default function EmaintImportPage() {
  return <AppShell migrated><Suspense fallback={null}><ImportContent /></Suspense></AppShell>;
}

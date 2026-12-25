// app/issues/page.tsx — stock issues: record what was issued to whom, browse the log, analyse the costs.
'use client';

import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Button, DataRegion, DataTable, Dialog, EmptyState, ExportButton, Input, MetricGrid, MetricTile, Notice, PageHeader, Panel, RowActions, SearchField, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger, Toolbar, UpdatedCaption, deriveDataStatus, isTransientStatus, sortRows, useConfirm, type Column, type SortState, FilterField, Fact, FactList, DetailActions, EXPORT_CHECK_MS, TOAST_WARNING_MS, useActionFeedback, BulkBar, useBulkSelection, rowId } from '@/components/ui-system';
import { useBulkDelete } from '@/lib/useBulkDelete';
import { fmtDateTime, formatCurrency, formatCurrencyShort, lineTotal } from '@/components/shared/utils';
import { useAuth } from '@/lib/auth-context';
import { AnalyticsPanel } from './AnalyticsPanel';
import { IssueForm, type IssueFormHandle } from './IssueForm';
import { SpareLookup, type LookupSpare } from './SpareLookup';
import { hasPrice, issueCost } from './analytics';
import { exportIssuesExcel, exportIssuesPdf } from './exportIssues';
import { invalidateSparesCache } from '@/hooks/useLookups';
import { deleteIssue, updateIssue, useIssuesData } from './useIssuesData';
import { EditIssueDialog } from './EditIssueDialog';
import type { StockIssue } from './types';

function IssuesContent() {
  const confirm = useConfirm();
  const { profile, scope } = useAuth();
  const { issues: list, stats, spares, refresh } = useIssuesData();
  const issues = list.items;
  const [tab, setTab] = useState('log');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<SortState>(null);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const viewing = useMemo(() => issues.find(i => i.id === viewingId) ?? null, [issues, viewingId]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const editing = useMemo(() => issues.find(i => i.id === editingId) ?? null, [issues, editingId]);
  // The lookup's Add path: open the issue panel, then fill a row through the form's handle.
  const issueFormRef = useRef<IssueFormHandle>(null);
  const [openSignal, setOpenSignal] = useState(0);
  const addToIssue = (spare: LookupSpare) => {
    setOpenSignal(s => s + 1);
    issueFormRef.current?.addSpare(spare);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter(i => {
      const day = (i.issued_at || '').slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return !q || [i.recipient_name, i.recipient_id, i.issued_by, i.notes].some(s => s?.toLowerCase().includes(q))
        || (i.items ?? []).some(it => it.description.toLowerCase().includes(q) || (it.stock_code || '').toLowerCase().includes(q));
    });
  }, [issues, search, dateFrom, dateTo]);
  const rows = useMemo(() => sortRows(filtered, sort, (r, id) => (id === 'cost' ? issueCost(r) : id === 'items' ? (r.items ?? []).length : String(r[id as keyof StockIssue] ?? '').toLowerCase())), [filtered, sort]);
  const listCalm = JSON.stringify([search, dateFrom, dateTo, sort, tab]);
  const totalCost = useMemo(() => issues.reduce((s, i) => s + issueCost(i), 0), [issues]);

  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: filtered.length, transient: isTransientStatus(list.errorStatus) });
  const unavailable = !list.loaded && !list.loading;
  const hasFilters = !!search || !!dateFrom || !!dateTo;
  const clearFilters = () => { setSearch(''); setDateFrom(''); setDateTo(''); };
  const s = stats.data;
  const statTile = { loading: stats.loading && !stats.loaded, unavailable: !stats.loaded && !stats.loading };

  const remove = async (i: StockIssue) => {
    if (!await confirm({ title: 'Delete this issue record?', message: `${i.recipient_name}, ${fmtDateTime(i.issued_at)}. This cannot be undone.`, confirmLabel: 'Delete', destructive: true })) return;
    try { const done = await deleteIssue(i.id); invalidateSparesCache(); setViewingId(null); toast.success((done?.stock?.length ?? 0) > 0 ? 'Issue record deleted and its stock put back.' : 'Issue record deleted.'); (done?.stock_warnings ?? []).forEach(w => toast.warning(w, { duration: TOAST_WARNING_MS })); await refresh(); }
    catch (e) { toast.error(`The record was not deleted: ${(e as Error).message}`); }
  };
  const fb = useActionFeedback(EXPORT_CHECK_MS);
  const run = (fn: () => Promise<void>, done: string) => fb.run(async () => { try { await fn(); toast.success(done); } catch (e) { toast.error(`Download failed: ${(e as Error).message}`); throw e; } });

  const COLUMNS: Column<StockIssue>[] = [
    { id: 'issued_at', header: 'Date and time', sortable: true, sticky: true, cell: i => <span className="whitespace-nowrap tabular">{fmtDateTime(i.issued_at)}</span> },
    { id: 'recipient_name', header: 'Issued to', sortable: true, cell: i => <div><p className="font-medium text-ink">{i.recipient_name}</p>{i.recipient_id && <p className="font-mono text-caption text-ink-muted">{i.recipient_id}</p>}</div> },
    { id: 'items', header: 'Items', sortable: true, cell: i => { const first = (i.items ?? [])[0]; return <div><p>{(i.items ?? []).length} {(i.items ?? []).length === 1 ? 'item' : 'items'}</p>{first && <p className="max-w-[16rem] truncate text-caption text-ink-muted">{first.stock_code && <span className="mr-1 font-mono">{first.stock_code}</span>}{first.description}{(i.items ?? []).length > 1 ? ' and more' : ''}</p>}</div>; } },
    { id: 'cost', header: 'Cost', sortable: true, numeric: true, cell: i => (hasPrice(i) ? <span className="tabular">{formatCurrency(issueCost(i))}</span> : <span className="text-ink-muted">No price</span>) },
    { id: 'issued_by', header: 'Issued by', sortable: true, hideBelow: 'md', cell: i => i.issued_by || <span className="text-ink-muted">Not recorded</span> },
    { id: 'notes', header: 'Notes', hideBelow: 'lg', cell: i => <span className="line-clamp-2 max-w-[16rem]">{i.notes || <span className="text-ink-muted">None</span>}</span> },
  ];

  const bulk = useBulkSelection(list.items, filtered, rowId);
  const { confirmBulkDelete, deleting } = useBulkDelete();
  const removeMany = () => void confirmBulkDelete({
    title: `Delete ${bulk.chosen.length} ${bulk.chosen.length === 1 ? 'issue record' : 'issue records'}?`,
    message: 'They go to Recently deleted, where a manager can put each one back exactly as it was.',
    ids: bulk.chosen.map(r => r.id), run: id => deleteIssue(Number(id)).then(r => { invalidateSparesCache(); return r; }), singular: 'issue record', plural: 'issue records',
    after: async () => { bulk.clear(); await refresh(); },
  });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Stock issues' }]}
        title="Stock issues"
        description={scope ? `Record the items issued to people, and look back over the cost — showing ${scope} only.` : 'Record the items issued to people, and look back over the cost.'}
      />

      <div className="flex flex-col gap-3">
        <MetricGrid compact>
          <MetricTile compact label="Total records" value={s?.total} {...statTile} />
          <MetricTile compact label="Today" value={s?.today} {...statTile} />
          <MetricTile compact label="This week" value={s?.this_week} {...statTile} />
          <MetricTile compact label="Recipients" value={s?.unique_recipients} {...statTile} />
          <MetricTile compact label="Total cost" value={list.loaded ? formatCurrencyShort(totalCost) : undefined} loading={list.loading && !list.loaded} unavailable={unavailable} />
        </MetricGrid>
        {stats.error && <Notice tone={stats.loaded ? 'warning' : 'danger'} title={stats.loaded ? 'Summary figures may be out of date' : 'Summary figures could not be loaded'} action={<Button size="sm" icon="refresh" onClick={() => stats.refetch()}>Try again</Button>}>{stats.error}</Notice>}
      </div>

      <Panel title="Find a part" description="Type a code or a description — add what you find straight to the issue below.">
        <SpareLookup
          spares={spares.items}
          loading={spares.loading}
          loaded={spares.loaded}
          error={spares.error && !spares.loaded ? spares.error : null}
          onRetry={() => spares.refetch()}
          onAdd={addToIssue}
        />
      </Panel>

      <IssueForm
        ref={issueFormRef}
        spares={spares.items}
        sparesError={spares.error && !spares.loaded ? spares.error : null}
        onRetrySpares={() => spares.refetch()}
        defaultIssuedBy={profile?.full_name || profile?.email || ''}
        onRecorded={refresh}
        collapsible
        forceOpenSignal={openSignal}
        onActivity={() => setOpenSignal(s => s + 1)}
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Stock issue sections">
          <TabsTrigger value="log" icon="issues">Issue log</TabsTrigger>
          <TabsTrigger value="analytics" icon="analytics">Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="log" className="mt-4 flex flex-col gap-4">
          <Toolbar
            trailing={(<ExportButton
              disabled={issues.length === 0} pending={fb.pending} success={fb.success}
              items={[
                { label: 'Excel (.xlsx)', icon: 'table-view', onSelect: () => run(() => exportIssuesExcel(issues), `Excel downloaded, ${issues.length} issues.`) },
                { label: 'PDF', icon: 'pdf', onSelect: () => run(() => exportIssuesPdf(issues), `PDF downloaded, ${issues.length} issues.`) },
              ]}
            />)}
            filtered={hasFilters}
            onClear={clearFilters}
            activeCount={[dateFrom, dateTo].filter(Boolean).length}
            moreFilters={(
              <>
              <FilterField label="From date"><Input type="date" aria-label="From date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></FilterField>
              <FilterField label="To date"><Input type="date" aria-label="To date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></FilterField>
              </>
            )}
          >
            <SearchField value={search} onValueChange={setSearch} placeholder="Search recipient, item or notes" wrapperClassName="min-w-56 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
          </Toolbar>
          <BulkBar {...bulk.bar} actions={<><ExportButton size="sm" label="Download selected" items={[{ label: 'Excel (.xlsx)', icon: 'table-view', onSelect: () => run(() => exportIssuesExcel(bulk.chosen), `Excel downloaded, ${bulk.chosen.length} issues.`) }, { label: 'PDF', icon: 'pdf', onSelect: () => run(() => exportIssuesPdf(bulk.chosen), `PDF downloaded, ${bulk.chosen.length} issues.`) }]} /><Button size="sm" variant="danger" icon="delete" pending={deleting} onClick={removeMany}>Delete selected</Button></>} />
          <DataRegion
            status={status} subject="stock issues" error={list.error} onRetry={() => refresh()}
            empty={hasFilters
              ? <EmptyState icon="search" title="No issue records match" description="Try a different search or dates." action={<Button onClick={clearFilters}>Clear filters</Button>} />
              : scope ? <EmptyState icon="issues" title={`No ${scope} issues recorded yet`} description="Use the form above to record the first one." /> : <EmptyState icon="issues" title="No issues recorded yet" description="Use the form above to record the first one." />}
          >
            <p className="font-sans text-caption text-ink-muted">{filtered.length} {filtered.length === 1 ? 'record' : 'records'}{filtered.length !== issues.length ? ` of ${issues.length}` : ''}<UpdatedCaption at={list.updatedAt} /></p>
            <DataTable {...bulk.table} rowSelectLabel={r => `Select the issue to ${r.recipient_name} on ${fmtDateTime(r.issued_at)}`}
              caption="Stock issue log" stillKey={listCalm} rows={rows} columns={COLUMNS} getRowId={i => String(i.id)} sort={sort} onSortChange={setSort}
              onRowActivate={i => setViewingId(i.id)}
              rowActions={i => <RowActions subject={`issue to ${i.recipient_name} on ${fmtDateTime(i.issued_at)}`} onEdit={() => setEditingId(i.id)} onDelete={() => void remove(i)} />}
            />
          </DataRegion>
        </TabsContent>

        <TabsContent value="analytics" className="mt-4">
          {list.loaded ? <AnalyticsPanel issues={issues} /> : <Notice tone={list.error ? 'danger' : 'info'} title={list.error ? 'The issue log could not be loaded' : 'Loading the issue log'} action={list.error ? <Button size="sm" icon="refresh" onClick={() => refresh()}>Try again</Button> : undefined}>{list.error ?? 'The analysis follows when the log has loaded.'}</Notice>}
        </TabsContent>
      </Tabs>

      <Dialog
        open={!!viewing} onOpenChange={o => { if (!o) setViewingId(null); }}
        title={viewing ? `Issue to ${viewing.recipient_name}` : 'Issue'} description={viewing ? fmtDateTime(viewing.issued_at) : undefined} size="lg"
        footer={viewing && (<DetailActions onEdit={() => { setEditingId(viewing.id); setViewingId(null); }} onDelete={() => remove(viewing)} onClose={() => setViewingId(null)} />)}
      >
        {viewing && (
          <div className="flex flex-col gap-4">
            <FactList>
              <Fact label="Issued by">{viewing.issued_by}</Fact>
              <Fact label="Recipient ID">{viewing.recipient_id}</Fact>
            </FactList>
            <ul className="flex flex-col gap-2" aria-label="Items issued">
              {(viewing.items ?? []).map((it, n) => (
                <li key={n} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-control border border-line bg-surface-subtle px-3 py-2 font-sans text-body-sm">
                  {it.stock_code && <span className="w-24 shrink-0 truncate font-mono font-semibold text-ink">{it.stock_code}</span>}
                  <span className="min-w-0 flex-1 text-ink [overflow-wrap:anywhere]">{it.description}</span>
                  <span className="tabular text-ink">{it.qty} {it.unit || 'UN'}</span>
                  {(it.unit_price || 0) > 0 ? <span className="tabular font-medium text-ink">{formatCurrency(lineTotal(it.qty, it.unit_price || 0))}</span> : <StatusBadge tone="neutral">No price</StatusBadge>}
                </li>
              ))}
            </ul>
            {issueCost(viewing) > 0 && <p className="text-right font-sans text-body text-ink-muted">Total <span className="font-semibold text-ink tabular">{formatCurrency(issueCost(viewing))}</span></p>}
            {viewing.notes && <p className="whitespace-pre-wrap rounded-control bg-surface-subtle p-3 font-sans text-body text-ink [overflow-wrap:anywhere]">{viewing.notes}</p>}
          </div>
        )}
      </Dialog>

      {editing && <EditIssueDialog
        key={editing.id}
        issue={editing}
        onClose={() => setEditingId(null)}
        onSave={async (issue, payload) => {
          try {
            const done = await updateIssue(issue.id, payload);
            invalidateSparesCache();
            toast.success('Issue record updated.');
            (done?.stock_warnings ?? []).forEach(w => toast.warning(w, { duration: TOAST_WARNING_MS }));
            setEditingId(null);
            await refresh();
            return done;
          } catch (e) {
            toast.error(`The record was not updated: ${(e as Error).message}`);
            return null;
          }
        }}
      />}
    </div>
  );
}

export default function IssuesPage() {
  return <AppShell migrated><IssuesContent /></AppShell>;
}

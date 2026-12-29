// app/ppe/page.tsx — personal protective equipment: who holds what, what is overdue or about to be, To order and Ordered
// lists for restocking (collection slip before collection, issued slip after), the replacement matrix that sets expiry
// dates, and the summaries and downloads. Everything on the page comes from the issued records.
'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import {
  Button, DataRegion, EmptyState, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, MotionList, MotionListItem, Notice, PageHeader, Pagination, RecordCard, SearchField, Segmented, Select, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger, Toolbar, UpdatedCaption,
  deriveDataStatus, isTransientStatus, pageSlice, useConfirm, MoreMenu,
  LoadingPulse, ZoomLink, ViewToggle, VIEW_CARDS_TABLE, useViewPreference,
} from '@/components/ui-system';
import { useAuth } from '@/lib/auth-context';
import { todayLocal } from '@/lib/dates';
import { fmtDate } from '@/components/shared/utils';
import { latestUpdated } from '@/lib/format';
import { formatMineNumber } from '@/lib/registerMatch';
import { normalizeSection } from '@/lib/sections';
import { compareSections, enrichPPERecords, followUpGroups, normalizeEmployeeId, ppePersonKey, type OrderListEntry } from './calcPPE';
import { DueItems } from './DueItems';
import { RainsuitView } from './RainsuitView';
import { IssueLogView } from './IssueLogView';
import { GapsView } from './GapsView';
import { MatrixDialog } from './MatrixDialog';
import { PPETable } from './PPETable';
import { OrderListView, type BasketAddables } from './OrderListView';
import { OrderedView } from './OrderedView';
import { FollowupsView } from './FollowupsView';
import { toOrderEntry } from './DueItems';
import { PPEBulkIssueForm } from './PPEBulkIssueForm';
import { PPEIssueForm } from './PPEIssueForm';
import { EmployeePPEDetail, PPEItemDetail, type ItemActions } from './PPEItemViews';
import { NO_EMPLOYEE_FILTERS, filterEmployees, groupByEmployee, renewalTarget, sectionCounts, standing, summarise, trailingBonusCount, type EmployeeFilters, type EmployeeView } from './ppeLogic';
import { addableInWindow, addableSoon, buildBasket, coveredRecordIds, excludedRecordIds, orderStages, weekWindow, type BasketLine, type BasketRegister } from './orderBasket';
import { NO_TYPE_FILTER, loadTypeFilter, matchesTypeFilter, saveTypeFilter, typeOptions, type TypeFilter } from './ppeTypes';
import { typeName } from './ppeMeta';
import { SummaryView } from './SummaryView';
import { DueLookup } from './DueLookup';
import { BudgetView } from './budget/BudgetView';
import { applyMatrixAll, applyMatrixType, correctPPEIssue, createPPERecord, deletePPERecord, postPPEEvent, setMatrixInterval, setPPEStatus, toEventBody, updatePPERecord, usePPEEvents, usePPEMatrix, usePPERecords, usePPERequirements, useRosterRows, type PPECorrectionRequest } from './usePPEData';
import { PPECorrectionDialog, type PPECorrectionTarget } from './PPECorrectionDialog';
import { useOrderList } from './useOrderList';
import type { EmployeeWithPPE, FormState, PPERecord } from './types';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { useDepartmentSwitch, type DepartmentView } from '@/lib/useDepartmentSwitch';
import { summariseNames, useBulkDelete } from '@/lib/useBulkDelete';
import { RegisterFlag, RegisterNotice, useRegisterCheck } from '@/components/shared/RegisterCheck';

const ALL = 'all';

function PPEContent() {
  const confirm = useConfirm();
  const confirmDelete = useConfirmDelete();
  const { confirmBulkDelete, deleting } = useBulkDelete();
  const dept = useDepartmentSwitch();
  const miningView = dept.param === 'Mining';
  const recs = usePPERecords(dept.param);
  const roster = useRosterRows(dept.param);
  // The matrix dialog edits the Mining policy when the Mining register is showing: a company save would recalculate
  // Engineering rows too, so the scope always follows the register on screen.
  const matrix = usePPEMatrix(miningView ? 'Mining' : undefined);
  // The rainsuit register reads size requirements; it only exists for Engineering, so Mining makes no new request.
  const requirements = usePPERequirements(miningView ? undefined : dept.param, !miningView);
  // The Issue Log reads the durable event history; it only exists for Mining, so Engineering makes no new request.
  const events = usePPEEvents(miningView ? 'Mining' : undefined, miningView);
  const order = useOrderList(dept.param);
  const searchParams = useSearchParams();
  // Home dashboard tiles deep-link here: ?view=due&standing=soon|overdue opens Due items on that screen. Read once, like ?person= below.
  const [tab, setTab] = useState(() => (searchParams.get('view') === 'due' ? 'due' : 'employees'));
  const [dueStanding] = useState<'soon' | 'overdue'>(() => (searchParams.get('standing') === 'soon' ? 'soon' : 'overdue'));
  const [viewMode, setViewMode] = useViewPreference('ppe', VIEW_CARDS_TABLE);
  const [f, setF] = useState<EmployeeFilters>(NO_EMPLOYEE_FILTERS);
  const { scope, isAtLeast, department: accountDepartment, user } = useAuth();
  const [form, setForm] = useState<{ record: PPERecord | null; prefill: PPERecord | null; employee: EmployeeWithPPE | null; fulfils: string | null } | null>(null);
  const [holderId, setHolderId] = useState<string | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState<{ record: PPERecord; target: PPECorrectionTarget } | null>(null);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const register = useRegisterCheck(dept.param);
  const [unmatchedOnly, setUnmatchedOnly] = useState(false);
  const [typeFilter, setTypeFilterState] = useState<TypeFilter>(() => (typeof window === 'undefined' ? NO_TYPE_FILTER : loadTypeFilter(k => window.localStorage.getItem(k))));
  // Patches merge functionally: the lens Reset fires two changes at once (clear the types, back to include), and two
  // full-object sets would clobber each other on the stale render's copy, leaving the old types behind.
  const patchTypeFilter = (patch: Partial<TypeFilter>) => setTypeFilterState(prev => ({ ...prev, ...patch }));
  useEffect(() => { saveTypeFilter((k, v) => window.localStorage.setItem(k, v), typeFilter); }, [typeFilter]);

  const records = useMemo(() => enrichPPERecords(recs.items, roster.items), [recs.items, roster.items]);
  const holders = useMemo(() => groupByEmployee(records, roster.items), [records, roster.items]);
  const today = todayLocal();
  const basketRegister = useMemo<BasketRegister>(() => {
    const known = new Set<string>(); const archived = new Set<string>(); const sections = new Map<string, string>();
    roster.items.forEach(e => { const id = ppePersonKey(e); if (!id) return; known.add(id); if (e.archived === true) archived.add(id); if (e.section) sections.set(id, e.section); });
    return { known, archived, sections };
  }, [roster.items]);
  const registerSections = useMemo(() => [...new Set([...(basketRegister.sections?.values() ?? [])].map(s => normalizeSection(s)))].filter(s => s !== 'Unassigned').sort(compareSections), [basketRegister]);
  const basket = useMemo(() => buildBasket(records, order.entries, basketRegister, today), [records, order.entries, basketRegister, today]);
  const covered = useMemo(() => coveredRecordIds(basket), [basket]);
  const shutOut = useMemo(() => excludedRecordIds(basket.excluded), [basket]);
  // The type lens narrows what the basket shows and offers, never what covers a record (adding stays gated on the whole
  // list) nor the tidy banner (data hygiene transcends the lens).
  const visibleByType = useMemo(() => records.filter(r => matchesTypeFilter(r.ppe_type, typeFilter)), [records, typeFilter]);
  const basketView = useMemo(() => {
    const b = buildBasket(visibleByType, order.entries, basketRegister, today);
    const lines = b.lines.filter(l => matchesTypeFilter(l.ppe_type, typeFilter));
    return { ...b, lines, counts: { auto: lines.filter(l => l.origin === 'auto').length, manual: lines.filter(l => l.origin === 'manual').length, free: lines.filter(l => l.origin === 'free').length, excluded: b.excluded.length }, twins: basket.twins, notDueLegacy: basket.notDueLegacy, renewed: basket.renewed };
  }, [visibleByType, order.entries, basketRegister, today, basket, typeFilter]);
  const followUps = useMemo(() => followUpGroups(order.entries, today), [order.entries, today]);
  const followUpCount = followUps.reduce((n, g) => n + g.lines.length, 0);
  const thisWeek = useMemo(() => weekWindow(today, 0), [today]);
  const nextWeek = useMemo(() => weekWindow(today, 1), [today]);
  const addables = useMemo<BasketAddables>(() => ({
    thisWeek: { ...thisWeek, records: addableInWindow(visibleByType, basketRegister, covered, shutOut, thisWeek.from, thisWeek.to) },
    nextWeek: { ...nextWeek, records: addableInWindow(visibleByType, basketRegister, covered, shutOut, nextWeek.from, nextWeek.to) },
    soon: addableSoon(visibleByType, basketRegister, covered, shutOut, today),
  }), [visibleByType, basketRegister, covered, shutOut, thisWeek, nextWeek, today]);
  // ?person= from a Personnel link: the matching card is ringed and scrolled to, once, without opening it.
  // Read once (a later navigation keeps its own URL); an unknown or filtered-out number is silently ignored.
  const [personParam] = useState(() => (searchParams.get('person') || '').trim());
  const personTarget = useMemo(() => (personParam ? holders.find(h => normalizeEmployeeId(h.employee_id) === normalizeEmployeeId(personParam)) ?? null : null), [holders, personParam]);
  const personRef = useRef<HTMLLIElement | null>(null);
  const personScrolled = useRef(false);
  useEffect(() => {
    if (personTarget && personRef.current && !personScrolled.current) {
      personScrolled.current = true;
      const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      personRef.current.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [personTarget]);
  // Archived people are hidden from the browsing views by default but never from the data-quality notice
  // (unmatched), the issue form, the order list or the matrix (D17); due always excludes them (D18).
  const [showArchived, setShowArchived] = useState(false);
  const archivedCount = useMemo(() => holders.filter(h => h.archived === true).length, [holders]);
  const visibleHolders = useMemo(() => (showArchived ? holders : holders.filter(h => h.archived !== true)), [holders, showArchived]);
  const visibleRecords = useMemo(() => visibleHolders.flatMap(h => h.records), [visibleHolders]);
  const activeHolders = useMemo(() => holders.filter(h => h.archived !== true), [holders]);
  const sections = useMemo(() => sectionCounts(visibleHolders), [visibleHolders]);
  const dueSections = useMemo(() => sectionCounts(activeHolders), [activeHolders]);
  // A scoped account's section is pinned, not chosen: the Section filters are
  // hidden and every other filter applies within their section.
  const effF = useMemo(() => (scope ? { ...f, section: scope } : f), [f, scope]);
  const inSection = useMemo(() => (effF.section === ALL ? activeHolders : activeHolders.filter(h => normalizeSection(h.section) === effF.section)), [activeHolders, effF.section]);
  const sectionRecords = useMemo(() => inSection.flatMap(h => h.records), [inSection]);
  // A pseudo-holder the register rule itself links (blank record number, same-named
  // numberless register person) is not flagged: groupByEmployee normally attaches
  // those records to the person, and this keeps any remainder honest too.
  const unmatched = useMemo(() => holders.filter(h => register.matchOf(h) !== 'linked' && (h.unmatched === true || !h.employee_db_id)), [holders, register]);
  const unmatchedRecordIds = useMemo(() => unmatched.flatMap(h => h.records.map(r => r.id)), [unmatched]);
  const shown = useMemo(() => filterEmployees(unmatchedOnly ? unmatched : visibleHolders, effF), [visibleHolders, unmatched, unmatchedOnly, effF]);
  const [page, setPage] = useState(1);
  const pageShown = useMemo(() => pageSlice(shown, page, 25), [shown, page]);
  const listCalm = JSON.stringify([effF, unmatchedOnly, showArchived, page]);
  const stats = useMemo(() => summarise(visibleRecords, visibleHolders), [visibleRecords, visibleHolders]);
  const scoped = useMemo(() => summarise(sectionRecords.filter(r => matchesTypeFilter(r.ppe_type, typeFilter)), inSection), [sectionRecords, inSection, typeFilter]);
  const lensPool = useMemo(() => { const arch = new Set(holders.filter(h => h.archived === true).map(ppePersonKey)); return records.filter(r => r.status === 'active' && !arch.has(ppePersonKey(r))); }, [records, holders]);
  const typeOpts = useMemo(() => typeOptions(lensPool), [lensPool]);
  const holder = useMemo(() => holders.find(h => ppePersonKey(h) === holderId) ?? null, [holders, holderId]);
  const item = useMemo(() => records.find(r => String(r.id) === itemId) ?? null, [records, itemId]);
  const itemReadOnly = item ? holders.find(h => h.records.some(r => r.id === item.id))?.archived === true : false;
  const hiddenAllArchived = !showArchived && archivedCount > 0 && visibleHolders.length === 0;
  const status = deriveDataStatus({ loaded: recs.loaded, loading: recs.loading, error: recs.error, errorStatus: recs.errorStatus, count: shown.length, transient: isTransientStatus(recs.errorStatus) });
  const tile = { loading: recs.loading && !recs.loaded, unavailable: !recs.loaded && !recs.loading };
  const set = (patch: Partial<EmployeeFilters>) => setF(prev => ({ ...prev, ...patch }));
  const filtered = unmatchedOnly || f.view !== 'all' || f.section !== ALL || f.search !== '';
  const reload = () => { void recs.refetch(); void events.refetch(); if (!miningView) void requirements.refetch(); };
  // Correcting a mistaken issue date goes through a correction event (supervisor + reason kept in the log);
  // the server enforces manager+, so the affordance is only shown there.
  const openCorrect = (record: PPERecord, target: PPECorrectionTarget) => setCorrecting({ record, target });
  const correctHandler = isAtLeast('manager') ? openCorrect : undefined;
  const submitCorrection = async (req: PPECorrectionRequest) => { await correctPPEIssue(req, dept.param); reload(); };
  const nameOf = useCallback((id: string, dbId?: number | null) => holders.find(h => dbId ? h.employee_db_id === dbId : !!id && h.employee_id === id)?.employee_name ?? '', [holders]);
  // Mining bulk issues go through the same atomic event path as single issues (one event per person, quantity 1),
  // so the Issue Log stays complete; Engineering bulk keeps posting records directly.
  const bulkCreateOne = miningView ? async (d: Partial<FormState>) => { await postPPEEvent(toEventBody({ employee_id: d.employee_id ?? '', employee_db_id: d.employee_db_id, size: d.size, ppe_type: d.ppe_type ?? 'helmet', issue_date: d.issue_date ?? todayLocal(), quantity: 1 }), 'Mining'); } : undefined;

  const openIssue = (employee: EmployeeWithPPE | null = null) => { setHolderId(null); setForm({ record: null, prefill: null, employee, fulfils: null }); };
  const openEdit = (r: PPERecord) => { setItemId(null); setHolderId(null); setForm({ record: r, prefill: null, employee: holders.find(h => h.records.some(item => item.id === r.id)) ?? null, fulfils: null }); };
  const issueFromOrder = (e: OrderListEntry) => {
    const old = records.find(r => String(r.id) === e.record_id);
    const h = holders.find(x => old ? x.records.some(r => r.id === old.id) : !!e.employee_id && x.employee_id === e.employee_id) ?? null;
    setForm({ record: null, employee: h, fulfils: e.record_id, prefill: { id: '', employee_id: h?.employee_id ?? e.employee_id, employee_db_id: old?.employee_db_id ?? h?.employee_db_id, employee_name: e.employee_name, position: h?.position ?? '', department: '', ppe_type: e.ppe_type, item_name: e.item_name, size: e.size, issue_date: todayLocal(), expiry_date: null, condition: 'good', status: 'active', notes: old?.notes ?? '', issued_by: old?.issued_by ?? '', location: old?.location ?? 'Workshop', mine_section: h?.section ?? '' } });
  };
  // Closing out a line an issue fulfilled: an ordered line is stamped issued (it joins the issued-slip pool);
  // any other line simply drops off To order, as before.
  const closeOrderLine = (recordId: string) => {
    const ent = order.entries.find(e => e.record_id === recordId);
    if (ent?.ordered_at && !ent.issued_slip_id) order.stamp([recordId], { issued_at: todayLocal() });
    else order.remove(recordId);
  };
  const save = async (data: FormState, id?: string) => {
    // Issuing from Ordered renews the item that was on it: that record is updated in place and reads "In date" again, with its next
    // due date counted from the new issue date. It is not marked "returned": a worn-out or expired item is kept by the person.
    const renewed = id ? undefined : renewalTarget(records, form?.fulfils, data);
    // Slips stay optional: a direct issue reconciles the order list below, so no collection slip is needed
    // for the data to stay sound. A bonus issue never closes a line — the scheduled due date still stands.
    const bonus = data.bonus_issue === true;
    let savedId: string | undefined = id;
    if (id) { await updatePPERecord(id, data); }
    else if (renewed) { await updatePPERecord(String(renewed.id), { ...data, ...(renewed.updated_at ? { expected_updated_at: renewed.updated_at } : {}) }); savedId = String(renewed.id); }
    // A fresh Mining issue is one atomic event: the server projects the register row from it, so the card, the log
    // and the summary all update from the same write and a retried tap cannot duplicate it. Order-list renewals and
    // Engineering issues keep the record path above.
    else if (miningView) { const event = (await postPPEEvent(toEventBody({ employee_id: data.employee_id, employee_db_id: data.employee_db_id, size: data.size, ppe_type: data.ppe_type, issue_date: data.issue_date, quantity: data.quantity ?? 1 }), 'Mining')) as { record_id?: string | number | null } | null | undefined; savedId = event?.record_id != null ? String(event.record_id) : undefined; }
    else { const created = (await createPPERecord(data)) as { id?: string | number } | null | undefined; savedId = created?.id != null ? String(created.id) : undefined; }
    if (!bonus) {
      if (form?.fulfils && form.fulfils !== savedId) closeOrderLine(form.fulfils);
      // Close by the resulting record id (a folded re-issue keeps its id), so direct issues reconcile the
      // order list even for a person with no mine number or a corrected size; the sweep below mops up the rest.
      if (savedId) closeOrderLine(savedId);
      if (data.employee_id) order.removeFulfilled(data.employee_id, data.ppe_type, data.size);
    }
    reload();
  };
  const remove = async (r: PPERecord) => {
    await confirmDelete({ title: 'Delete this PPE record?', message: `${typeName(r.ppe_type)} for ${r.employee_name}. This cannot be undone.`, what: 'The record', run: async () => { await deletePPERecord(r.id); setItemId(null); }, done: 'Record deleted.', after: () => recs.refetch() });
  };
  const removeUnmatched = () => {
    if (!unmatchedRecordIds.length) return;
    const n = unmatchedRecordIds.length;
    void confirmBulkDelete({
      title: `Delete ${n} unmatched PPE ${n === 1 ? 'record' : 'records'}?`,
      message: `All PPE records for ${summariseNames(unmatched.map(h => h.employee_name))}. This cannot be undone.`,
      ids: unmatchedRecordIds, run: id => deletePPERecord(String(id)), singular: 'PPE record', plural: 'PPE records', after: () => recs.refetch(),
    });
  };
  const toggleNotRequired = async (r: PPERecord) => {
    const next = r.status === 'not_required' ? 'active' : 'not_required';
    try { await setPPEStatus(r.id, next); toast.success(next === 'not_required' ? 'Marked as not required.' : 'Marked active again.'); await recs.refetch(); }
    catch (e) { toast.error(`The status was not changed: ${(e as Error).message}`); }
  };
  const bulkNotRequired = async (ids: string[]) => {
    const results = await Promise.allSettled(ids.map(id => setPPEStatus(id, 'not_required')));
    const ok = results.filter(r => r.status === 'fulfilled').length;
    const first = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (ok) toast.success(`${ok} ${ok === 1 ? 'item' : 'items'} marked not required.`);
    if (first) toast.error(`${ids.length - ok} could not be updated: ${(first.reason as Error).message}`);
    await recs.refetch();
  };
  const toggleArchive = async (r: PPERecord) => {
    const next = r.status === 'archived' ? 'active' : 'archived';
    try { await setPPEStatus(r.id, next); toast.success(next === 'archived' ? 'Archived.' : 'Restored to active.'); await recs.refetch(); }
    catch (e) { toast.error(`The status was not changed: ${(e as Error).message}`); }
  };
  const archiveAll = async (h: EmployeeWithPPE) => {
    const ids = h.records.filter(r => r.status !== 'archived').map(r => String(r.id));
    if (!ids.length) return;
    if (!await confirm({ title: `Archive all ${ids.length} ${ids.length === 1 ? 'item' : 'items'} for ${h.employee_name}?`, message: `${ids.length} eligible ${ids.length === 1 ? 'item' : 'items'} held by ${h.employee_name} will be archived. Each item can be restored on its own afterwards.`, confirmLabel: 'Archive all items' })) return;
    const results = await Promise.allSettled(ids.map(id => setPPEStatus(id, 'archived')));
    const ok = results.filter(r => r.status === 'fulfilled').length;
    const first = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (ok) toast.success(`${ok} ${ok === 1 ? 'item' : 'items'} archived.`);
    if (first) toast.error(`${ids.length - ok} could not be archived: ${(first.reason as Error).message}`);
    await recs.refetch();
  };
  const addToOrder = (entries: OrderListEntry[]) => { const addable = entries.filter(e => !covered.has(e.record_id)); const fresh = addable.filter(e => !order.has(e.record_id)).length; order.addMany(addable); toast.success(fresh ? `${fresh} ${fresh === 1 ? 'item' : 'items'} added to To order.` : 'Already on To order.'); };
  // Marking ordered: stored lines are stamped; automatic lines (no stored entry yet) are created already stamped.
  const markOrderedLines = (lines: BasketLine[]) => {
    const today = todayLocal();
    const storedIds = lines.filter(l => order.has(l.record_id)).map(l => l.record_id);
    const fresh: OrderListEntry[] = lines.filter(l => !order.has(l.record_id)).flatMap(l => {
      const r = records.find(x => String(x.id) === l.record_id);
      return r ? [{ ...toOrderEntry(r), ordered_at: today }] : [];
    });
    if (storedIds.length) order.stamp(storedIds, { ordered_at: today });
    if (fresh.length) order.addMany(fresh);
    const n = storedIds.length + fresh.length;
    if (n) toast.success(`${n} ${n === 1 ? 'item' : 'items'} marked ordered. Find ${n === 1 ? 'it' : 'them'} on the Ordered tab.`);
  };
  const markAllOrdered = async () => {
    if (!basket.lines.length) return;
    if (!await confirm({ title: `Mark all ${basket.lines.length} lines ordered?`, message: 'Every line on To order moves to Ordered, ready for a collection slip. Lines can be sent back individually.', confirmLabel: 'Mark all ordered' })) return;
    markOrderedLines(basket.lines);
  };
  const stages = useMemo(() => orderStages(order.entries), [order.entries]);
  const keepManual = (ids: string[]) => { ids.forEach(id => order.update(id, { kind: 'line', source: 'manual' })); };
  const actions: ItemActions = {
    onView: r => setItemId(String(r.id)), onEdit: openEdit, onDelete: remove, onToggleNotRequired: toggleNotRequired, onToggleArchive: toggleArchive,
    onOrder: r => { addToOrder([{ record_id: String(r.id), employee_id: r.employee_id, employee_name: r.employee_name, ppe_type: r.ppe_type, item_name: r.item_name, size: r.size, expiry_date: r.expiry_date }]); }, ordered: r => covered.has(String(r.id)),
  };

  const setInterval = async (type: string, months: number) => {
    const res = await setMatrixInterval(type, months, miningView ? 'Mining' : undefined);
    matrix.setMatrix(m => ({ ...m, [type]: months }));
    toast.success(res?.updated ? `Interval saved. ${res.updated} existing ${res.updated === 1 ? 'item' : 'items'} recalculated.` : 'Interval saved.');
    if (res?.updated) reload();
  };
  const recalc = async (type: string) => {
    const count = records.filter(r => r.ppe_type === type && r.status === 'active').length;
    const months = matrix.matrix[type];
    if (!await confirm({ title: months === 0 ? `Clear the expiry on ${count} active ${typeName(type)} items?` : `Reset the expiry of ${count} active ${typeName(type)} items to issue date plus ${months} months?`, message: 'This overwrites their current expiry dates.', confirmLabel: 'Recalculate', destructive: true })) return;
    const res = await applyMatrixType(type, miningView ? 'Mining' : undefined);
    toast.success(`Recalculated ${res?.updated ?? count} ${typeName(type)} items.`); reload();
  };
  const recalcAll = async () => {
    const n = records.filter(r => r.status === 'active').length;
    if (!await confirm({ title: `Recalculate the expiry of all ${n} active items?`, message: 'Uses the current matrix for every type and overwrites their current expiry dates.', confirmLabel: 'Recalculate all', destructive: true })) return;
    const res = await applyMatrixAll(miningView ? 'Mining' : undefined);
    toast.success(`Recalculated ${res?.total_updated ?? 0} items across all types.`);
    if (res?.failed?.length) throw new Error(`These types could not be recalculated: ${res.failed.map(typeName).join(', ')}.`);
    reload();
  };

  const badges = (h: EmployeeWithPPE) => {
    if (h.records.length === 0) return <StatusBadge tone="neutral">No PPE issued yet</StatusBadge>;
    const o = h.records.filter(r => standing(r) === 'overdue').length; const s = h.records.filter(r => standing(r) === 'soon').length;
    return <>{o > 0 && <StatusBadge tone="danger">{o} overdue</StatusBadge>}{s > 0 && <StatusBadge tone="warning">{s} expiring soon</StatusBadge>}{o === 0 && s === 0 && <StatusBadge tone="success">Up to date</StatusBadge>}</>;
  };
  // The tiles own all/active/soon/overdue; Show adds only the two states tiles don't name.
  const SHOW_VIEWS: { value: EmployeeView; label: string }[] = [
    { value: 'all', label: `Everyone (${visibleHolders.length})` },
    { value: 'none', label: `No PPE yet (${visibleHolders.filter(h => h.records.length === 0).length})` },
    { value: 'premature', label: `Premature failures (${visibleHolders.filter(h => h.records.some(r => r.premature_failure === true)).length})` },
  ];
  const statusViewLabel = f.view === 'active' ? 'Active items' : f.view === 'soon' ? 'Expiring soon' : f.view === 'overdue' ? 'Overdue' : null;
  const showOptions = statusViewLabel ? [{ value: 'status', label: `${statusViewLabel} (status above)` }, ...SHOW_VIEWS] : SHOW_VIEWS;
  const showValue = statusViewLabel ? 'status' : f.view;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="PPE"
        description={miningView ? 'Who holds what, what is due, and what to order — the Mining register.' : scope ? `Who holds what, what is due, and what to order — showing ${scope} only.` : 'Who holds what, what is due, and what to order.'}
        actions={(
          <>
            {!accountDepartment && <MoreMenu items={[{ label: 'Replacement matrix', icon: 'settings', onSelect: () => setMatrixOpen(true) }]} />}
            <ZoomLink zoomId="ppe:new-bulk" className="inline-block"><Button variant="secondary" icon="employees" disabled={!recs.loaded} onClick={() => setBulkOpen(true)}>Issue to several people</Button></ZoomLink>
            <ZoomLink zoomId="ppe:new" className="inline-block"><Button variant="primary" icon="plus" disabled={!recs.loaded} onClick={() => openIssue()}>Issue PPE</Button></ZoomLink>
          </>
        )}
      />
      {roster.error && !roster.loaded && <Notice tone="warning" title="The personnel register could not be loaded" action={<Button size="sm" icon="refresh" onClick={() => roster.refetch()}>Try again</Button>}>{roster.error} Names and sections come from saved records until the register loads.</Notice>}

      {(dept.canSwitch || dept.pinnedDepartment) && (
        <div className="flex flex-wrap items-center gap-3" role="region" aria-label="Register">
          {dept.canSwitch ? (
            <Segmented<DepartmentView> label="Register" value={dept.active} onValueChange={dept.setActive} options={[{ value: 'Engineering', label: 'Engineering' }, { value: 'Mining', label: 'Mining' }]} />
          ) : (
            <StatusBadge tone="info">Mining register</StatusBadge>
          )}
          {miningView && <p className="font-sans text-caption text-ink-muted">Showing the Mining register. Issues, To order, Ordered and the summary cover Mining people only; the budget stays with Engineering.</p>}
        </div>
      )}

      {/* One compact status dropdown instead of four tiles: the counts keep the tiles' old
          filter shortcuts as menu rows, scoped to the current department register (stats). */}
      <div className="flex flex-wrap items-center gap-3">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="secondary" icon="analytics" iconAfter="chevron-down" className="max-sm:w-full" pending={tile.loading} disabled={tile.unavailable && !tile.loading} aria-label={recs.loaded && stats.overdue > 0 ? `PPE status, ${stats.overdue} overdue` : 'PPE status'}>
              {recs.loaded && stats.overdue > 0 ? `PPE status · ${stats.overdue} overdue` : 'PPE status'}
            </Button>
          </MenuTrigger>
          <MenuContent align="start" className="min-w-72">
            {([
              { view: 'all', label: 'People', detail: `${stats.employees} ${stats.employees === 1 ? 'person' : 'people'}`, tone: false },
              { view: 'active', label: 'Active items', detail: `${stats.active} ${stats.active === 1 ? 'item' : 'items'}`, tone: false },
              { view: 'soon', label: 'Expiring soon', detail: `${stats.soon} ${stats.soon === 1 ? 'item' : 'items'} across ${stats.employeesSoon} ${stats.employeesSoon === 1 ? 'person' : 'people'}`, tone: stats.soon > 0 },
              { view: 'overdue', label: 'Overdue', detail: `${stats.overdue} ${stats.overdue === 1 ? 'item' : 'items'} across ${stats.employeesOverdue} ${stats.employeesOverdue === 1 ? 'person' : 'people'}`, tone: stats.overdue > 0 },
            ] as const).map(row => {
              const active = tab === 'employees' && f.view === row.view;
              return (
                <MenuItem key={row.view} icon={active ? 'check' : undefined} aria-current={active ? 'true' : undefined} onSelect={() => { setTab('employees'); set({ view: row.view }); }}>
                  <span className="flex w-full items-center justify-between gap-6">
                    <span className={active ? 'font-medium' : undefined}>{row.label}</span>
                    <span className={`tabular ${row.tone ? 'font-medium text-danger' : 'text-ink-muted'}`}>{row.detail}</span>
                  </span>
                </MenuItem>
              );
            })}
          </MenuContent>
        </Menu>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="PPE sections">
          <TabsTrigger value="employees" icon="employees">Employees</TabsTrigger>
          <TabsTrigger value="due" icon="overdue">Due items</TabsTrigger>
<TabsTrigger value="lookup" icon="search">Due lookup</TabsTrigger>
          {miningView && <TabsTrigger value="log" icon="history">Issue log</TabsTrigger>}
        {miningView && <TabsTrigger value="gaps" icon="search">Gaps</TabsTrigger>}
          <TabsTrigger value="order" icon="cart" count={order.loaded ? basketView.lines.length : undefined}>To order</TabsTrigger>
          <TabsTrigger value="ordered" icon="task" count={order.loaded && stages.awaiting.length + stages.pool.length > 0 ? stages.awaiting.length + stages.pool.length : undefined}>Ordered</TabsTrigger>
          <TabsTrigger value="followups" count={order.loaded && followUpCount > 0 ? followUpCount : undefined} countTone="warning">Follow-ups</TabsTrigger>
          <TabsTrigger value="summary" icon="analytics">Summary</TabsTrigger>
          {!miningView && <TabsTrigger value="rainsuit" icon="ppe">Rainsuits</TabsTrigger>}
          {!miningView && <TabsTrigger value="budget" icon="cost">Budget</TabsTrigger>}
        </TabsList>

        <TabsContent value="employees" className="mt-4 flex flex-col gap-4">
          <Toolbar
            filtered={filtered}
            onClear={() => { setF(NO_EMPLOYEE_FILTERS); setUnmatchedOnly(false); }}
            trailing={<>
              {archivedCount > 0 && <Button size="sm" variant="ghost" icon="archive" aria-pressed={showArchived} onClick={() => setShowArchived(v => !v)}>{showArchived ? 'Hide archived' : `Show archived (${archivedCount})`}</Button>}
              <ViewToggle value={viewMode} onValueChange={setViewMode} options={VIEW_CARDS_TABLE} />
            </>}
          >
            <SearchField value={f.search} onValueChange={search => set({ search })} placeholder="Search name, ID or position" wrapperClassName="min-w-48 max-w-sm flex-1" />
            {!scope && (<Select aria-label="Section" className="w-44" value={f.section} onValueChange={v => set({ section: v })} options={[{ value: ALL, label: 'All sections' }, ...sections.map(([s, n]) => ({ value: s, label: `${s} (${n})` }))]} />)}
            <Select aria-label="Show" className="w-56" value={showValue} onValueChange={v => set({ view: v as EmployeeView })} options={showOptions} />
          </Toolbar>
          <RegisterNotice count={unmatchedRecordIds.length} noun="PPE record" only={unmatchedOnly} onToggle={() => setUnmatchedOnly(v => !v)} onDeleteAll={unmatchedRecordIds.length > 0 ? { count: unmatchedRecordIds.length, pending: deleting, run: removeUnmatched } : undefined} />
          <DataRegion
            status={status} subject="PPE records" error={recs.error} onRetry={reload}
            empty={filtered
              ? <EmptyState icon="search" title="No one matches" description="Try fewer filters." action={<Button onClick={() => { setF(NO_EMPLOYEE_FILTERS); setUnmatchedOnly(false); }}>Clear filters</Button>} />
              : hiddenAllArchived
              ? <EmptyState icon="archive" title="Everyone with PPE is archived" description="Show them to look through their records." action={<Button onClick={() => setShowArchived(true)}>Show archived</Button>} />
              : scope ? <EmptyState icon="ppe" title={`No ${scope} PPE issued yet`} description="Issue PPE to an employee to get started." action={<ZoomLink zoomId="ppe:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openIssue()}>Issue PPE</Button></ZoomLink>} /> : <EmptyState icon="ppe" title="No PPE issued yet" description="Issue PPE to an employee to get started." action={<ZoomLink zoomId="ppe:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openIssue()}>Issue PPE</Button></ZoomLink>} />}
          >
            <p className="font-sans text-caption text-ink-muted" role="status">{shown.length} {shown.length === 1 ? 'person' : 'people'}{shown.length !== visibleHolders.length ? ` of ${visibleHolders.length}` : ''}<UpdatedCaption at={latestUpdated(recs.updatedAt, roster.updatedAt)} /></p>
            {viewMode === 'table' ? (
              <PPETable employees={pageShown} onOpen={h => setHolderId(ppePersonKey(h))} onIssue={h => openIssue(h)} />
            ) : (
            <MotionList as="ul" calmKey={listCalm} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Employees">
              {pageShown.map(h => (
                <MotionListItem as="li" key={ppePersonKey(h) || h.records[0]?.id} ref={h === personTarget ? personRef : undefined} className="relative">
                  <ZoomLink zoomId={`ppe:holder:${ppePersonKey(h)}`} className="h-full">
                  <RecordCard
                    eyebrow={formatMineNumber(h.employee_id)} title={h.employee_name} subtitle={h.position || undefined} openLabel={`Open the PPE held by ${h.employee_name}`} onOpen={() => setHolderId(ppePersonKey(h))} selected={h === personTarget} statusPlacement="footer" status={<>{badges(h)}<RegisterFlag match={h.employee_db_id && !h.unmatched ? 'linked' : register.matchOf(h)} />{h.archived === true && <StatusBadge tone="neutral">Archived</StatusBadge>}</>}
                    facts={[...(h.records.length > 0 ? [{ label: 'Items', value: `${h.records.filter(r => r.status === 'active').length} active of ${h.records.length}` }] : []), ...(() => { const last = h.records.filter(r => r.issue_date).sort((a, b) => (b.issue_date ?? '').localeCompare(a.issue_date ?? ''))[0]; return last ? [{ label: 'Last issued', value: fmtDate(last.issue_date || '') }] : []; })(), ...(h.section ? [{ label: 'Section', value: normalizeSection(h.section) }] : []), ...(h.records.some(r => r.premature_failure === true) ? [{ label: 'Premature failures', value: h.records.filter(r => r.premature_failure === true).map(r => typeName(r.ppe_type)).join(', ') }] : []), ...(h.records.some(r => trailingBonusCount(r) > 0) ? [{ label: 'Bonus issues', value: h.records.filter(r => trailingBonusCount(r) > 0).map(r => typeName(r.ppe_type)).join(', ') }] : [])]}
                    action={h.archived !== true ? <ZoomLink zoomId="ppe:new" inline><IconButton icon="plus" size="sm" variant="ghost" label={`Add PPE for ${h.employee_name}`} onClick={() => openIssue(h)} /></ZoomLink> : undefined}
                  />
                  </ZoomLink>
                </MotionListItem>
              ))}
            </MotionList>
            )}
            {shown.length > 25 && <Pagination page={page} pageSize={25} total={shown.length} onPageChange={setPage} />}
          </DataRegion>
        </TabsContent>

        <TabsContent value="due" className="mt-4 flex flex-col gap-3">
          {!scope && (<Toolbar><Select aria-label="Section" className="w-44" value={f.section} onValueChange={v => set({ section: v })} options={[{ value: ALL, label: 'All sections' }, ...dueSections.map(([s, n]) => ({ value: s, label: `${s} (${n})` }))]} /></Toolbar>)}
          {recs.loaded ? <DueItems records={sectionRecords} initialMode={dueStanding} counts={{ overdue: scoped.overdue, soon: scoped.soon }} actions={actions} onBulkNotRequired={bulkNotRequired} onAddToOrder={addToOrder} sectionActive={scope ? true : f.section !== ALL} scopeName={scope ?? null} typeFilter={typeFilter} typeOptions={typeOpts} onTypeFilterChange={patchTypeFilter} /> : (recs.error ? <p className="font-sans text-body-sm text-ink-muted">The PPE records could not be loaded; see the Employees tab.</p> : <LoadingPulse compact label="Loading PPE records" />)}
        </TabsContent>

        <TabsContent value="lookup" className="mt-4">
          {recs.loaded ? <DueLookup holders={inSection} myName={user?.user_metadata?.full_name ?? user?.email?.split('@')[0]} /> : (recs.error ? <p className="font-sans text-body-sm text-ink-muted">The PPE records could not be loaded; see the Employees tab.</p> : <LoadingPulse compact label="Loading PPE records" />)}
        </TabsContent>

        {miningView && (
          <TabsContent value="log" className="mt-4">
            {events.loaded ? <IssueLogView events={events.items} nameOf={nameOf} /> : (events.error
              ? <p className="font-sans text-body-sm text-ink-muted">The movements could not be loaded. <Button size="sm" icon="refresh" onClick={() => events.refetch()}>Try again</Button> {events.error}</p>
              : <LoadingPulse compact label="Loading movements" />)}
          </TabsContent>
        )}
        {miningView && (
          <TabsContent value="gaps" className="mt-4">
            {recs.loaded ? <GapsView holders={activeHolders} /> : (recs.error
              ? <p className="font-sans text-body-sm text-ink-muted">The PPE records could not be loaded.</p>
              : <LoadingPulse compact label="Loading gaps" />)}
          </TabsContent>
        )}
        <TabsContent value="order" className="mt-4">
          <DataRegion
            status={deriveDataStatus({ loaded: order.loaded, loading: order.loading, error: order.error, errorStatus: order.errorStatus, count: 1, transient: isTransientStatus(order.errorStatus) })}
            subject="the to-order list" error={order.error} onRetry={() => { void order.refetch(); }}
          >
            <OrderListView basket={basketView} addables={addables} typeFilter={typeFilter} typeOptions={typeOpts} onTypeFilterChange={patchTypeFilter} registerSections={registerSections} onMarkOrdered={line => markOrderedLines([line])} onMarkAllOrdered={() => void markAllOrdered()} onRemove={order.remove} onRemoveMany={order.removeMany} onExclude={line => { order.exclude(line); toast.success('Excluded from the automatic list. Restore it below to bring it back.'); }} onRestore={order.restore} onUpdate={order.update} onToggleFollowUp={order.toggleFollowUp} onKeepManual={keepManual} onAddMany={addToOrder} onAddFree={draft => { order.addFree(draft); toast.success('Free line added to To order.'); }} onClearManual={order.clearManual} allowFreeLines={!miningView} />
          </DataRegion>
        </TabsContent>
        <TabsContent value="ordered" className="mt-4">
          <DataRegion
            status={deriveDataStatus({ loaded: order.loaded, loading: order.loading, error: order.error, errorStatus: order.errorStatus, count: 1, transient: isTransientStatus(order.errorStatus) })}
            subject="ordered items" error={order.error} onRetry={() => { void order.refetch(); }}
          >
            <OrderedView
              entries={order.entries} sections={basketRegister.sections}
              onIssue={issueFromOrder} onToggleFollowUp={order.toggleFollowUp}
              onMarkIssued={entry => order.stamp([entry.record_id], { issued_at: todayLocal() })}
              onUnorder={entry => order.stamp([entry.record_id], { ordered_at: '' })}
              onGenerateCollectionSlip={(slipId, recordIds) => order.stamp(recordIds, { slip_id: slipId, slipped_at: new Date().toISOString() })}
              onGenerateIssuedSlip={slipId => order.stamp(stages.pool.map(e => e.record_id), { issued_slip_id: slipId, issued_slipped_at: new Date().toISOString() })}
              onAdjustSlipDate={(kind, recordIds, whenIso) => order.stamp(recordIds, kind === 'collection' ? { slipped_at: whenIso } : { issued_slipped_at: whenIso })}
              onGoToOrder={() => setTab('order')}
            />
          </DataRegion>
        </TabsContent>
        <TabsContent value="followups" className="mt-4">
          <DataRegion
            status={deriveDataStatus({ loaded: order.loaded, loading: order.loading, error: order.error, errorStatus: order.errorStatus, count: 1, transient: isTransientStatus(order.errorStatus) })}
            subject="follow-ups" error={order.error} onRetry={() => { void order.refetch(); }}
          >
            <FollowupsView groups={followUps} onToggleFollowUp={order.toggleFollowUp} onIssue={issueFromOrder} />
          </DataRegion>
        </TabsContent>
        <TabsContent value="summary" className="mt-4">{recs.loaded ? <SummaryView records={visibleRecords} employeeCount={visibleHolders.length} /> : (recs.error ? <p className="font-sans text-body-sm text-ink-muted">The PPE records could not be loaded; see the Employees tab.</p> : <LoadingPulse compact label="Loading PPE records" />)}</TabsContent>
        {!miningView && (
          <TabsContent value="rainsuit" className="mt-4">
            {requirements.loaded ? <RainsuitView rows={requirements.items} directory={roster.items} /> : (requirements.error
              ? <p className="font-sans text-body-sm text-ink-muted">The rainsuit requirements could not be loaded. <Button size="sm" icon="refresh" onClick={() => requirements.refetch()}>Try again</Button> {requirements.error}</p>
              : <LoadingPulse compact label="Loading rainsuit requirements" />)}
          </TabsContent>
        )}
        <TabsContent value="budget" className="mt-4">
          {!miningView && (recs.loaded && roster.loaded ? (
            <BudgetView people={roster.items} records={recs.items} matrix={matrix.matrix} canManage={isAtLeast('manager')} />
          ) : (recs.error || roster.error
            ? <p className="font-sans text-body-sm text-ink-muted">The PPE records could not be loaded; see the Employees tab.</p>
            : <LoadingPulse compact label="Loading budget inputs" />))}
        </TabsContent>
      </Tabs>

      <EmployeePPEDetail employee={holder} onClose={() => setHolderId(null)} onIssue={openIssue} actions={actions} readOnly={holder?.archived === true} personnelHref={holder ? `/employees?highlight=${encodeURIComponent(holder.employee_id || holder.employee_name)}${miningView ? '&department=Mining' : ''}` : undefined} onArchiveAll={archiveAll} onCorrectIssue={correctHandler} />
      <PPEItemDetail item={item} onClose={() => setItemId(null)} onEdit={openEdit} readOnly={itemReadOnly} onCorrectIssue={correctHandler} />
      <PPECorrectionDialog record={correcting?.record ?? null} target={correcting?.target ?? null} onOpenChange={o => { if (!o) setCorrecting(null); }} onCorrect={submitCorrection} />
      <PPEIssueForm open={!!form} record={form?.record ?? null} prefill={form?.prefill ?? null} employee={form?.employee ?? null} matrix={matrix.matrix} onOpenChange={o => { if (!o) setForm(null); }} onSave={save} department={dept.param} />
      <PPEBulkIssueForm open={bulkOpen} records={records} matrix={matrix.matrix} onOpenChange={setBulkOpen} onCreated={reload} department={dept.param} createOne={bulkCreateOne} />
      <MatrixDialog open={matrixOpen} onOpenChange={setMatrixOpen} matrix={matrix.matrix} loading={matrix.loading} error={matrix.error} onRetry={matrix.refetch} records={records} onSetInterval={setInterval} onRecalculate={recalc} onRecalculateAll={recalcAll} />
    </div>
  );
}

export default function PPEPage() {
  return <AppShell migrated><Suspense fallback={null}><PPEContent /></Suspense></AppShell>;
}

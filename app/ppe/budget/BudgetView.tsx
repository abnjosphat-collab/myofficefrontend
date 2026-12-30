// app/ppe/budget/BudgetView.tsx — the PPE Budget view in four sub-tabs: Forecast (what
// we expect to use next year, by item/month/section), Charts, Monthly detail per line,
// and Settings (per-person-per-month allocations, starters, gaps, assumptions).
// Editing a per-person-per-month rate recalculates every total live; Save persists.
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Button, Card, Checkbox, DataRegion, EmptyState, ExportButton, Field, Input, MetricGrid, MetricTile,
  CHART_STILL_AFTER_MS, Notice, Segmented, Select, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, deriveDataStatus, useConfirm,
} from '@/components/ui-system';
import type { EmployeeRow, PPERecord } from '../types';
import { normalizePpeType } from '../ppeTypes';
import {
  calculateBudget,
  perPersonPerMonth,
  withPerPersonPerMonth,
  type BudgetInput,
  type BudgetLineSettings,
  type BudgetRule,
  type BudgetSettings,
  type BudgetWho,
} from './budgetCalc';
import { fetchBudget, saveBudget } from './budgetApi';
import { ForecastTables, fmtPpm } from './ForecastTables';
import { BudgetCharts } from './BudgetCharts';
import { MONTH_SHORT, downloadBudgetPdf, downloadBudgetXlsx, svgToPng, usd } from './budgetDownloads';
import { applyPrices, parsePriceRows } from './budgetPriceImport';

const RULE_LABEL: Record<BudgetRule, string> = {
  per_working_day: 'Per working day', per_week: 'Per week', per_month: 'Per month', per_year: 'Per year', matrix: 'Matrix dues',
};

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'line';
}

function lineYear(line: { yearQty: number; yearCost: number; yearQtyBase: number; yearCostBase: number }, useProvisional: boolean) {
  return useProvisional ? { qty: line.yearQty, cost: line.yearCost } : { qty: line.yearQtyBase, cost: line.yearCostBase };
}

export function BudgetView({ people, records, matrix, canManage }: {
  people: EmployeeRow[];
  records: PPERecord[];
  matrix: Record<string, number>;
  canManage: boolean;
}) {
  const confirm = useConfirm();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear + 1);
  const yearOptions = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];
  const [settings, setSettings] = useState<BudgetSettings | null>(null);
  const [defaults, setDefaults] = useState<BudgetSettings | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [costMode, setCostMode] = useState<'cost' | 'qty'>('cost');
  const [tab, setTab] = useState('forecast');
  const monthlyChartRef = useRef<HTMLDivElement>(null);
  const rankedChartRef = useRef<HTMLDivElement>(null);

  const load = async (y: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBudget(y);
      setSettings(res.settings);
      setDefaults(res.defaults ?? res.settings);
      setServerCalendar(res.calendar);
      setUpdatedAt(res.updated_at);
      setDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The budget could not be loaded.');
      setSettings(null);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(year); }, [year]);

  const budgetPeople = useMemo(() => people.filter(p => p.archived !== true).map(p => ({
    id: p.employee_id, name: p.employee_name, department: p.department ?? '', section: p.section ?? '',
    title: p.position ?? '', active: true,
  })), [people]);
  const budgetRecords = useMemo(() => records.map(r => ({
    employee_id: r.employee_id, employee_name: r.employee_name, ppe_type: r.ppe_type, size: r.size ?? '',
    issue_date: r.issue_date ?? '', status: r.status ?? '', premature_failure: r.premature_failure,
  })), [records]);
  const dataDate = useMemo(() => budgetRecords.reduce((best, r) => (r.issue_date > best ? r.issue_date.slice(0, 10) : best), ''), [budgetRecords]);

  const [serverCalendar, setServerCalendar] = useState<BudgetInput['calendar'] | null>(null);

  const result = useMemo(() => {
    if (!settings || !serverCalendar) return null;
    return calculateBudget({ people: budgetPeople, records: budgetRecords, matrix, calendar: serverCalendar, settings, dataDate, actualsEnd: `${year - 1}-12` });
  }, [settings, serverCalendar, budgetPeople, budgetRecords, matrix, dataDate, year]);

  const patch = (next: BudgetSettings) => { setSettings(next); setDirty(true); };
  const patchLine = (key: string, change: Partial<BudgetLineSettings>) => {
    if (!settings) return;
    patch({ ...settings, lines: settings.lines.map(l => (l.key === key ? { ...l, ...change } : l)) });
  };

  const changeYear = async (next: number) => {
    if (next === year) return;
    if (dirty && !(await confirm({ title: 'Discard unsaved budget changes?', message: 'Year switch without saving loses the edits.', confirmLabel: 'Discard' }))) return;
    setYear(next);
  };

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const res = await saveBudget(year, settings, updatedAt);
      setUpdatedAt(res.updated_at);
      setDirty(false);
      toast.success('Budget saved.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The budget could not be saved.');
      await load(year);
    } finally {
      setSaving(false);
    }
  };

  const settingsByKey = useMemo(() => new Map((settings?.lines ?? []).map(l => [l.key, l])), [settings]);
  const useProvisional = settings?.show_provisional ?? true;
  const totalCost = result ? (useProvisional ? result.monthlyCost.reduce((a, b) => a + b, 0) : result.monthlyCostBase.reduce((a, b) => a + b, 0)) : 0;
  const totalQty = result ? (useProvisional ? result.monthlyQty.reduce((a, b) => a + b, 0) : result.monthlyQtyBase.reduce((a, b) => a + b, 0)) : 0;
  const noPrice = result?.lines.filter(l => l.noPrice).length ?? 0;
  const staffCount = budgetPeople.length;
  const starterCount = (settings?.confirmed.count ?? 0) + (useProvisional ? (settings?.provisional.count ?? 0) : 0);
  const biggest = result?.byItem[0];

  // ── forecast tables ─────────────────────────────────────────────────────
  const forecastRows = useMemo(() => (!result || !serverCalendar ? [] : result.lines.map(line => {
    const yt = lineYear(line, useProvisional);
    const setting = settingsByKey.get(line.key);
    return {
      line, qty: yt.qty, cost: yt.cost,
      ppm: line.rule === 'matrix' || !setting ? null : perPersonPerMonth(setting, serverCalendar),
    };
  }).sort((a, b) => b.cost - a.cost)), [result, useProvisional, settingsByKey, serverCalendar]);
  const sectionPeople = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of budgetPeople) {
      const s = p.section.trim() || 'Unassigned';
      m.set(s, (m.get(s) ?? 0) + 1);
    }
    return m;
  }, [budgetPeople]);
  const forecastSections = useMemo(() => (result?.bySection ?? []).map(s => ({
    section: s.section,
    people: sectionPeople.get(s.section) ?? 0,
    qty: useProvisional ? s.qty : s.qtyBase,
    cost: useProvisional ? s.cost : s.costBase,
  })).sort((a, b) => b.cost - a.cost), [result, useProvisional, sectionPeople]);
  const monthRows = useMemo(() => {
    if (!result) return [];
    let cumulative = 0;
    return MONTH_SHORT.map((label, m) => {
      const cost = useProvisional ? result.monthlyCost[m] : result.monthlyCostBase[m];
      cumulative += cost;
      return { label, qty: useProvisional ? result.monthlyQty[m] : result.monthlyQtyBase[m], cost, cumulative };
    });
  }, [result, useProvisional]);
  const provisionalNote = settings && (settings.provisional.count > 0 ? ` (+${settings.provisional.count} provisional)` : '');

  const download = async (kind: 'xlsx' | 'pdf') => {
    if (!result || !serverCalendar || !settings || downloading) return;
    setDownloading(true);
    try {
      if (kind === 'xlsx') {
        await downloadBudgetXlsx(result, serverCalendar, settings, { year, people: staffCount + starterCount, useProvisional, sectionPeople: Object.fromEntries(sectionPeople) });
      } else {
        // The PDF embeds the two chart images: show the Charts tab (and let it
        // lay out) so their SVGs exist, then restore wherever the person was.
        const wasTab = tab;
        if (wasTab !== 'charts') {
          setTab('charts');
          await new Promise(r => setTimeout(r, CHART_STILL_AFTER_MS));
        }
        try {
          const grab = async (ref: React.RefObject<HTMLDivElement | null>) => {
            const svg = ref.current?.querySelector('svg');
            if (!svg) throw new Error('chart not ready');
            return svgToPng(svg as SVGSVGElement);
          };
          await downloadBudgetPdf(result, settings, { year, people: staffCount + starterCount, useProvisional }, {
            monthlyCost: await grab(monthlyChartRef),
            ranked: await grab(rankedChartRef),
          });
        } finally {
          if (wasTab !== 'charts') setTab(wasTab);
        }
      }
    } finally {
      setDownloading(false);
    }
  };

  const status = deriveDataStatus({ loaded: !!result, loading, error, count: result ? 1 : 0 });

  return (
    <DataRegion
      status={status} subject={`the ${year} PPE budget`} error={error} onRetry={() => { void load(year); }}
      empty={result !== null && budgetPeople.length === 0 ? <EmptyState icon="ppe" title="No budget data" description="The budget needs the employee register and PPE records to calculate." /> : undefined}
    >
      {result && settings && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select aria-label="Budget year" className="w-32" value={String(year)} onValueChange={v => { void changeYear(Number(v)); }} options={yearOptions.map(y => ({ value: String(y), label: String(y) }))} />
            <ExportButton
              label="Download" pending={downloading}
              items={[
                { label: 'Excel (.xlsx)', icon: 'table-view', onSelect: () => { void download('xlsx'); } },
                { label: 'PDF', icon: 'pdf', onSelect: () => { void download('pdf'); } },
              ]}
            />
          </div>

          <MetricGrid>
            <MetricTile label="Total cost" value={usd(totalCost)} detail={noPrice > 0 ? `+ ${noPrice} line${noPrice === 1 ? '' : 's'} without a price` : `${result.lines.length} lines`} />
            <MetricTile label="Total items" value={totalQty.toLocaleString('en-US')} detail="whole units, rounded up per month" />
            <MetricTile label="People" value={`${staffCount + starterCount}`} detail={`${staffCount} on the register${provisionalNote}`} />
            <MetricTile label="Biggest line" value={biggest?.item ?? '—'} detail={biggest ? usd(useProvisional ? biggest.cost : biggest.costBase) : undefined} />
          </MetricGrid>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList aria-label="Budget views">
              <TabsTrigger value="forecast" icon="analytics">Forecast</TabsTrigger>
              <TabsTrigger value="charts" icon="gauge">Charts</TabsTrigger>
              <TabsTrigger value="monthly" icon="calendar">Monthly detail</TabsTrigger>
              <TabsTrigger value="settings" icon="settings">Settings</TabsTrigger>
            </TabsList>

            <TabsContent value="forecast" className="mt-4 flex flex-col gap-4">
              <ForecastTables year={year} provisionalCount={useProvisional ? settings.provisional.count : 0} rows={forecastRows} months={monthRows} sections={forecastSections} totalCost={totalCost} totalQty={totalQty} />
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <Card padding="lg" className="flex flex-col gap-3">
                  <h2 className="font-sans text-title font-semibold text-ink">Gaps</h2>
                  {result.gaps.length === 0 ? (
                    <p className="font-sans text-body-sm text-ink-muted">Everyone holds what most of their job title holds.</p>
                  ) : (
                    <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                      {result.gaps.map(g => (
                        <li key={`${g.person}:${g.type}`} className="font-sans text-body-sm text-ink">
                          {g.personName} <span className="text-ink-muted">· {g.title} · missing {g.type}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card padding="lg" className="flex flex-col gap-3">
                  <h2 className="font-sans text-title font-semibold text-ink">Assumptions</h2>
                  <ul className="flex flex-col gap-1.5">
                    {result.assumptions.map((a, i) => (
                      <li key={i} className="font-sans text-body-sm text-ink-muted">• {a}</li>
                    ))}
                  </ul>
                </Card>
              </div>

              {result.unknownTypes.length > 0 && (
                <Notice tone="warning" title="Types with no replacement interval" collapsible summary={<>{result.unknownTypes.length} {result.unknownTypes.length === 1 ? 'type' : 'types'}</>}>
                  {result.unknownTypes.map(u => `${u.type} (${u.count})`).join(', ')} — listed here and never projected.
                </Notice>
              )}
            </TabsContent>

            <TabsContent value="charts" className="mt-4">
              <BudgetCharts result={result} year={year} useProvisional={useProvisional} costMode={costMode} onCostModeChange={setCostMode} totalCost={totalCost} monthlyChartRef={monthlyChartRef} rankedChartRef={rankedChartRef} />
            </TabsContent>

            <TabsContent value="settings" className="mt-4 flex flex-col gap-4">
          {canManage && (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" icon="success" pending={saving} disabled={!dirty} onClick={() => { void save(); }}>
                {saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}
              </Button>
              <Button variant="ghost" icon="reset" disabled={!defaults} onClick={() => { if (defaults) patch(defaults); }}>Reset to defaults</Button>
              {dirty && <span className="font-sans text-caption text-ink-muted" role="status">Unsaved changes</span>}
            </div>
          )}
          <Card padding="lg" className="flex flex-col gap-3">
            <div>
              <h2 className="font-sans text-title font-semibold text-ink">Allocations</h2>
              <p className="mt-0.5 font-sans text-body-sm text-ink-muted">Set what one person needs per month for each consumable — the forecast, charts and totals recalculate as you change it. Matrix items follow replacement dues from the PPE matrix.</p>
            </div>
            <div className="overflow-x-auto">
              <table aria-label="Allocations" className="w-full min-w-[880px] border-collapse font-sans text-body-sm">
                <thead>
                  <tr className="text-left text-ink-muted">
                    {['Item', 'Rule', 'Per person / month', 'Who', 'Unit price (USD)', 'Buffer %', 'Year qty', 'Year cost'].map(h => (
                      <th key={h} scope="col" className="border-b border-line-subtle px-2 py-2 font-medium">{h}</th>
                    ))}
                    {canManage && <th scope="col" className="border-b border-line-subtle px-2 py-2"><span className="sr-only">Remove</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {result.lines.map(line => {
                    const yt = lineYear(line, useProvisional);
                    const rate = result.prematureRate[normalizePpeType(line.item)];
                    const editable = settingsByKey.get(line.key);
                    return (
                      <tr key={line.key} className="border-b border-line-subtle last:border-0">
                        <td className="px-2 py-2 text-ink">{line.item}{line.noPrice && <span className="ml-2 text-caption text-ink-muted">no price</span>}</td>
                        <td className="px-2 py-2 text-ink-muted">{RULE_LABEL[line.rule]}</td>
                        <td className="px-2 py-2">
                          {line.rule === 'matrix' ? (
                            <span className="text-ink-muted">{(() => { const iv = Object.entries(matrix).find(([k]) => normalizePpeType(k) === normalizePpeType(line.item))?.[1]; return iv ? `every ${iv} mo` : 'Matrix dues'; })()}</span>
                          ) : !canManage || !editable || !serverCalendar ? (
                            <span className="text-ink-muted">{editable && serverCalendar ? fmtPpm(perPersonPerMonth(editable, serverCalendar)) : '—'}</span>
                          ) : (
                            <Input aria-label={`${line.item} per person per month`} type="number" min="0" step="any" className="w-24" value={fmtPpm(perPersonPerMonth(editable, serverCalendar))} onChange={e => patchLine(line.key, withPerPersonPerMonth(editable, Math.max(0, Number(e.target.value)), serverCalendar))} />
                          )}
                        </td>
                        <td className="px-2 py-2">
                          {line.rule === 'matrix' || !canManage || !editable ? <span className="text-ink-muted">{line.kind === 'card' ? line.peopleBasis : !editable ? '' : editable.who.kind === 'everyone' ? 'Everyone' : editable.who.kind === 'sections' ? editable.who.sections.join(', ') : editable.who.text}</span> : (
                            <WhoEditor who={editable.who} onChange={who => patchLine(line.key, { who })} />
                          )}
                        </td>
                        <td className="px-2 py-2">
                          {!canManage ? <span className="text-ink-muted">{line.unit_price == null ? '—' : usd(line.unit_price)}</span> : (
                            <Input aria-label={`${line.item} unit price`} type="number" min="0" step="0.01" className="w-28" value={line.unit_price == null ? '' : String(line.unit_price)} placeholder="No price" onChange={e => patchLine(line.key, { unit_price: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} />
                          )}
                        </td>
                        <td className="px-2 py-2">
                          {!canManage ? <span className="text-ink-muted">{line.buffer_pct}%</span> : (
                            <span className="flex items-center gap-1">
                              <Input aria-label={`${line.item} buffer percent`} type="number" min="0" step="any" className="w-20" value={String(line.buffer_pct)} onChange={e => patchLine(line.key, { buffer_pct: Math.max(0, Number(e.target.value)) })} />
                              {rate && rate.total > 0 && <span className="whitespace-nowrap text-caption text-ink-muted" title={`${rate.premature} of ${rate.total} issues failed early`}>{Math.round(rate.rate * 100)}% failed</span>}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-ink">{yt.qty.toLocaleString('en-US')}</td>
                        <td className="px-2 py-2 text-ink">{line.noPrice ? '—' : usd(yt.cost)}</td>
                        {canManage && (
                          <td className="px-2 py-2">
                            {line.rule !== 'matrix' && (
                              <Button size="sm" variant="ghost" icon="delete" aria-label={`Remove ${line.item}`} onClick={() => patch({ ...settings, lines: settings.lines.filter(l => l.key !== line.key) })} />
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {canManage && <AddLineForm lines={settings.lines} onAdd={line => patch({ ...settings, lines: [...settings.lines, line] })} />}
            {canManage && <PriceImportForm onPrices={prices => patch({ ...settings, lines: prices })} lines={settings.lines} />}
          </Card>

            <Card padding="lg" className="flex flex-col gap-3">
              <h2 className="font-sans text-title font-semibold text-ink">New starters</h2>
              {(['confirmed', 'provisional'] as const).map(group => (
                <div key={group} className="flex flex-col gap-2 border-t border-line-subtle pt-3 first:border-0 first:pt-0">
                  <h3 className="font-sans text-body-sm font-medium capitalize text-ink">{group}</h3>
                  <div className="flex flex-wrap gap-2">
                    <Field label="Count"><Input aria-label={`${group} starter count`} type="number" min="0" className="w-24" disabled={!canManage} value={String(settings[group].count)} onChange={e => patch({ ...settings, [group]: { ...settings[group], count: Math.max(0, Math.floor(Number(e.target.value))) } })} /></Field>
                    <Field label="Start month"><Input aria-label={`${group} start month`} type="number" min="1" max="12" className="w-24" disabled={!canManage} value={String(settings[group].start_month)} onChange={e => patch({ ...settings, [group]: { ...settings[group], start_month: Math.min(12, Math.max(1, Math.floor(Number(e.target.value) || 1))) } })} /></Field>
                    <Field label="Boilermakers"><Input aria-label={`${group} boilermakers`} type="number" min="0" className="w-24" disabled={!canManage} value={String(settings[group].boilermakers)} onChange={e => patch({ ...settings, [group]: { ...settings[group], boilermakers: Math.max(0, Math.floor(Number(e.target.value))) } })} /></Field>
                  </div>
                </div>
              ))}
              <Field label="Starter kit (one type per line; empty means automatic)" optional>
                <Textarea
                  aria-label="Starter kit"
                  rows={4}
                  disabled={!canManage}
                  value={(settings.starter_kit ?? []).join('\n')}
                  placeholder={result.starterKit.join('\n') || 'Automatic: types at least half of staff hold'}
                  onChange={e => {
                    const types = e.target.value.split('\n').map(s => s.trim()).filter(Boolean);
                    patch({ ...settings, starter_kit: types.length === 0 ? null : types });
                  }}
                />
              </Field>
              <Checkbox label="Show provisional starters in the headline totals" checked={settings.show_provisional} disabled={!canManage} onChange={e => patch({ ...settings, show_provisional: e.target.checked })} />
            </Card>

            <Checkbox label="Add gaps in January" checked={settings.add_gaps_in_january} disabled={!canManage} onChange={e => patch({ ...settings, add_gaps_in_january: e.target.checked })} />


            </TabsContent>

            <TabsContent value="monthly" className="mt-4">
          <Card padding="lg" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-sans text-title font-semibold text-ink">Month by month</h2>
              <Segmented label="Show monthly values as" value={costMode} onValueChange={setCostMode} options={[{ value: 'cost', label: 'Cost' }, { value: 'qty', label: 'Quantity' }]} />
            </div>
            <div className="overflow-x-auto">
              <table aria-label="Month grid" className="w-full min-w-[1020px] border-collapse font-sans text-body-sm">
                <thead>
                  <tr className="text-left text-ink-muted">
                    <th scope="col" className="sticky left-0 bg-surface px-2 py-2 font-medium">Item</th>
                    {MONTH_SHORT.map(m => <th key={m} scope="col" className="px-2 py-2 text-right font-medium">{m}</th>)}
                    <th scope="col" className="px-2 py-2 text-right font-medium">Year</th>
                  </tr>
                </thead>
                <tbody>
                  {result.lines.map(line => {
                    const yt = lineYear(line, useProvisional);
                    return (
                      <tr key={line.key} className="border-t border-line-subtle">
                        <th scope="row" className="sticky left-0 bg-surface px-2 py-2 text-left font-normal text-ink">{line.item}</th>
                        {line.months.map((c, m) => (
                          <td key={m} className="px-2 py-2 text-right tabular text-ink" title={c.basis || undefined}>
                            {costMode === 'cost' ? (line.noPrice ? '—' : usd(useProvisional ? c.cost : c.costBase)) : (useProvisional ? c.qty : c.qtyBase).toLocaleString('en-US')}
                          </td>
                        ))}
                        <td className="px-2 py-2 text-right font-medium tabular text-ink">{costMode === 'cost' ? (line.noPrice ? '—' : usd(yt.cost)) : yt.qty.toLocaleString('en-US')}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line font-medium text-ink">
                    <th scope="row" className="sticky left-0 bg-surface px-2 py-2 text-left">Total</th>
                    {monthRows.map(r => (
                      <td key={r.label} className="px-2 py-2 text-right tabular">{costMode === 'cost' ? usd(r.cost) : r.qty.toLocaleString('en-US')}</td>
                    ))}
                    <td className="px-2 py-2 text-right tabular">{costMode === 'cost' ? usd(totalCost) : totalQty.toLocaleString('en-US')}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
            </TabsContent>
          </Tabs>
        </div>
      )}
    </DataRegion>
  );
}

function WhoEditor({ who, onChange }: { who: BudgetWho; onChange: (who: BudgetWho) => void }) {
  return (
    <span className="flex items-center gap-1">
      <Select
        aria-label="Who gets this line"
        className="w-32"
        value={who.kind}
        onValueChange={v => onChange({ kind: v as BudgetWho['kind'], sections: [], text: '' })}
        options={[{ value: 'everyone', label: 'Everyone' }, { value: 'sections', label: 'Sections' }, { value: 'job_title', label: 'Job title' }]}
      />
      {who.kind !== 'everyone' && (
        <Input
          aria-label={who.kind === 'sections' ? 'Sections, comma separated' : 'Job title contains'}
          className="w-36"
          value={who.kind === 'sections' ? who.sections.join(', ') : who.text}
          placeholder={who.kind === 'sections' ? 'Mechanical, Electrical' : 'Boilermaker'}
          onChange={e => (who.kind === 'sections'
            ? onChange({ ...who, sections: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })
            : onChange({ ...who, text: e.target.value }))}
        />
      )}
    </span>
  );
}

/** Import unit prices from a supplier .xlsx price list: reads the first
 * sheet on this device only, matches item names to budget lines, and fills
 * the prices in (Save keeps them, like every other edit here). */
function PriceImportForm({ lines, onPrices }: { lines: BudgetLineSettings[]; onPrices: (lines: BudgetLineSettings[]) => void }) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets[0];
      if (!sheet) throw new Error('That workbook has no sheets.');
      const rows: unknown[][] = [];
      sheet.eachRow({ includeEmpty: false }, row => {
        const values = (row.values as unknown[]).slice(1);
        rows.push(values.map(cell => {
          if (cell && typeof cell === 'object' && 'result' in (cell as Record<string, unknown>)) {
            return (cell as { result?: unknown }).result ?? null;
          }
          return cell ?? null;
        }));
      });
      const parsed = parsePriceRows(rows);
      if (parsed.prices.size === 0) {
        toast.error('No item/price pairs found. The list needs an item column and a price column.');
        return;
      }
      const applied = applyPrices(lines, parsed.prices);
      if (applied.updated === 0) {
        toast.error(`Found ${parsed.prices.size} prices, but none matched a budget line name.`);
        return;
      }
      onPrices(applied.lines);
      toast.success(`${applied.updated} unit price${applied.updated === 1 ? '' : 's'} imported. Press Save to keep ${applied.updated === 1 ? 'it' : 'them'}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'That price list could not be read.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-wrap items-end gap-2 border-t border-line-subtle pt-3">
      <div className="flex flex-col gap-1.5">
        <span className="font-sans text-label font-medium text-ink">Supplier price list</span>
        <span className="font-sans text-caption text-ink-muted">An .xlsx with an item column and a price column fills the unit prices above.</span>
      </div>
      <Button icon="download" pending={busy} disabled={busy} onClick={() => fileRef.current?.click()}>Import price list (.xlsx)</Button>
      <input ref={fileRef} type="file" accept=".xlsx" className="sr-only" aria-label="Supplier price list file" onChange={e => void onFile(e.target.files?.[0])} />
    </div>
  );
}

function AddLineForm({ lines, onAdd }: { lines: BudgetLineSettings[]; onAdd: (line: BudgetLineSettings) => void }) {
  const [item, setItem] = useState('');
  const add = () => {
    const name = item.trim();
    if (!name) {
      toast.error('Name the new line first.');
      return;
    }
    const key = slug(name);
    if (lines.some(l => l.key === key)) {
      toast.error('A line with that name already exists.');
      return;
    }
    onAdd({ key, item: name, rule: 'per_month', qty_per_person: 1, who: { kind: 'everyone', sections: [], text: '' }, unit_price: null, buffer_pct: 0 });
    setItem('');
  };
  return (
    <div className="flex flex-wrap items-end gap-2 border-t border-line-subtle pt-3">
      <Field label="New line">
        <Input aria-label="New line item" className="w-56" value={item} onChange={e => setItem(e.target.value)} placeholder="Dust masks" />
      </Field>
      <Button icon="plus" onClick={add}>Add a line</Button>
    </div>
  );
}

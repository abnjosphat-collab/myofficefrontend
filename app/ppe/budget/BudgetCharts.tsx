// app/ppe/budget/BudgetCharts.tsx — the Budget Charts sub-tab: monthly stacked
// cost/quantity by line, ranked lines, cost by section, actual vs plan, and the
// cumulative cost curve. Extracted from BudgetView unchanged in behaviour.
'use client';

import { useMemo, type RefObject } from 'react';
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Chart, ChartPanel, Segmented, chartColor, chartTheme } from '@/components/ui-system';
import type { BudgetResult } from './budgetCalc';
import { MONTH_SHORT, usd } from './budgetDownloads';

export function BudgetCharts({ result, year, useProvisional, costMode, onCostModeChange, totalCost, monthlyChartRef, rankedChartRef }: {
  result: BudgetResult;
  year: number;
  useProvisional: boolean;
  costMode: 'cost' | 'qty';
  onCostModeChange: (mode: 'cost' | 'qty') => void;
  totalCost: number;
  monthlyChartRef: RefObject<HTMLDivElement | null>;
  rankedChartRef: RefObject<HTMLDivElement | null>;
}) {
  const topLines = useMemo(() => (result?.lines ?? []).slice(0, 7), [result]);
  // Stable categorical slots for the stacked chart: a line keeps its colour while the
  // top-7 set is unchanged, whatever its rank — slots follow item identity (item order),
  // never ranked position. Slot 8 stays reserved for the "Other lines" aggregate.
  const slotByKey = useMemo(() => {
    const map = new Map<string, number>();
    [...topLines].sort((a, b) => a.item.localeCompare(b.item)).forEach((l, i) => map.set(l.key, (i % 7) + 1));
    return map;
  }, [topLines]);
  const monthlyStacked = useMemo(() => {
    if (!result) return [];
    const other = result.lines.slice(7);
    return MONTH_SHORT.map((label, m) => {
      const row: Record<string, string | number> = { label };
      topLines.forEach((l, i) => {
        const c = l.months[m];
        row[`s${i}`] = Math.round((costMode === 'cost' ? (useProvisional ? c.cost : c.costBase) : (useProvisional ? c.qty : c.qtyBase)) * 100) / 100;
      });
      const rest = other.reduce((t, l) => {
        const c = l.months[m];
        return t + (costMode === 'cost' ? (useProvisional ? c.cost : c.costBase) : (useProvisional ? c.qty : c.qtyBase));
      }, 0);
      if (other.length > 0) row.other = Math.round(rest * 100) / 100;
      return row;
    });
  }, [result, topLines, costMode, useProvisional]);
  const ranked = useMemo(() => (result?.byItem ?? []).slice(0, 12).map(b => ({
    name: b.item.length > 22 ? `${b.item.slice(0, 21)}…` : b.item,
    value: Math.round((useProvisional ? b.cost : b.costBase) * 100) / 100,
  })), [result, useProvisional]);
  const bySection = useMemo(() => (result?.bySection ?? []).map(s => ({
    name: s.section, value: Math.round(s.cost * 100) / 100,
  })), [result]);
  const actualVsPlan = useMemo(() => {
    if (!result) return [];
    return MONTH_SHORT.map((label, m) => ({
      label,
      actual: result.actuals[m]?.count ?? 0,
      plan: Math.round((useProvisional ? result.monthlyCost[m] : result.monthlyCostBase[m]) * 100) / 100,
    }));
  }, [result, useProvisional]);
  const cumulative = useMemo(() => {
    if (!result) return [];
    let running = 0;
    return MONTH_SHORT.map((label, m) => {
      running += useProvisional ? result.monthlyCost[m] : result.monthlyCostBase[m];
      return { label, value: Math.round(running * 100) / 100 };
    });
  }, [result, useProvisional]);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <ChartPanel
        title={`Monthly ${costMode === 'cost' ? 'cost' : 'quantity'} by item`}
        description="Stacked by budget line."
        summary={`Monthly ${costMode === 'cost' ? `cost, peaking at ${usd(Math.max(...result.monthlyCost))}` : `quantity, peaking at ${Math.max(...result.monthlyQty)} units`}. Top line: ${topLines[0]?.item ?? 'none'}.`}
        controls={<Segmented label="Show" value={costMode} onValueChange={onCostModeChange} options={[{ value: 'cost', label: 'Cost' }, { value: 'qty', label: 'Quantity' }]} />}
      >
        <div ref={monthlyChartRef} className="overflow-x-auto">
          <Chart height={260} minWidth={560}>
            <BarChart data={monthlyStacked} margin={{ top: 12, right: 12, bottom: 2, left: -6 }} accessibilityLayer={false}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
              <XAxis dataKey="label" tick={chartTheme.axisTick} axisLine={false} tickLine={false} minTickGap={16} />
              <YAxis tick={chartTheme.axisTick} axisLine={false} tickLine={false} allowDecimals={false} width={44} />
              <Tooltip {...chartTheme.tooltip} />
              {topLines.map((l, i) => (
                <Bar key={l.key} dataKey={`s${i}`} name={l.item} stackId="total" fill={chartColor((slotByKey.get(l.key) ?? 1) as 1)} />
              ))}
              {result.lines.length > 7 && <Bar dataKey="other" name="Other lines" stackId="total" fill={chartColor(8)} />}
            </BarChart>
          </Chart>
        </div>
      </ChartPanel>

      <ChartPanel
        title="Lines ranked by cost"
        description="Year totals, highest first."
        summary={`Highest: ${ranked[0]?.name ?? 'none'} at ${usd(ranked[0]?.value ?? 0)}.`}
      >
        <div ref={rankedChartRef}>
          <Chart height={Math.max(210, ranked.length * 34)}>
            <BarChart data={ranked} layout="vertical" margin={{ top: 8, right: 18, bottom: 2, left: 2 }} accessibilityLayer={false}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} horizontal={false} />
              <XAxis type="number" tick={chartTheme.axisTick} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={150} tick={chartTheme.axisTick} axisLine={false} tickLine={false} />
              <Tooltip {...chartTheme.tooltip} formatter={(value: unknown) => [usd(Number(value)), 'Year cost']} />
              <Bar dataKey="value" barSize={16} radius={[0, 6, 6, 0]} fill={chartColor(1)} />
            </BarChart>
          </Chart>
        </div>
      </ChartPanel>

      <ChartPanel
        title="Cost by section"
        description="Card items by holder section; consumables by qualifying headcount."
        summary={bySection.length === 0 ? 'Nothing budgeted by section.' : `Highest: ${bySection[0]?.name} at ${usd(bySection[0]?.value ?? 0)}.`}
      >
        <Chart height={220}>
          <BarChart data={bySection} margin={{ top: 12, right: 12, bottom: 2, left: -6 }} accessibilityLayer={false}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
            <XAxis dataKey="name" tick={chartTheme.axisTick} axisLine={false} tickLine={false} />
            <YAxis tick={chartTheme.axisTick} axisLine={false} tickLine={false} width={44} />
            <Tooltip {...chartTheme.tooltip} formatter={(value: unknown) => [usd(Number(value)), 'Year cost']} />
            <Bar dataKey="value" barSize={28} radius={[6, 6, 0, 0]} fill={chartColor(1)} />
          </BarChart>
        </Chart>
      </ChartPanel>

      <ChartPanel
        title={`Last 12 months actual vs ${year} plan`}
        description="Issued items per month against the budgeted monthly cost."
        summary={`Actual issues peak at ${Math.max(...actualVsPlan.map(p => p.actual))} in a month; the plan peaks at ${usd(Math.max(...actualVsPlan.map(p => p.plan)))}.`}
      >
        <Chart height={220}>
          <ComposedChart data={actualVsPlan} margin={{ top: 12, right: 12, bottom: 2, left: -6 }} accessibilityLayer={false}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
            <XAxis dataKey="label" tick={chartTheme.axisTick} axisLine={false} tickLine={false} minTickGap={16} />
            <YAxis yAxisId="left" tick={chartTheme.axisTick} axisLine={false} tickLine={false} allowDecimals={false} width={36} />
            <YAxis yAxisId="right" orientation="right" tick={chartTheme.axisTick} axisLine={false} tickLine={false} width={44} />
            <Tooltip {...chartTheme.tooltip} />
            <Bar yAxisId="left" dataKey="actual" name="Issued (actual)" fill={chartColor(2)} barSize={14} radius={[4, 4, 0, 0]} />
            <Line yAxisId="right" type="monotone" dataKey="plan" name="Plan (USD)" stroke={chartColor(1)} strokeWidth={2} dot={false} />
          </ComposedChart>
        </Chart>
      </ChartPanel>

      <ChartPanel
        title="Cumulative cost through the year"
        description="Running total of the budgeted cost."
        summary={`Reaches ${usd(totalCost)} by December.`}
      >
        <Chart height={200}>
          <LineChart data={cumulative} margin={{ top: 12, right: 12, bottom: 2, left: -6 }} accessibilityLayer={false}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
            <XAxis dataKey="label" tick={chartTheme.axisTick} axisLine={false} tickLine={false} minTickGap={16} />
            <YAxis tick={chartTheme.axisTick} axisLine={false} tickLine={false} width={44} />
            <Tooltip {...chartTheme.tooltip} formatter={(value: unknown) => [usd(Number(value)), 'Cumulative']} />
            <Line type="monotone" dataKey="value" stroke={chartColor(1)} strokeWidth={2} dot={false} />
          </LineChart>
        </Chart>
      </ChartPanel>
    </div>
  );
}

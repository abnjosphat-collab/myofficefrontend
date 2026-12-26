// app/ppe/budget/ForecastTables.tsx — the Budget Forecast sub-tab: what we expect to
// use next year, by item (highest cost first), by month, and by section. Pure
// presentation over calculateBudget's result; the Settings tab edits the rates.
'use client';

import { Card } from '@/components/ui-system';
import type { LineResult } from './budgetCalc';
import { usd } from './budgetDownloads';

export interface ForecastRow {
  line: LineResult;
  qty: number;
  cost: number;
  /** Average per-person-per-month rate, or null for matrix-dues items. */
  ppm: number | null;
}

export interface ForecastMonthRow {
  label: string;
  qty: number;
  cost: number;
  cumulative: number;
}

export interface ForecastSectionRow {
  section: string;
  people: number;
  qty: number;
  cost: number;
}

export const fmtPpm = (n: number) => String(Math.round(n * 100) / 100);

const RULE_LABEL: Record<string, string> = {
  per_working_day: 'Per working day', per_week: 'Per week', per_month: 'Per month', per_year: 'Per year', matrix: 'Matrix dues',
};

export function ForecastTables({ year, provisionalCount, rows, months, sections, totalCost, totalQty }: {
  year: number;
  provisionalCount: number;
  rows: ForecastRow[];
  months: ForecastMonthRow[];
  sections: ForecastSectionRow[];
  totalCost: number;
  totalQty: number;
}) {
  return (
    <>
      <Card padding="lg" className="flex flex-col gap-3">
        <div>
          <h2 className="font-sans text-title font-semibold text-ink">What we expect to use in {year}</h2>
          <p className="mt-0.5 font-sans text-body-sm text-ink-muted">
            Matrix items come from replacement dues on the PPE matrix; consumables from per-person rates
            {provisionalCount > 0 ? `, including ${provisionalCount} provisional starters` : ''}. Edit the rates in Settings — every total here recalculates at once.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table aria-label="Forecast by item" className="w-full min-w-[860px] border-collapse font-sans text-body-sm">
            <thead>
              <tr className="text-left text-ink-muted">
                {['Item', 'Basis', 'People', 'Per person/mo', 'Year qty', 'Unit price', 'Year cost', 'Share'].map(h => (
                  <th key={h} scope="col" className="border-b border-line-subtle px-2 py-2 text-right font-medium first:text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ line, qty, cost, ppm }) => (
                <tr key={line.key} className="border-b border-line-subtle last:border-0">
                  <td className="px-2 py-2 text-ink">{line.item}{line.noPrice && <span className="ml-2 text-caption text-ink-muted">no price</span>}</td>
                  <td className="px-2 py-2 text-right text-ink-muted">{RULE_LABEL[line.rule]}</td>
                  <td className="px-2 py-2 text-right tabular text-ink">{line.peopleCount.toLocaleString('en-US')}</td>
                  <td className="px-2 py-2 text-right tabular text-ink">{ppm === null ? 'Matrix' : fmtPpm(ppm)}</td>
                  <td className="px-2 py-2 text-right tabular text-ink">{qty.toLocaleString('en-US')}</td>
                  <td className="px-2 py-2 text-right tabular text-ink">{line.unit_price == null ? '—' : usd(line.unit_price)}</td>
                  <td className="px-2 py-2 text-right tabular text-ink">{line.noPrice ? '—' : usd(cost)}</td>
                  <td className="px-2 py-2 text-right tabular text-ink-muted">{line.noPrice || totalCost === 0 ? '—' : `${(cost / totalCost * 100).toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium text-ink">
                <td className="px-2 py-2">Total</td>
                <td className="px-2 py-2 text-right">—</td>
                <td className="px-2 py-2 text-right tabular">—</td>
                <td className="px-2 py-2 text-right">—</td>
                <td className="px-2 py-2 text-right tabular">{totalQty.toLocaleString('en-US')}</td>
                <td className="px-2 py-2 text-right">—</td>
                <td className="px-2 py-2 text-right tabular">{usd(totalCost)}</td>
                <td className="px-2 py-2 text-right">100%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card padding="lg" className="flex flex-col gap-3">
          <h2 className="font-sans text-title font-semibold text-ink">By month</h2>
          <div className="overflow-x-auto">
            <table aria-label="Forecast by month" className="w-full min-w-[420px] border-collapse font-sans text-body-sm">
              <thead>
                <tr className="text-left text-ink-muted">
                  {['Month', 'Items', 'Cost', 'Cumulative'].map(h => (
                    <th key={h} scope="col" className="border-b border-line-subtle px-2 py-2 text-right font-medium first:text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {months.map(r => (
                  <tr key={r.label} className="border-b border-line-subtle last:border-0">
                    <td className="px-2 py-2 text-ink">{r.label}</td>
                    <td className="px-2 py-2 text-right tabular text-ink">{r.qty.toLocaleString('en-US')}</td>
                    <td className="px-2 py-2 text-right tabular text-ink">{usd(r.cost)}</td>
                    <td className="px-2 py-2 text-right tabular text-ink-muted">{usd(r.cumulative)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card padding="lg" className="flex flex-col gap-3">
          <h2 className="font-sans text-title font-semibold text-ink">By section</h2>
          <div className="overflow-x-auto">
            <table aria-label="Forecast by section" className="w-full min-w-[420px] border-collapse font-sans text-body-sm">
              <thead>
                <tr className="text-left text-ink-muted">
                  {['Section', 'People', 'Items', 'Cost', 'Share'].map(h => (
                    <th key={h} scope="col" className="border-b border-line-subtle px-2 py-2 text-right font-medium first:text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sections.map(s => (
                  <tr key={s.section} className="border-b border-line-subtle last:border-0">
                    <td className="px-2 py-2 text-ink">{s.section}</td>
                    <td className="px-2 py-2 text-right tabular text-ink">{s.people.toLocaleString('en-US')}</td>
                    <td className="px-2 py-2 text-right tabular text-ink">{s.qty.toLocaleString('en-US')}</td>
                    <td className="px-2 py-2 text-right tabular text-ink">{usd(s.cost)}</td>
                    <td className="px-2 py-2 text-right tabular text-ink-muted">{totalCost === 0 ? '—' : `${(s.cost / totalCost * 100).toFixed(1)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="font-sans text-caption text-ink-muted">Card items by holder section; consumables by qualifying headcount.</p>
        </Card>
      </div>
    </>
  );
}

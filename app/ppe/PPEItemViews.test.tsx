// EmployeePPEDetail: the personnel profile link and Archive all items live here (not on the card).
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EmployeePPEDetail, type ItemActions } from './PPEItemViews';
import type { EmployeeWithPPE, PPERecord } from './types';

const rec = (id: string, over: Partial<PPERecord> = {}): PPERecord => ({
  id, employee_id: 'C100', employee_name: 'Ann Alpha', position: 'Fitter', department: 'Mining',
  ppe_type: 'helmet', item_name: 'MSA V-Gard', size: '', issue_date: '2026-01-01', expiry_date: '2027-01-01',
  condition: 'good', status: 'active', notes: '', issued_by: 'Stores', location: 'Workshop', mine_section: 'Mechanical',
  ...over,
});

const employee = (records: PPERecord[]): EmployeeWithPPE => ({
  employee_id: 'C100', employee_name: 'Ann Alpha', position: 'Fitter', section: 'Mechanical', records,
});

const actions = (): ItemActions => ({
  onView: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onToggleNotRequired: vi.fn(), onToggleArchive: vi.fn(),
});

describe('EmployeePPEDetail', () => {
  it('links to the personnel profile and offers Archive all items for eligible records', () => {
    const onArchiveAll = vi.fn();
    render(
      <EmployeePPEDetail
        employee={employee([rec('1'), rec('2', { status: 'archived' })])}
        onClose={() => {}} onIssue={() => {}} actions={actions()}
        personnelHref="/employees?highlight=C100" onArchiveAll={onArchiveAll}
      />,
    );
    const link = screen.getByRole('link', { name: 'View personnel profile' });
    expect(link).toHaveAttribute('href', '/employees?highlight=C100');
    fireEvent.click(screen.getByRole('button', { name: 'Archive all items' }));
    expect(onArchiveAll).toHaveBeenCalledWith(expect.objectContaining({ employee_name: 'Ann Alpha' }));
  });

  it('Earlier issues is a native disclosure with a decorative chevron: closed, then opened by its label', () => {
    const history = [
      { issue_date: '2025-06-01', item_name: 'MSA V-Gard', size: '', expiry_date: '2026-06-01', issued_by: 'Stores', condition: 'good', premature_failure: false, notes: '', failure_reason: '', status: 'active' },
      { issue_date: '2025-01-01', item_name: 'MSA V-Gard', size: '', expiry_date: '2026-01-01', issued_by: 'Stores', condition: 'worn', premature_failure: false, notes: '', failure_reason: '', status: 'active' },
    ];
    render(
      <EmployeePPEDetail
        employee={employee([rec('1', { issue_history: history })])}
        onClose={() => {}} onIssue={() => {}} actions={actions()}
      />,
    );
    const summary = screen.getByText(/Earlier issues \(2\)/);
    expect(summary.tagName).toBe('SUMMARY');
    // The house stroke chevron replaces the filled marker: present, decorative, points right until open.
    const icon = summary.querySelector('svg');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon?.getAttribute('class') ?? '').toContain('rotate-90');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open');
    summary.focus();
    expect(document.activeElement).toBe(summary);
    fireEvent.click(summary);
    expect(details).toHaveAttribute('open');
    expect(screen.getByText(/1 Jan 2025/)).toBeInTheDocument();
  });

  it('hides Archive all items when nothing is eligible or the detail is read-only', () => {
    const { rerender } = render(
      <EmployeePPEDetail
        employee={employee([rec('1', { status: 'archived' })])}
        onClose={() => {}} onIssue={() => {}} actions={actions()} onArchiveAll={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Archive all items' })).not.toBeInTheDocument();
    rerender(
      <EmployeePPEDetail
        employee={employee([rec('1')])} readOnly
        onClose={() => {}} onIssue={() => {}} actions={actions()} onArchiveAll={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Archive all items' })).not.toBeInTheDocument();
  });

  it('highlights bonus issues since the anchor and words their history line', () => {
    const history = [
      { issue_date: '2026-03-01', item_name: 'MSA V-Gard', size: '', expiry_date: null, issued_by: 'Stores', condition: 'good', premature_failure: false, notes: '', failure_reason: '', status: 'active', bonus_issue: true },
    ];
    render(
      <EmployeePPEDetail
        employee={employee([rec('1', { issue_history: history })])}
        onClose={() => {}} onIssue={() => {}} actions={actions()}
      />,
    );
    expect(screen.getByText('Bonus issue · due unchanged')).toBeVisible();
    fireEvent.click(screen.getByText(/Earlier issues \(1\)/));
    expect(screen.getByText(/bonus issue — next due unchanged/)).toBeInTheDocument();
  });

  it('offers Correct on each earlier issue, addressed by stored index, only when the handler is given', () => {
    const onCorrectIssue = vi.fn();
    const history = [
      { issue_date: '2025-06-01', item_name: 'MSA V-Gard', size: '', expiry_date: '2026-06-01', issued_by: 'Stores', condition: 'good', premature_failure: false, notes: '', failure_reason: '', status: 'active' },
      { issue_date: '2025-01-01', item_name: 'MSA V-Gard', size: '', expiry_date: '2026-01-01', issued_by: 'Stores', condition: 'worn', premature_failure: false, notes: '', failure_reason: '', status: 'active' },
    ];
    const { rerender } = render(
      <EmployeePPEDetail
        employee={employee([rec('1', { issue_history: history })])}
        onClose={() => {}} onIssue={() => {}} actions={actions()}
      />,
    );
    fireEvent.click(screen.getByText(/Earlier issues \(2\)/));
    expect(screen.queryAllByRole('button', { name: 'Correct' })).toHaveLength(0);
    rerender(
      <EmployeePPEDetail
        employee={employee([rec('1', { issue_history: history })])}
        onClose={() => {}} onIssue={() => {}} actions={actions()} onCorrectIssue={onCorrectIssue}
      />,
    );
    const buttons = screen.getAllByRole('button', { name: 'Correct' });
    expect(buttons).toHaveLength(2);
    // Displayed newest first: the first row is the 1 Jan 2025 issue, stored at index 1.
    fireEvent.click(buttons[0]);
    expect(onCorrectIssue).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), expect.objectContaining({ kind: 'history', index: 1 }));
    fireEvent.click(buttons[1]);
    expect(onCorrectIssue).toHaveBeenLastCalledWith(expect.objectContaining({ id: '1' }), expect.objectContaining({ kind: 'history', index: 0 }));
  });

  it('shows no bonus badge for an ordinary record', () => {
    render(
      <EmployeePPEDetail
        employee={employee([rec('1')])}
        onClose={() => {}} onIssue={() => {}} actions={actions()}
      />,
    );
    expect(screen.queryByText(/Bonus issue/)).toBeNull();
  });
});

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
});

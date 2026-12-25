// PersonRecordPage: the lifted-card record over live register data — picker selection (incl. ?id=),
// key status/details from the record, manager activity from the audit log, documents matched by name,
// and the roster failure shown as a failure (never an empty success).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Employee } from '@/app/employees/types';

const state = vi.hoisted(() => ({
  rosterItems: [] as Employee[],
  rosterError: null as string | null,
  rosterLoading: false,
  isManager: true,
  searchId: null as string | null,
  auditItems: [] as { id: number; at: string; actor_name: string; action: string; changes?: Record<string, unknown> }[],
  docItems: [] as { id: string; name: string; originalName: string; updatedAt: string }[],
}));

vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ isAtLeast: () => state.isManager }) }));
vi.mock('@/lib/useDepartmentSwitch', () => ({
  useDepartmentSwitch: () => ({ param: null, active: 'Engineering', setActive: vi.fn(), canSwitch: false, pinnedDepartment: null }),
}));
vi.mock('@/app/employees/useEmployeesData', () => ({
  useRoster: () => ({
    items: state.rosterItems,
    loading: state.rosterLoading,
    error: state.rosterError,
    loaded: !state.rosterLoading,
    refetch: vi.fn(),
  }),
}));
vi.mock('@/lib/useApiList', () => ({
  useApiList: () => ({ items: state.auditItems, loading: false, error: null, refetch: vi.fn() }),
}));
vi.mock('@/app/documents/useDocumentsData', () => ({
  useDocumentSearch: () => ({
    result: { items: state.docItems, total: state.docItems.length, truncated: false, terms: [] },
    loading: false, error: null, refetch: vi.fn(), pending: false,
  }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(state.searchId ? `id=${state.searchId}` : ''),
}));
vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/ui-system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui-system')>();
  return {
    ...actual,
    Combobox: ({ value, onValueChange, options, 'aria-label': ariaLabel }: {
      value: string; onValueChange: (v: string) => void;
      options: { value: string; label: string }[]; 'aria-label'?: string;
    }) => (
      <select aria-label={ariaLabel ?? 'Choose a person'} value={value} onChange={e => onValueChange(e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    ),
  };
});

import PersonRecordPage from './page';

const emp = (over: Partial<Employee>): Employee => ({
  id: 1, employee_id: 'X0001', first_name: 'Ann', last_name: 'Alpha', designation: 'Fitter',
  section: 'Underground', department: 'Engineering', supervisor: 'S. Boss', employment_type: 'NEC',
  ...over,
});

beforeEach(() => {
  state.rosterItems = [
    emp({ id: 2, employee_id: 'X0002', first_name: 'Blessing', last_name: 'Beta', designation: 'Electrician', section: 'Surface', supervisor: 'R. Boss' }),
    emp({ id: 1 }),
    emp({ id: 3, employee_id: 'X0003', first_name: 'Old', last_name: 'Archived', archived: true }),
  ];
  state.rosterError = null;
  state.rosterLoading = false;
  state.isManager = true;
  state.searchId = null;
  state.auditItems = [
    { id: 11, at: '2026-12-01T08:00:00', actor_name: 'Clerk One', action: 'update', changes: { phone: 'x' } },
    { id: 12, at: '2026-11-15T08:00:00', actor_name: 'Clerk Two', action: 'create' },
  ];
  state.docItems = [{ id: 'd1', name: 'Ann Alpha certificate.pdf', originalName: 'cert.pdf', updatedAt: '2026-10-01T00:00:00' }];
  window.history.replaceState(null, '', '/experimental/person-record');
});

describe('PersonRecordPage', () => {
  it('shows the first active person by name, with their key status, details and recent activity', () => {
    render(<PersonRecordPage />);
    expect(screen.getByRole('heading', { name: 'Ann Alpha' })).not.toBeNull();
    expect(screen.getByText('X0001')).not.toBeNull();
    expect(screen.getByText('S. Boss')).not.toBeNull();
    expect(screen.getByText('Recent activity')).not.toBeNull();
    expect(screen.getByText('Edited')).not.toBeNull();
    const edit = screen.getByRole('link', { name: 'Edit record' });
    expect(edit.getAttribute('href')).toContain('/employees?');
    expect(edit.getAttribute('href')).toContain('edit=1');
  });

  it('opens the person named by ?id= and switches record from the picker', async () => {
    const user = userEvent.setup();
    state.searchId = '2';
    render(<PersonRecordPage />);
    expect(screen.getByRole('heading', { name: 'Blessing Beta' })).not.toBeNull();
    expect(screen.getByText('R. Boss')).not.toBeNull();
    fireEvent.change(screen.getByLabelText('Show record for'), { target: { value: '1' } });
    expect(await screen.findByRole('heading', { name: 'Ann Alpha' })).not.toBeNull();
    expect(window.location.search).toContain('id=1');
    void user;
  });

  it('shows the full activity list on the Activity tab', async () => {
    const user = userEvent.setup();
    render(<PersonRecordPage />);
    await user.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(await screen.findByText('Created')).not.toBeNull();
    expect(document.body.textContent).toContain('by Clerk Two');
  });

  it('hides activity from non-managers and says history is manager-only', async () => {
    const user = userEvent.setup();
    state.isManager = false;
    render(<PersonRecordPage />);
    expect(screen.queryByText('Recent activity')).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(await screen.findByText('The change history is available to managers and above.')).not.toBeNull();
  });

  it('lists documents matched by name on the Documents tab', async () => {
    const user = userEvent.setup();
    render(<PersonRecordPage />);
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(await screen.findByText('Ann Alpha certificate.pdf')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Open in Documents' }).getAttribute('href')).toContain('q=Ann%20Alpha');
  });

  it('shows a failed roster load as a failure with retry, not as an empty record', () => {
    state.rosterError = 'Personnel records are taking too long to load.';
    state.rosterItems = [];
    render(<PersonRecordPage />);
    expect(screen.getByText('The register could not be loaded')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Try again/ })).not.toBeNull();
    expect(screen.queryByRole('heading', { name: 'Ann Alpha' })).toBeNull();
  });
});

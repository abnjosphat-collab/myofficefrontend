import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { ReqDialog } from './PageContent';
import type { Requisition } from './types';

vi.mock('@/hooks/useLookups', () => ({ useEmployees: () => [] }));
vi.mock('@/lib/useApiList', () => ({ useApiList: () => ({ items: [] }) }));
vi.mock('./useRequisitionsData', () => ({ apiCreate: vi.fn(), apiUpdate: vi.fn(), apiDelete: vi.fn(), useRequisitionsData: () => ({}) }));
const authState = vi.hoisted(() => ({ scope: null as string | null }));
vi.mock('@/lib/auth-context', () => ({
  useAuth: () => ({ scope: authState.scope }),
}));

import { apiCreate, apiUpdate } from './useRequisitionsData';

function setup(req?: Requisition) {
  const onSaved = vi.fn();
  render(
    <ConfirmProvider>
      <ReqDialog req={req} open onOpenChange={() => {}} onSaved={onSaved} />
    </ConfirmProvider>,
  );
  return { onSaved };
}

describe('ReqDialog line items', () => {
  it('records no line items: the section is gone and a new requisition saves with none', async () => {
    const user = userEvent.setup();
    vi.mocked(apiCreate).mockResolvedValue({} as never);
    setup();
    expect(screen.queryByText(/Line items/)).toBeNull();
    expect(screen.queryByLabelText(/Description \(item/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Requester/), { target: { value: 'Ann Alpha' } });
    await user.click(screen.getByRole('button', { name: 'Create requisition' }));
    expect(vi.mocked(apiCreate)).toHaveBeenCalledOnce();
    expect((vi.mocked(apiCreate).mock.calls[0][0] as { items: unknown }).items).toEqual([]);
  });

  it('an edit preserves the stored items untouched', async () => {
    const user = userEvent.setup();
    vi.mocked(apiUpdate).mockResolvedValue({} as never);
    const req = {
      id: 'r1', requisitionNumber: 'REQ-1', date: '2026-10-10', requester: 'Ann', section: 'Mechanical',
      required_for: '', priority: 'Medium', status: 'Draft', notes: '',
      items: [{ description: 'Bolt', costPerUnit: 5, quantity: 2, reason: '' }],
    } as Requisition;
    setup(req);
    expect(screen.queryByLabelText(/Description \(item/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Requester/), { target: { value: 'Ann Alpha' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(vi.mocked(apiUpdate)).toHaveBeenCalledOnce();
    expect((vi.mocked(apiUpdate).mock.calls[0][1] as { items: unknown }).items).toEqual([
      { description: 'Bolt', cost_per_unit: 5, quantity: 2, reason: '' },
    ]);
  });
});

describe('ReqDialog scoped account', () => {
  afterEach(() => { authState.scope = null; });

  it('pins the section field to the scope on a new requisition', () => {
    authState.scope = 'Projects';
    setup();
    const section = screen.getByLabelText('Section');
    expect(section).toHaveValue('Projects');
    expect(section).toBeDisabled();
  });
});

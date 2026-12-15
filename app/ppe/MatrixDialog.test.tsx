import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { MatrixDialog } from './MatrixDialog';
import { PPE_TYPES } from './ppeMeta';
import type { PPERecord } from './types';

function setup() {
  const onOpenChange = vi.fn();
  render(
    <ConfirmProvider>
      <MatrixDialog open onOpenChange={onOpenChange} matrix={{}} loading={false} error={null}
        onRetry={() => {}} records={[]} onSetInterval={async () => {}} onRecalculate={async () => {}} onRecalculateAll={async () => {}} />
    </ConfirmProvider>,
  );
  return { onOpenChange };
}

describe('MatrixDialog guard', () => {
  it('asks before discarding a changed row', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = setup();
    const months = screen.getAllByLabelText(/Months/);
    expect(months.length).toBeGreaterThan(0);
    await user.clear(months[0]);
    await user.type(months[0], '12');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('closes silently when pristine', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = setup();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('labels a zero interval as never expiring', () => {
    const firstKey = Object.keys(PPE_TYPES)[0];
    render(
      <ConfirmProvider>
        <MatrixDialog open onOpenChange={() => {}} matrix={{ [firstKey]: 0 }} loading={false} error={null}
          onRetry={() => {}} records={[]} onSetInterval={async () => {}} onRecalculate={async () => {}} onRecalculateAll={async () => {}} />
      </ConfirmProvider>,
    );
    expect(screen.getAllByText(/never go overdue/).length).toBeGreaterThan(0);
  });

  it('shows only the action the row state needs', async () => {
    const user = userEvent.setup();
    const firstKey = Object.keys(PPE_TYPES)[0];
    const firstName = PPE_TYPES[firstKey].name;
    render(
      <ConfirmProvider>
        <MatrixDialog open onOpenChange={() => {}} matrix={{}} loading={false} error={null}
          onRetry={() => {}} records={[{ ppe_type: firstKey, status: 'active' } as unknown as PPERecord]} onSetInterval={async () => {}} onRecalculate={async () => {}} onRecalculateAll={async () => {}} />
      </ConfirmProvider>,
    );
    expect(screen.getByRole('button', { name: `Recalculate ${firstName}` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Save interval for ${firstName}` })).not.toBeInTheDocument();
    const months = screen.getAllByLabelText(/Months/);
    await user.clear(months[0]);
    await user.type(months[0], '12');
    expect(screen.getByRole('button', { name: `Save interval for ${firstName}` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Recalculate ${firstName}` })).not.toBeInTheDocument();
  });

  it('blocks every action while one write is running', async () => {
    const user = userEvent.setup();
    const firstKey = Object.keys(PPE_TYPES)[0];
    const onRecalculate = vi.fn(() => new Promise<void>(() => {}));
    render(
      <ConfirmProvider>
        <MatrixDialog open onOpenChange={() => {}} matrix={{}} loading={false} error={null}
          onRetry={() => {}} records={[{ ppe_type: firstKey, status: 'active' } as unknown as PPERecord]} onSetInterval={async () => {}} onRecalculate={onRecalculate} onRecalculateAll={async () => {}} />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole('button', { name: `Recalculate ${PPE_TYPES[firstKey].name}` }));
    expect(onRecalculate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Recalculate all types' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    const recalcButtons = screen.getAllByRole('button', { name: /^Recalculate / });
    expect(recalcButtons.length).toBeGreaterThan(1);
    expect(recalcButtons.every(b => (b as HTMLButtonElement).disabled)).toBe(true);
  });
});

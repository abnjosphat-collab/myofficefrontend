import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecentChoices } from './RecentChoices';

beforeEach(() => {
  localStorage.clear();
});

describe('RecentChoices', () => {
  it('renders nothing when there is no history', () => {
    const { container } = render(<RecentChoices historyKey="ot_reason" onPick={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the most used first, then the most recent, under one label line', async () => {
    localStorage.setItem('prd_hist_ot_reason', JSON.stringify([
      { value: 'Rare job', count: 1, lastUsed: 900 },
      { value: 'Crusher breakdown', count: 9, lastUsed: 100 },
      { value: 'Burnet daily checks', count: 1, lastUsed: 950 },
    ]));
    const onPick = vi.fn();
    const user = userEvent.setup();
    render(<RecentChoices historyKey="ot_reason" onPick={onPick} limit={8} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map(b => b.textContent)).toEqual(['Crusher breakdown', 'Burnet daily checks', 'Rare job']);
    expect(screen.getByText('Recently used')).toBeInTheDocument();
    await user.click(buttons[1]);
    expect(onPick).toHaveBeenCalledWith('Burnet daily checks');
  });

  it('caps the chips at the limit', () => {
    localStorage.setItem('prd_hist_ot_reason', JSON.stringify(
      Array.from({ length: 10 }, (_, i) => ({ value: `Reason ${i}`, count: 10 - i, lastUsed: i })),
    ));
    render(<RecentChoices historyKey="ot_reason" onPick={() => {}} limit={8} />);
    expect(screen.getAllByRole('button')).toHaveLength(8);
  });
});

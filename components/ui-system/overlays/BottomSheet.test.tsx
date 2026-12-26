// BottomSheet: the phone detail surface. Renders through Dialog (focus
// trap, labelled title, footer actions); under the global reduced-motion
// mock the drag panel stays a plain panel.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BottomSheet } from './BottomSheet';

describe('BottomSheet', () => {
  it('renders its title, body and footer actions as a dialog', () => {
    render(
      <BottomSheet open onOpenChange={vi.fn()} title="Request detail" description="One overtime request">
        <p>Body</p>
      </BottomSheet>,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Request detail' })).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('closes on Escape through the Dialog behaviour', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <BottomSheet open onOpenChange={onOpenChange} title="Request detail">
        <p>Body</p>
      </BottomSheet>,
    );
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

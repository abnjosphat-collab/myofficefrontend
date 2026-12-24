// Notice disclosure: opt-in collapsible for routine notices. The heading row
// (title + summary) is a real button; the body is inert while collapsed so it
// leaves tab order and the accessibility tree; actions stay outside the toggle.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../primitives/Button';
import { Notice } from './DataRegion';

const bodyOf = (button: HTMLElement) => {
  const id = button.getAttribute('aria-controls');
  if (!id) throw new Error('toggle has no aria-controls');
  const body = document.getElementById(id);
  if (!body) throw new Error('controlled body not found');
  return body;
};

describe('Notice (non-collapsible)', () => {
  it('renders title and body with no toggle', () => {
    render(<Notice title="Heads up">Body text</Notice>);
    expect(screen.getByText('Heads up')).toBeInTheDocument();
    expect(screen.getByText('Body text')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('Notice (collapsible)', () => {
  it('starts collapsed: summary visible, body inert and out of tab order', () => {
    render(
      <Notice title="Shared to-order list" collapsible summary="30 items · 22 purchase order lines">
        Everyone who signs in sees this same list.
      </Notice>,
    );
    const toggle = screen.getByRole('button', { name: /Shared to-order list/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('30 items · 22 purchase order lines')).toBeInTheDocument();
    expect(bodyOf(toggle)).toHaveAttribute('inert');
  });

  it('toggles on click and on Enter and Space, keeping focus on the toggle', async () => {
    const user = userEvent.setup();
    render(<Notice title="About the list" collapsible>Optional detail</Notice>);
    const toggle = screen.getByRole('button', { name: /About the list/ });

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(bodyOf(toggle)).not.toHaveAttribute('inert');

    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(toggle);

    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(toggle);
  });

  it('keeps the action separate: activating it never toggles the body', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <Notice title="Folders not set up" collapsible summary="80 folders still to be created" action={<Button size="sm" onClick={onAction}>Set up</Button>}>
        Detail
      </Notice>,
    );
    const toggle = screen.getByRole('button', { name: /Folders not set up/ });
    await user.click(screen.getByRole('button', { name: 'Set up' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the open state when the live summary changes', async () => {
    const user = userEvent.setup();
    const view = (summary: string) => (
      <Notice title="Shared to-order list" collapsible summary={summary}>
        Detail
      </Notice>
    );
    const { rerender } = render(view('30 items · 22 purchase order lines'));
    const toggle = screen.getByRole('button', { name: /Shared to-order list/ });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    rerender(view('31 items · 23 purchase order lines'));
    const after = screen.getByRole('button', { name: /Shared to-order list/ });
    expect(after).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('31 items · 23 purchase order lines')).toBeInTheDocument();
    expect(bodyOf(after)).not.toHaveAttribute('inert');
  });

  it('survives rapid toggling', async () => {
    const user = userEvent.setup();
    render(<Notice title="Ordered items" collapsible>Detail</Notice>);
    const toggle = screen.getByRole('button', { name: /Ordered items/ });
    await user.click(toggle);
    await user.click(toggle);
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('starts open with defaultOpen', () => {
    render(<Notice title="Types with no interval" collapsible defaultOpen summary="2 types">Detail</Notice>);
    const toggle = screen.getByRole('button', { name: /Types with no interval/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(bodyOf(toggle)).not.toHaveAttribute('inert');
  });
});

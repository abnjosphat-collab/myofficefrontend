// RecordCard selection: a shared checkbox at the top-left with a 44px hit area.
// Checking it never opens the card (it sits above the stretched open button).
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PersonAvatar, RecordCard } from './RecordCard';

describe('RecordCard leading well', () => {
  it('renders the leading content before the title, and none when omitted', () => {
    const { rerender, container } = render(<RecordCard title="Ann Alpha" leading={<PersonAvatar />} onOpen={() => {}} openLabel="Open Ann Alpha" />);
    const avatar = container.querySelector('span.rounded-full');
    expect(avatar).not.toBeNull();
    expect(avatar!.getAttribute('aria-hidden')).toBe('true');
    expect(avatar!.compareDocumentPosition(screen.getByRole('button', { name: 'Open Ann Alpha' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    rerender(<RecordCard title="Ann Alpha" onOpen={() => {}} openLabel="Open Ann Alpha" />);
    expect(container.querySelector('span.rounded-full')).toBeNull();
  });
});

describe('RecordCard selection', () => {
  it('shows no checkbox unless selectable', () => {
    render(<RecordCard title="Pump A" onOpen={() => {}} openLabel="Open Pump A" />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Pump A' })).toBeInTheDocument();
  });

  it('checking calls onSelectedChange and never opens the card', () => {
    const onSelectedChange = vi.fn();
    const onOpen = vi.fn();
    render(
      <RecordCard
        title="Pump A" onOpen={onOpen} openLabel="Open Pump A"
        selectable selected={false} onSelectedChange={onSelectedChange} selectLabel="Select work order WO-00001"
      />,
    );
    const box = screen.getByRole('checkbox', { name: 'Select work order WO-00001' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(onSelectedChange).toHaveBeenCalledWith(true);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('reflects the selected state and defaults the accessible name', () => {
    render(<RecordCard title="Pump A" selectable selected onSelectedChange={() => {}} />);
    expect(screen.getByRole('checkbox', { name: 'Select this record' })).toBeChecked();
  });

  it('gives the checkbox a 44px hit area above the open target', () => {
    render(<RecordCard title="Pump A" selectable selected={false} onSelectedChange={() => {}} />);
    const box = screen.getByRole('checkbox', { name: 'Select this record' });
    const hit = box.closest('span.size-11');
    expect(hit?.className).toContain('size-11');
    expect(hit?.className).toContain('z-10');
  });

  it('badges let clicks fall through to the open target, in a fixed-height slot', () => {
    render(
      <RecordCard
        title="Pump A" onOpen={() => {}} openLabel="Open Pump A"
        status={<span>Overdue</span>}
      />,
    );
    const slot = screen.getByText('Overdue').closest('div');
    expect(slot?.className).toContain('pointer-events-none');
    expect(slot?.className).toContain('[&_button]:pointer-events-auto');
    expect(slot?.className).toContain('min-h-6');
  });

  it('statusPlacement below puts the status in its own row under the identity, above the facts', () => {
    render(
      <RecordCard
        title="Pump A" subtitle="Fitter" statusPlacement="below" onOpen={() => {}} openLabel="Open Pump A"
        status={<span>Overdue</span>} facts={[{ label: 'Items', value: '3' }]}
      />,
    );
    const slot = screen.getByText('Overdue').closest('div');
    // a direct row of the card column, not the header slot beside the identity
    expect(slot?.parentElement?.className).toContain('flex-col');
    expect(slot?.className).toContain('flex-wrap');
    expect(slot?.className).toContain('min-h-6');
    expect(screen.getByText('Fitter').compareDocumentPosition(slot!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Items').compareDocumentPosition(slot!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it('statusPlacement below with no status keeps a desktop-only spacer so facts align without a mobile gap', () => {
    const { container } = render(
      <RecordCard title="Pump A" statusPlacement="below" facts={[{ label: 'Items', value: '3' }]} />,
    );
    const spacer = container.querySelector('div[aria-hidden="true"]');
    expect(spacer?.className).toContain('hidden');
    expect(spacer?.className).toContain('sm:block');
    expect(spacer?.className).toContain('sm:min-h-6');
  });

  it('statusPlacement footer puts the status in the card footer, after the facts and before the action', () => {
    render(
      <RecordCard
        title="Pump A" subtitle="Fitter" statusPlacement="footer" onOpen={() => {}} openLabel="Open Pump A"
        status={<span>Overdue</span>} facts={[{ label: 'Items', value: '3' }]} action={<button type="button">Issue</button>}
      />,
    );
    const slot = screen.getByText('Overdue').closest('div');
    expect(slot?.parentElement?.className).toContain('border-t');
    expect(slot?.className).toContain('flex-wrap');
    expect(screen.getByText('Items').compareDocumentPosition(slot!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Issue' }).compareDocumentPosition(slot!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it('statusPlacement footer with no status, meta or action renders no footer strip', () => {
    const { container } = render(
      <RecordCard title="Pump A" statusPlacement="footer" facts={[{ label: 'Items', value: '3' }]} />,
    );
    expect(container.querySelector('.pt-3')).toBeNull();
  });

  it('the open button still works alongside the checkbox', () => {
    const onOpen = vi.fn();
    render(
      <RecordCard
        title="Pump A" onOpen={onOpen} openLabel="Open Pump A"
        selectable selected={false} onSelectedChange={() => {}} selectLabel="Select Pump A"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open Pump A' }));
    expect(onOpen).toHaveBeenCalledOnce();
  });
});

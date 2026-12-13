import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmailLink, PhoneLinks } from './ContactLink';

describe('EmailLink', () => {
  it('renders the exact mailto recipient as the label', () => {
    render(<EmailLink email="john.doe+site@example.co.zw" />);
    const link = screen.getByRole('link', { name: 'Email john.doe+site@example.co.zw' });
    expect(link).toHaveAttribute('href', 'mailto:john.doe+site@example.co.zw');
    expect(link).toHaveTextContent('john.doe+site@example.co.zw');
  });

  it('keeps a malformed stored value as plain text with no dead link', () => {
    render(<EmailLink email="not-an-email" />);
    expect(screen.getByText('not-an-email')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('renders nothing for a blank', () => {
    const { container } = render(<EmailLink email="  " />);
    expect(container).toBeEmptyDOMElement();
  });

  it('clicking the link does not activate the surrounding record', () => {
    const onOpen = vi.fn();
    render(
      // The wrapper stands in for a clickable card: the point under test is that the link stops propagation.
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div onClick={onOpen}>
        <EmailLink email="john.doe@example.co.zw" />
      </div>,
    );
    fireEvent.click(screen.getByRole('link'));
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe('PhoneLinks', () => {
  it('renders one tel link per number with canonical labels', () => {
    const { container } = render(<PhoneLinks value="0771234567 / 0719876543" />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', 'tel:+263771234567');
    expect(links[0]).toHaveTextContent('+263 77 1234 567');
    expect(links[1]).toHaveAttribute('href', 'tel:+263719876543');
    expect(links[1]).toHaveTextContent('+263 71 9876 543');
    expect(container.textContent).toContain(' / ');
  });

  it('splits a value stored with a legacy broken separator', () => {
    render(<PhoneLinks value="+263 77 1234 567 · +263 71 9876 543" />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[1]).toHaveAttribute('href', 'tel:+263719876543');
  });

  it('keeps an invalid segment as text beside a real link', () => {
    render(<PhoneLinks value="0771234567 / call office" />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'tel:+263771234567');
    expect(screen.getByText('call office')).toBeInTheDocument();
  });

  it('keeps a local landline dialable as typed', () => {
    render(<PhoneLinks value="0242751234" />);
    expect(screen.getByRole('link')).toHaveAttribute('href', 'tel:0242751234');
  });

  it('activates by keyboard without activating the surrounding record', async () => {
    const onOpen = vi.fn();
    render(
      // The wrapper stands in for a clickable card: the point under test is that the link stops propagation.
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div onClick={onOpen}>
        <PhoneLinks value="0771234567" />
      </div>,
    );
    const link = screen.getByRole('link', { name: /Call/ });
    link.focus();
    await userEvent.keyboard('{Enter}');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('renders nothing for a blank', () => {
    const { container } = render(<PhoneLinks value={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
});

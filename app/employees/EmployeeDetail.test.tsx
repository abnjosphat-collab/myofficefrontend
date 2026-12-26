// app/employees/EmployeeDetail.test.tsx — the Personnel detail shows every field the register holds (an empty one reads
// "Not recorded"), reads "Nil"-style placeholders as none, and carries no cross-module summary: records
// live in their own modules, linked (PPE) rather than summarised inline.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { EmployeeDetail, realEntries } from './EmployeeDetail';
import type { Employee } from './types';

const get = vi.fn(async (path: string): Promise<unknown> => {
  if (path.startsWith('/api/ppe')) return [{ status: 'active', expiry_date: '2026-11-10' }, { status: 'expired', expiry_date: '2026-01-01' }, { status: 'returned' }];
  if (path.startsWith('/api/leaves')) return [{ status: 'approved', start_date: '2026-03-02', total_days: 5 }, { status: 'pending', start_date: '2026-12-01', total_days: 2 }];
  if (path.startsWith('/api/overtime')) throw new Error('down');
  return [{ status: 'Valid' }];
});
vi.mock('@/lib/apiClient', () => ({ api: { get: (path: string) => get(path) } }));
vi.mock('@/lib/dates', async importOriginal => ({ ...(await importOriginal<object>()), todayLocal: () => '2026-10-29' }));

const person: Employee = {
  id: 7, employee_id: 'C0106', first_name: 'Ann', last_name: 'Alpha', designation: 'Fitter', section: 'Mechanical', department: 'MAINTENANCE',
  discipline: 'mechanical', employee_id_string: 'EMP_0106', offences: ['Nil'], qualifications: ['Trade test'], ppe_issue_date: '2026-09-01',
};

describe('realEntries', () => {
  it('drops register placeholders that mean none', () => {
    expect(realEntries(['Nil', ' non ', 'None', 'N/A', '', 'Late for shift'])).toEqual(['Late for shift']);
  });
});

describe('EmployeeDetail', () => {
  it('leads with the person avatar well under the pills (Dallaglio-style detail header)', async () => {
    render(<EmployeeDetail employee={person} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    const well = [...dialog.querySelectorAll('span.rounded-full[aria-hidden="true"]')].find(el => el.className.includes('size-16'));
    expect(well).toBeDefined();
  });

  // jsdom has no matchMedia, so useMediaQuery reads its server value (false =
  // phone sheet); these tests mock it to observe each real placement.
  const mockDesktop = (matches: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({
    matches, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }));
  afterEach(() => vi.unstubAllGlobals());

  it('opens as the right-side detail panel on desktop (the Dallaglio-style layout)', async () => {
    mockDesktop(true);
    render(<EmployeeDetail employee={person} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('right-0');
    expect(dialog.className).toContain('h-dvh');
    expect(dialog.className).not.toContain('-translate-x-1/2');
  });

  it('opens as the bottom sheet on phones', async () => {
    mockDesktop(false);
    render(<EmployeeDetail employee={person} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('bottom-0');
    expect(dialog.className).not.toContain('right-0');
  });

  it('shows every register field, with an empty one as Not recorded', async () => {
    render(<EmployeeDetail employee={person} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    for (const label of ['Department', 'Discipline', 'Last PPE issue', 'Grade', 'Previous employer']) expect(within(dialog).getByText(label)).toBeInTheDocument();
    expect(within(dialog).getByText('MAINTENANCE')).toBeInTheDocument();
    expect(within(dialog).getAllByText('Mechanical', { selector: 'dd' })).toHaveLength(2); // section and discipline
    // The internal register key is not shown to everyday users (owner, 18 Dec 2026).
    expect(within(dialog).queryByText('EMP_0106')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Register key')).not.toBeInTheDocument();
    expect(within(dialog).getAllByText('Not recorded').length).toBeGreaterThan(0);
    // "Nil" on the register is no offence.
    expect(within(screen.getByRole('region', { name: 'Offences' })).getByText('None recorded.')).toBeInTheDocument();
  });

  it('makes each phone number dialable and the email composable', async () => {
    render(<EmployeeDetail employee={{ ...person, phone: '0771234567 / 0719876543', email: 'ann.alpha@example.co.zw' }} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    const calls = within(dialog).getAllByRole('link', { name: /Call \+/ });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toHaveAttribute('href', 'tel:+263771234567');
    expect(calls[1]).toHaveAttribute('href', 'tel:+263719876543');
    expect(within(dialog).getByRole('link', { name: 'Email ann.alpha@example.co.zw' })).toHaveAttribute('href', 'mailto:ann.alpha@example.co.zw');
  });

  it('shows a malformed stored phone as text with no dial link', async () => {
    render(<EmployeeDetail employee={{ ...person, phone: 'call office', email: 'not-an-email' }} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('call office')).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: /Call/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText('not-an-email')).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: /Email not-an-email/ })).not.toBeInTheDocument();
  });

  it('carries no cross-module summary and reads no module records; it links to the PPE module instead', async () => {
    get.mockClear();
    render(<EmployeeDetail employee={person} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'PPE' })).toHaveAttribute('href', '/ppe?person=C0106');
    expect(within(dialog).queryByText('Across MyOffice')).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/items held/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/approved this year/)).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
});

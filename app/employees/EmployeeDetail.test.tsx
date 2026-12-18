// app/employees/EmployeeDetail.test.tsx — the Personnel detail shows every field the register holds (an empty one reads
// "Not recorded"), reads "Nil"-style placeholders as none, and links to the Employee dashboard instead of summarising
// other modules inline. (summarisePerson itself is tested here for the dashboard's reuse.)
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { EmployeeDetail, realEntries } from './EmployeeDetail';
import { summarisePerson } from './personRecords';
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

describe('summarisePerson', () => {
  it('counts held PPE, this year\'s approved leave, this month\'s live overtime and certificates', () => {
    const s = summarisePerson({
      ppe: [{ status: 'active', expiry_date: '2026-11-10' }, { status: 'active', expiry_date: '2026-10-01' }, { status: 'returned', expiry_date: '2026-10-30' }],
      leaves: [{ status: 'approved', start_date: '2026-03-02', total_days: 5 }, { status: 'approved', start_date: '2025-12-30', total_days: 4 }, { status: 'pending' }],
      overtime: [{ status: 'approved', date: '2026-10-03', hours: 2.5 }, { status: 'rejected', date: '2026-10-04', hours: 9 }, { status: 'cancelled', date: '2026-10-05', hours: 9 }, { status: 'pending', date: '2026-10-06', start_time: '16:00', end_time: '18:00' }, { status: 'approved', date: '2026-09-30', hours: 7 }],
      certs: [{ status: 'Valid' }, { status: 'Expired' }, { status: 'Due Soon' }],
    }, '2026-10-29');
    expect(s.ppe).toEqual({ held: 2, expired: 1, dueSoon: 1 });
    expect(s.leave).toEqual({ daysThisYear: 5, pending: 1 });
    expect(s.overtime).toEqual({ hoursThisMonth: 4.5, pending: 1 });
    expect(s.training).toEqual({ certificates: 3, expired: 1, dueSoon: 1 });
  });
});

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

  it('opens as the right-side detail panel (the Dallaglio-style layout)', async () => {
    render(<EmployeeDetail employee={person} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('right-0');
    expect(dialog.className).toContain('h-dvh');
    expect(dialog.className).not.toContain('-translate-x-1/2');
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

  it('carries no cross-module summary and reads no module records; it links to the dashboard instead', async () => {
    get.mockClear();
    render(<EmployeeDetail employee={person} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/employee-dashboard?person=C0106');
    expect(within(dialog).queryByText('Across MyOffice')).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/items held/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/approved this year/)).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
});

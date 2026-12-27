// app/maintenance/ArtisanEntries.test.tsx — each artisan's entry on a job: earlier entries are listed,
// adding mine appends (nothing overwritten), a blank account is refused with the reason, and a failed load
// is stated with a retry instead of an empty list.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn(); const post = vi.fn();
vi.mock('@/lib/apiClient', () => ({
  ApiError: class ApiError extends Error { status = 0; },
  api: {
    get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a),
    patch: vi.fn(), put: vi.fn(), delete: vi.fn(),
  },
}));
vi.mock('./SignOffField', () => ({ SignOffField: () => null })); // the pad needs a canvas; not this test's subject

import { ArtisanEntries } from './ArtisanEntries';
import type { WorkOrder } from './types';

const order = { id: '2', work_order_number: 'WO-00002', allocated_to: 'Alex Smith', artisan_name: '' } as WorkOrder;
const existing = { id: 41, work_order_id: 2, artisan_name: 'Alex Smith', work_done: 'Stripped the bearing housing.', entry_date: '2026-12-15', time_work_started: '08:00', time_work_finished: '09:30' };

beforeEach(() => {
  get.mockReset(); post.mockReset();
  get.mockImplementation(async (path: string) => {
    if (path.includes('/artisan-entries')) return [existing];
    if (path.includes('/employees')) return [];
    return [];
  });
  post.mockImplementation(async (_path: string, body: Record<string, unknown>) => ({ id: 901, work_order_id: 2, ...body }));
});

describe('ArtisanEntries', () => {
  it('lists the entries already on the job', async () => {
    render(<ArtisanEntries order={order} />);
    expect(await screen.findByText('Stripped the bearing housing.')).toBeTruthy();
    expect(screen.getByText('Alex Smith')).toBeTruthy();
  });

  it('appends my entry with name, work and times, keeping the earlier one', async () => {
    render(<ArtisanEntries order={order} />);
    await screen.findByText('Stripped the bearing housing.');
    fireEvent.change(screen.getByLabelText('What I did'), { target: { value: 'Fitted the new bearing.' } });
    fireEvent.change(screen.getByLabelText(/Work started/), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText(/Work finished/), { target: { value: '11:15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add my entry' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const [path, body] = post.mock.calls[0] as [string, Record<string, unknown>];
    expect(path).toBe('/api/maintenance/work-orders/2/artisan-entries');
    expect(body.work_done).toBe('Fitted the new bearing.');
    expect(body.time_work_started).toBe('10:00');
    expect(body.artisan_name).toBe('Alex Smith'); // prefilled from the allocated artisan
    expect(await screen.findByText('Fitted the new bearing.')).toBeTruthy();
    expect(screen.getByText('Stripped the bearing housing.')).toBeTruthy();
  });

  it('refuses an empty account and sends nothing', async () => {
    render(<ArtisanEntries order={order} />);
    await screen.findByText('Stripped the bearing housing.');
    fireEvent.click(screen.getByRole('button', { name: 'Add my entry' }));
    expect(await screen.findByText('Say what was done before saving the entry.')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it('states a failed load with a retry instead of showing an empty list', async () => {
    get.mockRejectedValue(new Error('offline'));
    render(<ArtisanEntries order={order} />);
    expect(await screen.findByText(/could not be loaded/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('No artisan has recorded work')).toBeNull();
  });
});

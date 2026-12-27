// app/compressors/CompressorDrawer.test.tsx — the detail drawer: previous reading shown from the loaded
// history, an invalid total refused with the reason (nothing sent), a valid reading saved, status changed
// through the segmented control, and a failed history load stated plainly with saving blocked.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider } from '@/components/ui-system';
import { CompressorDrawer } from './CompressorDrawer';
import type { Compressor, ReadingRow } from './types';

vi.stubGlobal('matchMedia', (query: string) => ({
  matches: true, media: query, onchange: null,
  addEventListener: () => {}, removeEventListener: () => {},
  addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
}));

const unit: Compressor = {
  id: 1, name: 'Compressor One', model: 'GA37', capacity: '37 kW', location: 'Main Plant', status: 'running',
  total_running_hours: 990, total_loaded_hours: 700, initial_total_running: 0, initial_total_loaded: 0,
  equipment_id: 11, equipment_code: 'CMP 01',
};
const history: ReadingRow[] = [{ date: '2026-12-14', total_running_hours: 980, total_loaded_hours: 695 }];

const onSave = vi.fn(async () => {}); const onStatus = vi.fn(async () => {});
const onService = vi.fn(async () => {}); const onRemove = vi.fn(); const onClose = vi.fn(); const onUpdateTracking = vi.fn(async () => {});

function renderDrawer(loadHistory: (id: number) => Promise<ReadingRow[]>) {
  return render(
    <ConfirmProvider>
      <CompressorDrawer
        compressor={unit} date="2026-12-16" dateLabel="Wednesday 16 December 2026" recordedToday={false}
        onClose={onClose} onLoadHistory={loadHistory} onSave={onSave} onStatus={onStatus}
        onService={onService} onUpdateTracking={onUpdateTracking} onRemove={onRemove}
      />
    </ConfirmProvider>,
  );
}

beforeEach(() => { vi.clearAllMocks(); });

describe('CompressorDrawer', () => {
  it('shows the previous reading and refuses a lower total without sending', async () => {
    renderDrawer(async () => history);
    expect(await screen.findByText('Previous 980.0 h')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Running hours'), { target: { value: '970' } });
    fireEvent.click(screen.getByRole('button', { name: /Save reading/ }));
    expect(await screen.findByText('Cannot be below the previous total of 980.0 h.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves a valid reading against the loaded previous reading', async () => {
    renderDrawer(async () => history);
    expect(await screen.findByText('Previous 980.0 h')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Running hours'), { target: { value: '995' } });
    fireEvent.change(screen.getByLabelText('Loaded hours'), { target: { value: '702' } });
    fireEvent.click(screen.getByRole('button', { name: /Save reading/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(1, { total_running_hours: 980, total_loaded_hours: 695, date: '2026-12-14' },
      expect.objectContaining({ running: 995, loaded: 702 }));
  });

  it('changes status through the segmented control', async () => {
    renderDrawer(async () => history);
    await screen.findByText('Previous 980.0 h');
    fireEvent.click(screen.getByRole('button', { name: 'Maintenance' }));
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith(1, 'maintenance'));
  });

  it('states a failed history load and blocks saving', async () => {
    renderDrawer(async () => { throw new Error('down'); });
    expect(await screen.findByText(/could not be loaded, so this reading cannot be checked yet/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Save reading/ })).toBeDisabled();
    expect(await screen.findByText('History unavailable.')).toBeTruthy();
  });

  it('records the next service at the current meter', async () => {
    renderDrawer(async () => history);
    await screen.findByText('Previous 980.0 h');
    fireEvent.click(screen.getByRole('button', { name: /Record 1000 h service/ }));
    await waitFor(() => expect(onService).toHaveBeenCalledWith(1, 1000));
  });
});

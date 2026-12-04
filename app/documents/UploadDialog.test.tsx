// app/documents/UploadDialog.test.tsx — one file saved and one refused: the retry sends only the unfinished file,
// keeps the entered tags, and shows each file's stage.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { UploadDialog } from './UploadDialog';
import type { UploadReceipt } from './documentLogic';

vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ scope: null }) }));

const pdf = (name: string, content = 'x') => new File([content], name, { type: 'application/pdf' });
const receipt = (): UploadReceipt => ({
  doc: {
    id: 'd1', name: 'a.pdf', originalName: 'a.pdf', type: 'pdf', ext: 'pdf', folderId: null, folderPath: '', size: 1,
    starred: false, description: '', tags: [], uploadedBy: '', createdAt: '', updatedAt: '', url: '',
    deletedAt: null, deletedBy: '', foundInside: false, printCopyUrl: '', printCopyName: '', printCopySize: 0,
  },
  alsoIn: [],
});

describe('UploadDialog retry', () => {
  it('sends only the unfinished files again and keeps the entered tags', async () => {
    const onUpload = vi.fn()
      .mockResolvedValueOnce(receipt())
      .mockRejectedValueOnce(new Error('Server refused b.'))
      .mockResolvedValueOnce(receipt());
    const onUploaded = vi.fn();
    render(
      <ConfirmProvider>
        <UploadDialog
          open flat={[]} defaultFolderId={null} initialFiles={[pdf('a.pdf'), pdf('b.pdf')]} tagSuggestions={[]}
          onOpenChange={vi.fn()} onUpload={onUpload} onUploaded={onUploaded}
        />
      </ConfirmProvider>,
    );

    await userEvent.type(screen.getByRole('textbox', { name: 'Tags' }), 'safety{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Upload 2 files' }));

    // The saved file leaves the list; the refused one stays with its reason and a Failed stage.
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
    await screen.findByText('Server refused b.');
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.queryByText(/a\.pdf/)).toBeNull();
    expect(onUploaded).toHaveBeenCalledTimes(1);
    // The entered tags survive the failure.
    expect(screen.getByRole('button', { name: /Remove safety/ })).toBeInTheDocument();

    // Retry: only the unfinished file is sent again — the saved one is never re-sent.
    const retry = await screen.findByRole('button', { name: 'Retry 1 unfinished' });
    await userEvent.click(retry);
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(3));
    expect(onUpload.mock.calls.map(c => (c[0] as File).name)).toEqual(['a.pdf', 'b.pdf', 'b.pdf']);
    expect(within(screen.getByRole('dialog')).queryByText('Server refused b.')).toBeNull();
  });
});

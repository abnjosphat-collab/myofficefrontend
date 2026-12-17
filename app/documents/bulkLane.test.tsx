// app/documents/bulkLane.test.tsx — the dialogs + bulk lane: folder-cycle and
// cross-scope guards, explicit selection scope, per-item outcomes, verbatim
// server errors with input kept, and no row-open from checkbox/action clicks.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { BulkBar } from './BulkBar';
import { BulkOutcomeDialog } from './BulkOutcome';
import { EditFileDialog } from './FileDialogs';
import { FileList, type FileActions } from './FileList';
import { FolderFormDialog, MoveDialog } from './FolderDialogs';
import {
  bulkScopeText, fileMoveProblem, isConflictStatus, moveFolderProblem, toBulkOutcomes,
} from './documentLogic';
import type { DocFolder, DocumentFile, FolderNode } from './types';

const authState = vi.hoisted(() => ({ scope: null as string | null }));
vi.mock('@/lib/auth-context', () => ({
  useAuth: () => ({ scope: authState.scope, isAtLeast: () => false }),
}));

const folder = (id: string, name: string, parentId: string | null = null): DocFolder =>
  ({ id, name, parentId, sortOrder: 1000, seeded: false, quickPrint: false, description: '', createdBy: '', fileCount: 0, totalCount: 0 });
const node = (id: string, name: string, parentId: string | null = null): FolderNode =>
  ({ ...folder(id, name, parentId), children: [], depth: parentId ? 1 : 0 });
const doc = (id: string, name: string): DocumentFile => ({
  id, name, originalName: name, type: 'pdf', ext: 'pdf', folderId: 's', folderPath: 'Projects > Drawings', size: 10,
  starred: false, description: '', tags: [], uploadedBy: 'Edson', createdAt: '2026-10-10T08:00:00Z',
  updatedAt: '2026-10-10T08:00:00Z', url: `https://files.test/${id}`, deletedAt: null, deletedBy: '',
  foundInside: false, printCopyUrl: '', printCopyName: '', printCopySize: 0,
});

beforeEach(() => {
  authState.scope = null;
  Element.prototype.scrollIntoView = vi.fn();
});

describe('folder-cycle and cross-scope guards', () => {
  const all = [folder('r', 'Projects'), folder('s', 'Drawings', 'r'), folder('d', 'Plans', 's')];

  it('refuses a folder moved into itself or one of its children', () => {
    expect(moveFolderProblem(all, all[1], 's')).toBe('A folder cannot be moved into itself.');
    expect(moveFolderProblem(all, all[1], 'd')).toBe('A folder cannot be moved into one of its own subfolders.');
  });

  it('allows moves up and across the tree, and flags a vanished destination', () => {
    expect(moveFolderProblem(all, all[2], 'r')).toBeNull();
    expect(moveFolderProblem(all, all[1], 'r')).toBeNull();
    expect(moveFolderProblem(all, all[2], 'gone')).toBe('That folder no longer exists. Refresh and try again.');
  });

  it('keeps a scoped library shut: its root stays put and nothing leaves it', () => {
    expect(moveFolderProblem(all, all[0], 'archive', 'Projects')).toBe('The Projects folder itself cannot be moved.');
    expect(moveFolderProblem(all, all[1], null, 'Projects')).toBe('A folder cannot be moved out of Projects.');
    expect(fileMoveProblem('Projects', null)).toBe('Files cannot be moved out of Projects: pick a folder inside it.');
  });

  it('leaves unscoped moves alone', () => {
    expect(moveFolderProblem(all, all[0], null)).toBeNull();
    expect(fileMoveProblem(null, null)).toBeNull();
    expect(fileMoveProblem('Projects', 's')).toBeNull();
  });
});

describe('selection scope', () => {
  it('names the page as the scope, with the match count when the server holds more', () => {
    expect(bulkScopeText(2, 25)).toBe('2 selected · this page');
    expect(bulkScopeText(1, 1, 1)).toBe('1 selected · this page');
    expect(bulkScopeText(2, 25, 40)).toBe('2 selected · this page (25 of 40 matching)');
  });

  it('says on the bar which scope the ticks cover', () => {
    const handlers = {
      onSelectAll: vi.fn(), onClear: vi.fn(), onMove: vi.fn(), onTags: vi.fn(), onStar: vi.fn(),
      onUnstar: vi.fn(), onDownload: vi.fn(), onTrash: vi.fn(), onRestore: vi.fn(), onPurge: vi.fn(),
    };
    const { unmount } = render(
      <BulkBar count={2} total={25} matchingTotal={40} trash={false} isManager {...handlers} />,
    );
    expect(screen.getByText('2 selected · this page (25 of 40 matching)')).toBeInTheDocument();
    expect(screen.getByText(/25 of 40 matching loaded/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select all 25 on this page' })).toBeInTheDocument();
    unmount();
    render(<BulkBar count={2} total={40} trash={false} isManager {...handlers} />);
    expect(screen.getByText('2 selected · this page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select all 40' })).toBeInTheDocument();
  });
});

describe('per-item outcomes', () => {
  it('keeps every file with the server reason, preferring the name the server sent', () => {
    const out = toBulkOutcomes(
      { done: ['a'], failed: [{ id: 'b', name: 'Locked.pdf', error: 'No access.' }, { id: 'c', error: 'Gone.' }] },
      id => ({ a: 'Ok.pdf', c: 'Old.pdf' } as Record<string, string>)[id],
    );
    expect(out).toEqual([
      { id: 'a', name: 'Ok.pdf', ok: true },
      { id: 'b', name: 'Locked.pdf', ok: false, error: 'No access.' },
      { id: 'c', name: 'Old.pdf', ok: false, error: 'Gone.' },
    ]);
  });

  it('lists each failure word for word in the dialog', async () => {
    const onClose = vi.fn();
    render(
      <BulkOutcomeDialog
        outcome={{ title: 'Move files', result: { done: ['a'], failed: [{ id: 'b', error: 'Locked by Records (server 423).' }] } }}
        names={{ a: 'Ok.pdf', b: 'Locked.pdf' }}
        onClose={onClose}
      />,
    );
    expect(screen.getByText('Move files: 1 of 2 went through')).toBeInTheDocument();
    expect(screen.getByText('Locked.pdf')).toBeInTheDocument();
    expect(screen.getByText('Locked by Records (server 423).')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('verbatim server errors with input kept', () => {
  it('shows a 409 inside the move dialog and keeps the choice', async () => {
    const serverSays = 'A folder with this name already exists here.';
    render(
      <ConfirmProvider>
        <MoveDialog
          subject={{ kind: 'files', ids: ['d1'], names: ['a.txt'], currentFolder: 'r' }}
          flat={[node('r', 'Projects'), node('s', 'Drawings', 'r')]}
          onOpenChange={() => {}}
          onMove={async () => { throw new Error(serverSays); }}
        />
      </ConfirmProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Move here' }));
    expect(await screen.findByText(serverSays)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move here' })).toBeInTheDocument(); // still open, nothing lost
  });

  it('shows a rename conflict and keeps the typed name', async () => {
    const serverSays = 'A folder with this name already exists here.';
    render(
      <ConfirmProvider>
        <FolderFormDialog
          target={{ mode: 'rename', folder: folder('s', 'Drawings', 'r') }}
          flat={[node('r', 'Projects'), node('s', 'Drawings', 'r')]}
          onOpenChange={() => {}}
          onSave={async () => { throw new Error(serverSays); }}
        />
      </ConfirmProvider>,
    );
    expect(screen.getByRole('textbox', { name: 'Folder name' })).toHaveValue('Drawings');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(serverSays)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Folder name' })).toHaveValue('Drawings');
  });

  it('shows an optimistic-lock conflict on a stale file and keeps the edit', async () => {
    expect(isConflictStatus(409)).toBe(true);
    expect(isConflictStatus(422)).toBe(false);
    expect(isConflictStatus(null)).toBe(false);
    const serverSays = 'Someone else edited Plan.pdf just now. Reload and try again.';
    render(
      <ConfirmProvider>
        <EditFileDialog doc={doc('a', 'Plan.pdf')} suggestions={[]} onOpenChange={() => {}} onSave={async () => { throw new Error(serverSays); }} />
      </ConfirmProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(serverSays)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Plan.pdf');
  });
});

describe('row-open guards', () => {
  const state = { loaded: true, loading: false, error: null, errorStatus: null, refetch: vi.fn(async () => {}) };
  const base = { terms: [], state, subject: 'the library', showLocation: true, isManager: true, emptyHint: 'Nothing.' };

  it('ticking a card never opens it', async () => {
    const actions: FileActions = {
      onOpen: vi.fn(), onStar: vi.fn(), onDownload: vi.fn(), onEdit: vi.fn(),
      onMove: vi.fn(), onTrash: vi.fn(), onRestore: vi.fn(), onPurge: vi.fn(),
    };
    const onSelectedChange = vi.fn();
    render(
      <FileList {...base} view="cards" selecting items={[doc('a', 'Plan.pdf')]} actions={actions} selected={new Set()} onSelectedChange={onSelectedChange} />,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Plan.pdf' }));
    expect(onSelectedChange).toHaveBeenCalledWith(new Set(['a']));
    expect(actions.onOpen).not.toHaveBeenCalled();
  });

  it('ticking a row or pressing its actions never opens it', async () => {
    const actions: FileActions = {
      onOpen: vi.fn(), onStar: vi.fn(), onDownload: vi.fn(), onEdit: vi.fn(),
      onMove: vi.fn(), onTrash: vi.fn(), onRestore: vi.fn(), onPurge: vi.fn(),
    };
    const onSelectedChange = vi.fn();
    render(
      <FileList {...base} view="table" selecting items={[doc('a', 'Live.pdf')]} actions={actions} selected={new Set()} onSelectedChange={onSelectedChange} />,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Live.pdf' }));
    expect(onSelectedChange).toHaveBeenCalledWith(new Set(['a']));
    await userEvent.click(screen.getByRole('button', { name: 'More actions for Live.pdf' }));
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Preview' })).toBeInTheDocument());
    expect(actions.onOpen).not.toHaveBeenCalled();
  });
});

// app/documents/BulkBar.tsx — what can be done to the ticked files at once: move, tag, star, download, delete (to the trash), and in
// the trash restore or delete for good; in Quick print, Print sends the ticked papers to the printer one after another. "Select
// all" reaches every file the search found, not just the page on screen.
'use client';

import { Button, Menu, MenuContent, MenuItem, MenuTrigger, NumberTransition, Presence } from '@/components/ui-system';
import { bulkScopeText } from './documentLogic';

export function BulkBar({ count, total, matchingTotal, trash, isManager, busy = false, onSelectAll, onClear, onMove, onTags, onStar, onUnstar, onDownload, onTrash, onRestore, onPurge, onPrint, printing = false }: {
  count: number; total: number;
  /** Files the search found on the server, when more than the loaded page. The tick set only ever covers the loaded page. */
  matchingTotal?: number;
  trash: boolean; isManager: boolean;
  /** A bulk mutation is in flight: direct actions show pending, dialog openers disable. */
  busy?: boolean;
  onSelectAll: () => void; onClear: () => void; onMove: () => void; onTags: () => void; onStar: () => void; onUnstar: () => void;
  onDownload: () => void; onTrash: () => void; onRestore: () => void; onPurge: () => void;
  /** Quick print only. */
  onPrint?: () => void; printing?: boolean;
}) {
  // Ticks cover the loaded files, never the whole result: say which it is, so
  // "Select all" is never mistaken for every match.
  const scope = bulkScopeText(count, total, matchingTotal);
  const beyond = matchingTotal !== undefined && matchingTotal > total;
  return (
    <Presence visible={count > 0}>
    <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface-raised px-4 py-2.5 shadow-sm" role="region" aria-label="Actions for the selected files">
      <span className="font-sans text-label font-semibold text-ink" role="status"><span className="sr-only">{scope}</span><span aria-hidden="true"><NumberTransition value={count} /> selected{beyond ? ' on this page' : ''}</span></span>
      {beyond && <span className="font-sans text-caption text-ink-muted">{total} of {matchingTotal} matching loaded — narrow the search or work page by page.</span>}
      {count < total && <Button size="sm" variant="ghost" onClick={onSelectAll}>{beyond ? `Select all ${total} on this page` : `Select all ${total}`}</Button>}
      {trash ? (
        <>
          <Button size="sm" icon="undo" pending={busy} disabled={busy} onClick={onRestore}>Restore</Button>
          {isManager && <Button size="sm" variant="danger" icon="delete" pending={busy} disabled={busy} onClick={onPurge}>Delete for good</Button>}
        </>
      ) : (
        <>
          {onPrint && <Button size="sm" variant="primary" icon="print" pending={printing} disabled={printing} onClick={onPrint}>Print</Button>}
          <Button size="sm" icon="move" disabled={busy} onClick={onMove}>Move</Button>
          <Button size="sm" icon="tag" disabled={busy} onClick={onTags}>Tags</Button>
          <Menu>
            <MenuTrigger asChild><Button size="sm" icon="more">More</Button></MenuTrigger>
            <MenuContent align="start">
              <MenuItem icon="starred" onSelect={onStar}>Star</MenuItem>
              <MenuItem icon="starred" onSelect={onUnstar}>Remove star</MenuItem>
              <MenuItem icon="download" onSelect={onDownload}>Download</MenuItem>
            </MenuContent>
          </Menu>
          {isManager && <Button size="sm" variant="danger" icon="delete" pending={busy} disabled={busy} onClick={onTrash}>Delete</Button>}
        </>
      )}
      <Button size="sm" variant="ghost" onClick={onClear}>Clear selection</Button>
    </div>
    </Presence>
  );
}

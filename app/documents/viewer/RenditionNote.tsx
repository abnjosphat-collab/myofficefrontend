// app/documents/viewer/RenditionNote.tsx — the server's exact print rendering, as one
// status line in the viewer sidebar. Only for files the page cannot draw faithfully
// itself (Word, Excel, older Office formats) with no print copy kept: everywhere
// else the print path already knows what to do. On an old backend without the
// rendition endpoint it renders nothing and the manual-copy behavior is unchanged.
'use client';

import { Spinner } from '@/components/ui-system';
import { takesPrintCopy } from '../documentLogic';
import type { DocumentFile } from '../types';
import { RENDITION_LABEL, useRendition } from './rendition';

export function RenditionNote({ doc }: { doc: DocumentFile }) {
  const show = takesPrintCopy(doc) && !doc.printCopyUrl;
  const { info, loading } = useRendition(show ? doc.id : null, show);

  if (!show || (!loading && !info?.present)) return null;
  const state = info?.state;
  if (!state) return null;
  const transient = state === 'queued' || state === 'preparing';
  return (
    <div className="flex flex-col gap-1 rounded-control bg-surface-subtle p-3" role="status" aria-label="Exact print rendering">
      <p className="font-sans text-label font-medium text-ink">Exact print rendering</p>
      <p className="flex items-center gap-2 font-sans text-body-sm text-ink-muted">
        {transient && <Spinner />}
        {RENDITION_LABEL[state]}
      </p>
      {state === 'unsupported' && <p className="font-sans text-body-sm text-ink-muted">Print draws the file in the page instead, which can differ from its own layout.</p>}
      {state === 'password' && <p className="font-sans text-body-sm text-ink-muted">Unlock it before the server can render it. Print draws the file in the page meanwhile.</p>}
      {state === 'failed' && <p className="font-sans text-body-sm text-ink-muted">Print draws the file in the page instead.{info?.detail ? ` ${info.detail}` : ''}</p>}
    </div>
  );
}

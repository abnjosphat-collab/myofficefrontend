// app/documents/viewer/RenditionNote.tsx — one honest line in the viewer sidebar for files the page cannot draw
// faithfully itself (Word, Excel, older Office formats) with no print copy kept: Press Print prepares the exact
// PDF pages on the server; if the server cannot render the file, Print draws it in the page instead. The
// conversion is asked for only when printing, never on mere viewing, so this note only explains — it fetches nothing.
'use client';

import { takesPrintCopy } from '../documentLogic';
import type { DocumentFile } from '../types';

export function RenditionNote({ doc }: { doc: DocumentFile }) {
  if (!takesPrintCopy(doc) || doc.printCopyUrl) return null;
  return (
    <div className="flex flex-col gap-1 rounded-control bg-surface-subtle p-3" role="status" aria-label="Exact print rendering">
      <p className="font-sans text-label font-medium text-ink">Exact print rendering</p>
      <p className="font-sans text-body-sm text-ink-muted">
        Press Print and the server prepares this file&apos;s exact PDF pages. If it cannot render the file, Print draws it in the page instead, which can differ from its own layout.
      </p>
    </div>
  );
}

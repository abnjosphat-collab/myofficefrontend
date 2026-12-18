// app/documents/viewer/RenditionNote.tsx — one honest line in the viewer sidebar for files the page cannot draw
// faithfully itself (Word, Excel, older Office formats) with no print copy kept. Word prints ask the server for
// exact PDF pages first. Excel is the owner's exception (2026-12-17): Print prints the Excel view as drawn and
// Exact PDF is the explicit alternative. Conversion is asked for only when printing, never on mere viewing, so
// this note only explains — it fetches nothing.
'use client';

import { previewKind, takesPrintCopy } from '../documentLogic';
import type { DocumentFile } from '../types';

export function RenditionNote({ doc }: { doc: DocumentFile }) {
  if (!takesPrintCopy(doc) || doc.printCopyUrl) return null;
  const isSheet = previewKind(doc.ext) === 'sheet';
  return (
    <div className="flex flex-col gap-1 rounded-control bg-surface-subtle p-3" role="status" aria-label={isSheet ? 'Printing this file' : 'Exact print rendering'}>
      <p className="font-sans text-label font-medium text-ink">{isSheet ? 'Printing this file' : 'Exact print rendering'}</p>
      {isSheet ? (
        <p className="font-sans text-body-sm text-ink-muted">
          Print prints the Excel view as shown above — the file itself, as drawn. Exact PDF asks the server for its exact PDF pages instead; use it for very wide sheets where the view is cut off.
        </p>
      ) : (
        <p className="font-sans text-body-sm text-ink-muted">
          Press Print and the server prepares this file&apos;s exact PDF pages. If it cannot render the file, Print draws it in the page instead, which can differ from its own layout.
        </p>
      )}
    </div>
  );
}

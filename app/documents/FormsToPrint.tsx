// app/documents/FormsToPrint.tsx — the blank forms people reach for, in one
// place. Machine checklists live in the maintained checklist templates (this
// links there, never copies them). Permits and risk assessments are official
// Documents files when the site has filed them; when one is missing the entry
// says exactly which approved template is needed — no form content is invented.
'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Dialog, StatusBadge } from '@/components/ui-system';
import { api } from '@/lib/apiClient';
import { NO_FILTERS, fromRow, searchPath } from './documentLogic';
import type { DocumentFile } from './types';

interface FormEntry {
  id: string;
  title: string;
  kind: 'Blank official template' | 'Catalogue';
  keywords: string[];
  href?: string;
  hrefLabel?: string;
  needed: string;
}

const ENTRIES: FormEntry[] = [
  { id: 'grinder', title: 'Grinder checklist', kind: 'Blank official template', keywords: ['grinder'], href: '/equipment/checklists', hrefLabel: 'Open machine checklists', needed: 'the approved grinder checklist template' },
  { id: 'welding', title: 'Welding machine checklist', kind: 'Blank official template', keywords: ['welding', 'welder'], href: '/equipment/checklists', hrefLabel: 'Open machine checklists', needed: 'the approved welding checklist template' },
  { id: 'excavation', title: 'Excavation permit', kind: 'Blank official template', keywords: ['excavation'], needed: 'the approved excavation permit template, filed in Documents' },
  { id: 'hotwork', title: 'Hot work permit', kind: 'Blank official template', keywords: ['hot work', 'hotwork'], needed: 'the approved hot work permit template, filed in Documents' },
  { id: 'pretask', title: 'Pre-task risk assessment', kind: 'Blank official template', keywords: ['pre-task', 'pretask', 'risk assessment'], needed: 'the approved pre-task risk assessment template, filed in Documents' },
];

export function FormsToPrint({ files, onOpen }: { files: DocumentFile[]; onOpen: (d: DocumentFile) => void }) {
  const [open, setOpen] = useState(false);
  const [searched, setSearched] = useState<DocumentFile[]>([]);
  // Opening the collection runs one bounded name search per permit entry, so a
  // template filed anywhere in the library is found, not only files on screen.
  useEffect(() => {
    if (!open) return;
    let live = true;
    void (async () => {
      const out: DocumentFile[] = [];
      for (const e of ENTRIES.filter(x => !x.href)) {
        try {
          const d = await api.get<{ items?: Record<string, unknown>[] }>(searchPath({ kind: 'home' }, { ...NO_FILTERS, q: e.keywords[0], namesOnly: true }));
          (d.items ?? []).map(fromRow).forEach(f => out.push(f));
        } catch { /* a failed search leaves the entry as Template needed, said plainly below */ }
      }
      if (live) setSearched(out);
    })();
    return () => { live = false; };
  }, [open ]);
  const found = useMemo(() => {
    const pool = [...searched, ...files];
    const map = new Map<string, DocumentFile | null>();
    for (const e of ENTRIES) {
      map.set(e.id, pool.find(f => e.keywords.some(k => `${f.name} ${f.description} ${f.tags.join(' ')}`.toLowerCase().includes(k))) ?? null);
    }
    return map;
  }, [files, searched]);

  return (
    <>
      <Button icon="print" onClick={() => setOpen(true)}>Forms to print</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Forms to print" description="Blank official templates. A completed record is filed back in Documents, never edited over the blank." size="lg">
        <ul className="flex flex-col divide-y divide-line">
          {ENTRIES.map(e => {
            const doc = found.get(e.id);
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-sans text-body font-medium text-ink">{e.title}</p>
                  <p className="font-sans text-caption text-ink-muted">{doc ? doc.name : e.href ? 'Maintained in Machine checklists.' : `Template needed: ${e.needed}.`}</p>
                </div>
                <StatusBadge tone={doc || e.href ? 'success' : 'warning'}>{doc || e.href ? e.kind : 'Template needed'}</StatusBadge>
                {doc && <Button size="sm" variant="secondary" icon="print" onClick={() => { setOpen(false); onOpen(doc); }}>Open to print</Button>}
                {!doc && e.href && <Link href={e.href} className="focus-ring rounded-control bg-surface-subtle px-3 py-1.5 font-sans text-label font-medium text-ink">{e.hrefLabel}</Link>}
              </li>
            );
          })}
        </ul>
      </Dialog>
    </>
  );
}

// lib/useRegisterState.ts — the register-page state every list module repeats:
// search text, date range, sort, the editor/detail selection, and the list's
// derived data status. Module-specific filters (section, status, type) stay in
// the page; this hook only owns the parts that behave identically everywhere.
'use client';

import { useState } from 'react';
import { deriveDataStatus, isTransientStatus, type DataStatus, type SortState } from '@/components/ui-system';

export interface RegisterState<T> {
  search: string;
  setSearch: (v: string) => void;
  dateFrom: string;
  setDateFrom: (v: string) => void;
  dateTo: string;
  setDateTo: (v: string) => void;
  sort: SortState;
  setSort: (v: SortState) => void;
  editing: T | undefined;
  setEditing: (v: T | undefined) => void;
  dialogOpen: boolean;
  setDialogOpen: (v: boolean) => void;
  viewing: T | null;
  setViewing: (v: T | null) => void;
  /** Open the create/edit dialog for a record (or a new one), closing any detail view first. */
  openEditor: (r?: T) => void;
  /** Reset search and the date range; pages add their own filters on top. */
  clearBase: () => void;
  /** Change-detection key for the list: identical inputs always produce the same key. */
  calmKey: (extra?: readonly unknown[]) => string;
}

export function useRegisterState<T>(): RegisterState<T> {
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<SortState>(null);
  const [editing, setEditing] = useState<T | undefined>(undefined);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [viewing, setViewing] = useState<T | null>(null);

  const openEditor = (r?: T) => { setViewing(null); setEditing(r); setDialogOpen(true); };
  const clearBase = () => { setSearch(''); setDateFrom(''); setDateTo(''); };
  const calmKey = (extra: readonly unknown[] = []) => JSON.stringify([search, dateFrom, dateTo, sort, ...extra]);

  return {
    search, setSearch, dateFrom, setDateFrom, dateTo, setDateTo, sort, setSort,
    editing, setEditing, dialogOpen, setDialogOpen, viewing, setViewing,
    openEditor, clearBase, calmKey,
  };
}

/** The list status trio every register derives the same way from its fetch state. */
export function registerStatus(input: {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  errorStatus: number | null;
  count: number;
}): { status: DataStatus; pending: boolean; unavailable: boolean } {
  const { loaded, loading, error, errorStatus, count } = input;
  return {
    status: deriveDataStatus({ loaded, loading, error, errorStatus, count, transient: isTransientStatus(errorStatus) }),
    pending: loading && !loaded,
    unavailable: !loaded && !loading,
  };
}

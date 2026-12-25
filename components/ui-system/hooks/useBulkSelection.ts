// components/ui-system/hooks/useBulkSelection.ts — the ticked records of one register, wired the same way on every page: the
// table's tick column, the card's tick box and the BulkBar's counts all read one set. A selection survives filtering (hidden
// ticks are counted as "hidden by filters") and drops records that no longer exist, so a bulk action never reaches a stale id.
// Tick boxes appear only in select mode (owner, 18 Dec 2026): the BulkBar's idle "Select" entry turns it on, its "Done"
// button turns it off and clears the ticks — the Documents pattern, now ERP-wide through this hook.
'use client';

import { useCallback, useMemo, useState } from 'react';
import { pruneSelection, toggleOne } from '../patterns/tableLogic';

/**
 * `all`: every record the page holds (selection is pruned against it). `shown`: the records the filters show now ("Select all
 * shown"). `idOf`: a record's id as a string; pass a stable (module-level) function.
 */
export function useBulkSelection<T>(all: readonly T[], shown: readonly T[], idOf: (row: T) => string) {
  const [raw, setSelected] = useState<Set<string>>(() => new Set());
  const allIds = useMemo(() => all.map(idOf), [all, idOf]);
  const shownIds = useMemo(() => shown.map(idOf), [shown, idOf]);
  const selected = useMemo(() => pruneSelection(raw, allIds), [raw, allIds]);
  const chosen = useMemo(() => all.filter(row => selected.has(idOf(row))), [all, selected, idOf]);
  const hiddenCount = useMemo(() => {
    const visible = new Set(shownIds);
    return [...selected].filter(id => !visible.has(id)).length;
  }, [selected, shownIds]);
  const clear = useCallback(() => setSelected(new Set()), []);
  const toggle = useCallback((id: string) => setSelected(prev => toggleOne(id, prev)), []);
  const [selecting, setSelecting] = useState(false);
  const toggleSelecting = useCallback(() => {
    if (selecting) setSelected(new Set());
    setSelecting(v => !v);
  }, [selecting]);

  return {
    selected,
    /** Replace the whole tick set (programmatic selection, e.g. "select similar"). */
    setSelected,
    /** The selected records themselves, in register order. */
    chosen,
    clear,
    /** Whether tick boxes are showing. The BulkBar's Select/Done buttons drive this. */
    selecting,
    toggleSelecting,
    /** Spread on <DataTable>. The tick column exists only in select mode. */
    table: { selected: selecting ? selected : undefined, onSelectedChange: selecting ? setSelected : undefined },
    /** Spread on <RecordCard>: its tick box shows only in select mode. */
    card: (row: T, label: string) => {
      const id = idOf(row);
      return { selectable: selecting, selected: selected.has(id), onSelectedChange: () => toggle(id), selectLabel: label };
    },
    /** Spread on <BulkBar> (add `actions`): idle shows the Select entry; selecting shows the bar. */
    bar: {
      visible: selecting, selecting, onToggleSelecting: toggleSelecting,
      selectedCount: selected.size, hiddenCount, shownCount: shownIds.length,
      onSelectAllShown: () => setSelected(prev => new Set([...prev, ...shownIds])), onClear: clear,
    },
  };
}

/** The usual id: the record's `id`, as a string. Module-level, so it is stable for useBulkSelection. */
export const rowId = (row: { id: string | number }): string => String(row.id);

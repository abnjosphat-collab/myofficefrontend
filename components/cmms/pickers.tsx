// components/cmms/pickers.tsx -- remote-search pickers for the CMMS forms.
// Each wraps the shared Combobox in its remote mode (load as you type, the
// caller filters server-side) over the paged CMMS lists, so picking from the
// 12k-row parts catalogue never pulls the catalogue into the browser. The
// current selection is carried as an initial option so an edit form shows its
// label before any search runs.
'use client';

import { useEffect, useRef, useState } from 'react';
import { Combobox, type ComboboxOption } from '@/components/ui-system';
import {
  listAssets, listContacts, listParts, personName,
  type CmmsAsset, type CmmsContact, type CmmsEmployee, type CmmsPart,
} from '@/lib/cmms';
import { api } from '@/lib/apiClient';

interface RemotePickerProps {
  value: string;
  onValueChange: (value: string) => void;
  initialOption?: ComboboxOption;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
}

function useRemoteOptions(
  load: (q: string, signal: AbortSignal) => Promise<ComboboxOption[]>,
) {
  const [options, setOptions] = useState<ComboboxOption[]>([]);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });

  useEffect(() => {
    const controller = new AbortController();
    void loadRef.current('', controller.signal)
      .then(setOptions)
      .catch(() => { if (!controller.signal.aborted) setOptions([]); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const controllerRef = useRef<AbortController | null>(null);
  const onSearchChange = (q: string) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    void loadRef.current(q, controller.signal)
      .then(setOptions)
      .catch(() => { if (!controller.signal.aborted) setOptions([]); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
  };

  return { options, loading, onSearchChange };
}

function RemoteCombobox({
  load, initialOption, ...props
}: RemotePickerProps & { load: (q: string, signal: AbortSignal) => Promise<ComboboxOption[]> }) {
  const { options, loading, onSearchChange } = useRemoteOptions(load);
  const merged = initialOption && !options.some(o => o.value === initialOption.value)
    ? [initialOption, ...options]
    : options;
  return (
    <Combobox
      {...props}
      options={merged}
      loading={loading}
      shouldFilter={false}
      onSearchChange={onSearchChange}
      emptyMessage="No matches. Try a shorter search."
    />
  );
}

export function assetOption(asset: CmmsAsset): ComboboxOption {
  return {
    value: String(asset.id),
    label: asset.description,
    description: [asset.asset_code, asset.asset_type].filter(Boolean).join(' · '),
  };
}

export function partOption(part: CmmsPart): ComboboxOption {
  return {
    value: String(part.id),
    label: `${part.part_number} — ${part.description}`,
    description: part.stock_code ? `Stock ${part.stock_code}` : undefined,
  };
}

export function contactOption(contact: CmmsContact): ComboboxOption {
  const employee = contact.employee ?? null;
  return {
    value: String(contact.id),
    label: personName(employee),
    description: [contact.employee_id, employee?.designation].filter(Boolean).join(' · ') || undefined,
  };
}

export function AssetPicker(props: RemotePickerProps) {
  return (
    <RemoteCombobox
      {...props}
      load={async (q, signal) => (await listAssets({ q, page: 1, page_size: 10, sort: 'description' }, signal)).items.map(assetOption)}
    />
  );
}

export function PartPicker(props: RemotePickerProps) {
  return (
    <RemoteCombobox
      {...props}
      load={async (q, signal) => (await listParts({ q, page: 1, page_size: 10, sort: 'description' }, signal)).items.map(partOption)}
    />
  );
}

export function ContactPicker(props: RemotePickerProps) {
  return (
    <RemoteCombobox
      {...props}
      load={async (q, signal) => (await listContacts({ q, page: 1, page_size: 10 }, signal)).items.map(contactOption)}
    />
  );
}

let lookupPromise: Promise<CmmsEmployee[]> | null = null;

/** Personnel picker for linking a CMMS contact: searches the register itself.
 * The lookup list loads once per page session and filters locally. */
export function EmployeePicker(props: RemotePickerProps) {
  return (
    <RemoteCombobox
      {...props}
      load={async q => {
        lookupPromise ??= api.get<CmmsEmployee[]>('/api/employees?view=lookup');
        const rows = await lookupPromise;
        const term = q.trim().toLowerCase();
        return rows
          .filter(e => !e.archived)
          .filter(e => !term || `${e.first_name} ${e.last_name} ${e.employee_id}`.toLowerCase().includes(term))
          .slice(0, 10)
          .map(e => ({
            value: String(e.id),
            label: personName(e),
            description: [e.employee_id, e.designation].filter(Boolean).join(' · ') || undefined,
          }));
      }}
    />
  );
}

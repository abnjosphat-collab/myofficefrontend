// components/shared/ListInput.tsx — a text field that suggests the values already used in a shared, growing list (the server adds a new
// value to the list when a record is saved with it). Free text is always accepted, so a value that is not on the list can be typed.
// Thin wrapper over PredictiveInput: the shared list seeds its hints, and the
// user's own typed history for the same key ranks above them. Boundary: this is
// the free-text-with-suggestions field (like SuggestField, whose history it
// shares by key); Combobox is for picking from a fixed option list.
'use client';

import { controlClasses, useFieldProps } from '@/components/ui-system';
import { useLookupList } from '@/hooks/useLookups';
import { PredictiveInput } from '@/components/shared/PredictiveInput';

export function ListInput({ listName, value, onChange, placeholder, id }: { listName: string; value: string; onChange: (value: string) => void; placeholder?: string; id?: string }) {
  const values = useLookupList(listName);
  const field = useFieldProps();
  return (
    <PredictiveInput
      id={id ?? field.id}
      historyKey={listName}
      hints={values}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      inputClassName={controlClasses}
      invalid={field['aria-invalid'] === true}
      describedBy={field['aria-describedby']}
      required={field['aria-required'] === true}
    />
  );
}

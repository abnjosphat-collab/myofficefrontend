// app/documents/TagField.tsx — type tags and press Enter or a comma to add each one. Tags already in the library show
// below the box and filter as you type, so "safety" is reused instead of minted again as "Safety"; arrow through them
// and press Enter (or click) to take one, Tab to take the highlighted one and move on. Tags are saved lower case,
// one space between words.
'use client';

import { useId, useRef, useState } from 'react';
import { Input, Tag, useMarkDirty } from '@/components/ui-system';
import { cleanTagQuery, filterTagSuggestions } from './documentLogic';

export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 40;
export const cleanTag = (raw: string): string => cleanTagQuery(raw).slice(0, MAX_TAG_LENGTH);

export function TagField({ value, onChange, suggestions = [], label = 'Tags' }: {
  value: readonly string[]; onChange: (tags: string[]) => void; suggestions?: readonly string[]; label?: string;
}) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(0);
  /** True once ↑/↓ was used since the text last changed: Enter then takes the highlighted suggestion, not the raw text. */
  const [touched, setTouched] = useState(false);
  const skipBlur = useRef(false);
  const listId = useId();
  const markDirty = useMarkDirty();
  const add = (raw: string) => {
    const parts = raw.split(',').map(cleanTag).filter(Boolean);
    if (parts.length === 0) return;
    markDirty();
    onChange([...new Set([...value, ...parts])].slice(0, MAX_TAGS));
    setText('');
    setTouched(false);
  };
  const offered = focused ? filterTagSuggestions(suggestions, value, text) : [];
  const current = offered[Math.min(highlight, Math.max(offered.length - 1, 0))];
  const open = focused && offered.length > 0;

  const move = (delta: 1 | -1) => {
    if (!open) return;
    if (!touched) { setTouched(true); setHighlight(0); return; } // the first arrow takes the first match
    setHighlight(h => (h + delta + offered.length) % offered.length);
  };

  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={`${label} added`}>
          {value.map(t => <li key={t}><Tag onRemove={() => { markDirty(); onChange(value.filter(v => v !== t)); }}>{t}</Tag></li>)}
        </ul>
      )}
      <Input
        aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-autocomplete="list" aria-activedescendant={open && current ? `${listId}-${offered.indexOf(current)}` : undefined}
        aria-label={label} value={text} placeholder={value.length >= MAX_TAGS ? `At most ${MAX_TAGS} tags` : 'Type a tag, then Enter'} disabled={value.length >= MAX_TAGS}
        autoComplete="off" spellCheck={false}
        onChange={e => (e.target.value.includes(',') ? add(e.target.value) : (setText(e.target.value), setHighlight(0), setTouched(false)))}
        onFocus={() => setFocused(true)}
        onBlur={e => { setFocused(false); if (skipBlur.current) { skipBlur.current = false; return; } add(e.currentTarget.value); }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
          else if (e.key === 'Escape') { setTouched(false); }
          else if (e.key === 'Tab' && !e.shiftKey && open && touched && current) { skipBlur.current = true; add(current); }
          else if (e.key === 'Enter') { e.preventDefault(); if (open && touched && current) { skipBlur.current = true; add(current); } else add(text); }
        }}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label="Tags already in use" className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
          {offered.map((s, i) => (
            <li
              key={s} id={`${listId}-${i}`} role="option" aria-selected={touched && s === current}
              data-selected={touched && s === current ? 'true' : undefined}
              onMouseEnter={() => { setHighlight(i); setTouched(true); }}
              onMouseDown={e => { e.preventDefault(); skipBlur.current = true; add(s); }}
              className="focus-ring touch-target rounded-full border border-line-control bg-surface px-2 py-0.5 font-sans text-caption text-ink-muted hover:text-ink data-[selected=true]:border-action data-[selected=true]:text-ink"
            >{s}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

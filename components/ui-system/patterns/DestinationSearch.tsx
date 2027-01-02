'use client';

import { Fragment, useEffect, useId, useRef, useState, type ElementType, type RefObject } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cn } from '../foundations/cn';
import { Glyph, Icon, isIconMeaning } from '../foundations/Icon';
import type { IconMeaning } from '../foundations/icon-meanings';
import { COLLISION_PADDING, floatingSurface } from '../overlays/surfaces';
import { SearchField } from '../primitives/SearchField';

export type DestinationResult = {
  id: string;
  /** Destination type shown as a label, e.g. "Tool", "Employee", "Page", "Action". */
  kind: string;
  title: string;
  /** Context line: where it lives, why it matched. */
  subtitle?: string;
  /** A semantic meaning, or a glyph component for destinations that carry their own icon. */
  icon: IconMeaning | ElementType;
  /** Quick-view rows (e.g. a person's mine number, job title, contacts). When present,
   * activating the row expands the details instead of navigating; the Open action navigates. */
  details?: ReadonlyArray<{ label: string; value: string }>;
  /** Label for the quick-view Open action (defaults to a plain "Open"). */
  openLabel?: string;
};

export interface DestinationSearchProps<T extends DestinationResult> {
  value: string;
  onValueChange: (value: string) => void;
  results: T[];
  /** Called when a result is activated (Enter or click). Navigation lives in the caller. */
  onChoose: (result: T) => void;
  placeholder?: string;
  label?: string;
  shortcutHint?: string;
  loading?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  /** Footer explaining what is searched. */
  hint?: string;
  /** Shown when the field is focused and empty (e.g. recent searches). Chosen through onChoose like any result. */
  idleResults?: T[];
  idleHeading?: string;
  onClearIdle?: () => void;
  /** Rest as a lone search icon; expands on click, external signal, typing, or with a value. */
  startCollapsed?: boolean;
  /** Each change opens and focuses the field (e.g. the rail expand bump). */
  expandSignal?: number;
  /** When set and there are no idle results, the empty popover offers restoring recents. */
  onRestoreIdle?: () => void;
  className?: string;
}

/**
 * Search that navigates: type, arrow through destinations, Enter to go. It is the
 * same SearchField as a local filter, plus an ARIA combobox result list that keeps
 * DOM focus in the input (aria-activedescendant) and is portalled with collision
 * handling like every other floating surface.
 */
export function DestinationSearch<T extends DestinationResult>({
  value, onValueChange, results: searchResults, onChoose, placeholder = 'Search…', label, shortcutHint, loading, inputRef, hint, className,
  idleResults, idleHeading = 'Recent', onClearIdle, startCollapsed = false, expandSignal = 0, onRestoreIdle,
}: DestinationSearchProps<T>) {
  const listId = useId();
  const innerRef = useRef<HTMLInputElement | null>(null);
  const fieldRef = inputRef ?? innerRef;
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const [fieldOpen, setFieldOpen] = useState(!startCollapsed);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const idle = value.trim().length === 0;
  const results = idle ? (idleResults ?? []) : searchResults;
  const open = focused && (!idle || results.length > 0 || !!onRestoreIdle);
  const safeActive = Math.min(active, Math.max(results.length - 1, 0));

  const openField = () => {
    setFieldOpen(true);
    requestAnimationFrame(() => fieldRef.current?.focus());
  };
  useEffect(() => { if (expandSignal > 0) openField(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandSignal]);

  const choose = (result: T) => {
    onChoose(result);
    setFocused(false);
    setExpandedId(null);
    fieldRef.current?.blur();
  };

  // A result with quick-view details expands first; activating it again (or its Open action) navigates.
  const activate = (result: T) => {
    if (result.details && expandedId !== result.id) { setExpandedId(result.id); return; }
    choose(result);
  };

  if (startCollapsed && !fieldOpen && idle) {
    return (
      <button
        type="button"
        aria-label={label ?? placeholder}
        onClick={openField}
        className="focus-ring inline-flex size-10 items-center justify-center rounded-control border border-line-subtle bg-surface text-ink-muted transition-colors hover:text-ink"
      >
        <Icon name="search" size="md" />
        <span className="sr-only">{placeholder}</span>
      </button>
    );
  }

  return (
    <PopoverPrimitive.Root open={open}>
      <PopoverPrimitive.Anchor asChild>
        <div
          className={cn('w-full min-w-0', className)}
          onBlur={event => {
            // Resting-collapsed fields fold away again once emptied and unfocused.
            if (startCollapsed && !value.trim() && !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
              setFieldOpen(false);
              setExpandedId(null);
            }
          }}
        >
          <SearchField
            ref={fieldRef}
            role="combobox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={open && results[safeActive] ? `${listId}-${safeActive}` : undefined}
            value={value}
            label={label ?? placeholder}
            placeholder={placeholder}
            shortcutHint={shortcutHint}
            loading={loading}
            // Freshly typed text implies this input holds DOM focus, so it re-asserts it: after Escape closes the popover
            // without blurring, the next fill reopens it instead of leaving `focused` stale-false, where a second Escape
            // would wipe the query (home search race, D34). Clears do NOT claim focus: two searches share one query, and a
            // clear must not resurrect this popover when the other input is typed into next.
            onValueChange={next => { setActive(0); if (next) setFocused(true); onValueChange(next); }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={event => {
              if (!open) return;
              if (event.key === 'ArrowDown' && results.length) { event.preventDefault(); setActive((safeActive + 1) % results.length); }
              else if (event.key === 'ArrowUp' && results.length) { event.preventDefault(); setActive((safeActive + results.length - 1) % results.length); }
              else if (event.key === 'Home' && results.length) { event.preventDefault(); setActive(0); }
              else if (event.key === 'End' && results.length) { event.preventDefault(); setActive(results.length - 1); }
              else if (event.key === 'Enter' && results[safeActive]) { event.preventDefault(); activate(results[safeActive]); }
              else if (event.key === 'Escape') { event.preventDefault(); setFocused(false); }
            }}
          />
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          collisionPadding={COLLISION_PADDING}
          // Focus must stay in the input; the list is driven by aria-activedescendant.
          onOpenAutoFocus={event => event.preventDefault()}
          onCloseAutoFocus={event => event.preventDefault()}
          onInteractOutside={event => { if (fieldRef.current && event.target instanceof Node && fieldRef.current.contains(event.target)) event.preventDefault(); }}
          className={cn(floatingSurface, 'w-[var(--radix-popover-trigger-width)] min-w-72 max-w-[min(34rem,calc(100vw-1.5rem))] p-0')}
        >
          <div id={listId} role="listbox" aria-label="Search results" className="max-h-[min(24rem,var(--radix-popover-content-available-height))] overflow-y-auto p-1">
            {results.length > 0 ? (
              <>
                <div className="flex items-center justify-between px-2.5 py-1.5 font-sans text-caption text-ink-muted">
                  <span>{idle ? idleHeading : 'Best matches'}</span>
                  {idle && onClearIdle
                    ? <button type="button" onMouseDown={event => event.preventDefault()} onClick={onClearIdle} className="focus-ring rounded-xs px-1 hover:text-danger">Clear</button>
                    : <span className="hidden sm:inline">↑ ↓ to move · Enter to open</span>}
                </div>
                {results.map((result, index) => {
                  const expanded = !!result.details && expandedId === result.id;
                  return (
                  <div
                    key={result.id}
                    id={`${listId}-${index}`}
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === safeActive}
                    onMouseDown={event => event.preventDefault()}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => activate(result)}
                    onKeyDown={event => { if (event.key === 'Enter') activate(result); }}
                    className="flex min-h-11 cursor-pointer flex-col justify-center rounded-control px-2.5 py-2 aria-selected:bg-surface-muted"
                  >
                    <span className="flex w-full items-center gap-3">
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-muted">
                        {isIconMeaning(result.icon) ? <Icon name={result.icon} size="md" /> : <Glyph as={result.icon} size="md" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-sans text-body font-medium text-ink">{result.title}</span>
                        {result.subtitle && <span className="block truncate font-sans text-caption text-ink-muted">{result.subtitle}</span>}
                      </span>
                      <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 font-sans text-caption text-ink-muted">{result.kind}</span>
                    </span>
                    {expanded && result.details && (
                      <span className="mt-1.5 block w-full border-t border-line-subtle px-1 pb-1 pt-2">
                        <span className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1">
                          {result.details.map(detail => (
                            <Fragment key={detail.label}>
                              <span className="font-sans text-caption text-ink-muted">{detail.label}</span>
                              <span className="font-sans text-caption text-ink">{detail.value}</span>
                            </Fragment>
                          ))}
                        </span>
                        <span className="mt-2 block">
                          <button
                            type="button"
                            onMouseDown={event => event.preventDefault()}
                            onClick={event => { event.stopPropagation(); choose(result); }}
                            className="focus-ring inline-flex items-center gap-1 rounded-xs font-sans text-label font-medium text-action hover:underline"
                          >
                            {result.openLabel ?? 'Open'} <Icon name="external" size="xs" />
                          </button>
                        </span>
                      </span>
                    )}
                  </div>
                  );
                })}
              </>
            ) : idle && onRestoreIdle ? (
              <button
                type="button"
                onMouseDown={event => event.preventDefault()}
                onClick={onRestoreIdle}
                className="focus-ring flex w-full items-center gap-3 rounded-control px-3 py-3 text-left font-sans text-body text-ink hover:bg-surface-muted"
              >
                <Icon name="history" size="md" /> Restore recent searches
              </button>
            ) : (
              <div role="status" className="flex items-center gap-3 px-3 py-5 text-ink-muted">
                <Icon name="search" size="lg" />
                <span>
                  <span className="block font-sans text-body font-medium text-ink">No close match found</span>
                  <span className="block font-sans text-caption">Check the spelling or try a different word.</span>
                </span>
              </div>
            )}
          </div>
          {hint && <p className="border-t border-line-subtle px-3 py-2 font-sans text-caption text-ink-muted">{hint}</p>}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

'use client';

/**
 * PredictiveInput — single-line input + textarea with:
 *  • localStorage history per key (up to 40 unique values, ranked by how often
 *    each one's actually been used — a real "most frequently typed" ranking,
 *    not just "most recent" — with recency as the tiebreaker)
 *  • Inline ghost-text suggestion (Tab to accept)
 *  • Dropdown for multiple matching suggestions
 *  • Predefined hints that can be seeded per-instance
 */

import { useState, useEffect, useRef, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { cn, controlClasses, floatingSurface } from '@/components/ui-system';

const MAX_HISTORY = 40;

interface HistoryEntry { value: string; count: number; lastUsed: number }

// Older saved history was a plain string[] (recency-only, no counts) — treat
// each as used once so a pre-existing history keeps working instead of
// silently resetting the first time this ships.
const byFrequencyThenRecency = (a: HistoryEntry, b: HistoryEntry) => b.count - a.count || b.lastUsed - a.lastUsed;

function readHistoryRaw(key: string): HistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(`prd_hist_${key}`) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const entries: HistoryEntry[] = raw.length > 0 && typeof raw[0] === 'string'
      ? (raw as string[]).map((value, i) => ({ value, count: 1, lastUsed: -i }))
      : raw as HistoryEntry[];
    return [...entries].sort(byFrequencyThenRecency);
  } catch { return []; }
}

function writeHistory(key: string, entries: HistoryEntry[]) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(`prd_hist_${key}`, JSON.stringify(entries.slice(0, MAX_HISTORY))); } catch { /* storage unavailable */ }
}

/** Fired when the account sync merges remote histories into this browser's storage. */
export const HISTORY_EVENT = 'oz-input-history-changed';

/** Union two histories: per value keep the higher count and the latest use. Pure. */
export function mergeHistoryEntries(a: HistoryEntry[], b: HistoryEntry[]): HistoryEntry[] {
  const byValue = new Map<string, HistoryEntry>();
  for (const e of [...a, ...b]) {
    const prior = byValue.get(e.value);
    byValue.set(e.value, prior
      ? { value: e.value, count: Math.max(prior.count, e.count), lastUsed: Math.max(prior.lastUsed, e.lastUsed) }
      : { ...e });
  }
  return Array.from(byValue.values()).sort(byFrequencyThenRecency).slice(0, MAX_HISTORY);
}

/** Read one field's history: most-used first, ties to the most recently used.
 *  Also kicks the once-per-account sync that merges the account copy in. */
export function loadHistory(key: string): HistoryEntry[] {
  ensureAccountSync();
  return readHistoryRaw(key);
}

export function saveToHistory(key: string, value: string) {
  if (!value.trim()) return;
  try {
    const existing = readHistoryRaw(key);
    const match = existing.find(e => e.value === value);
    const rest = existing.filter(e => e.value !== value);
    const entry: HistoryEntry = { value, count: (match?.count ?? 0) + 1, lastUsed: Date.now() };
    // Ranked by frequency first (most-typed floats up over time), recency
    // breaks ties — so a value used 10 times still ranks above one used
    // once yesterday.
    writeHistory(key, [entry, ...rest].sort(byFrequencyThenRecency));
    dirtyHistoryKeys.add(key);
    scheduleHistoryPersist();
  } catch { /* storage unavailable — suggestions are a convenience, not worth surfacing */ }
}

// ── Account sync ──────────────────────────────────────────────────────────────
// Histories also live in the account's shell_preferences (inputHistories), so
// recent/most-used suggestions follow the person across browsers. Local storage
// stays the instant source; every failure here degrades to local-only, as before.

let accountUserId: string | null = null;
let accountSyncFor: string | null = null;
let accountSyncInFlight: Promise<void> | null = null;
const dirtyHistoryKeys = new Set<string>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;

async function resolveAccountUserId(): Promise<string | null> {
  try {
    const { getSessionUserId } = await import('@/lib/supabase');
    return await getSessionUserId();
  } catch { return null; }
}

function scheduleHistoryPersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => { void persistHistoriesToAccount(); }, 800);
}

async function persistHistoriesToAccount() {
  const keys = [...dirtyHistoryKeys];
  if (keys.length === 0) return;
  const userId = accountUserId ?? await resolveAccountUserId();
  if (!userId) return; // keep dirty keys for the next trigger
  accountUserId = userId;
  try {
    const { updateShellPreferences } = await import('@/lib/supabase');
    const { parseShellPreferences } = await import('@/lib/shellPreferences');
    const ok = await updateShellPreferences(userId, raw => {
      const remote = parseShellPreferences(raw)?.inputHistories ?? {};
      const merged: Record<string, HistoryEntry[]> = { ...remote };
      for (const k of keys) merged[k] = mergeHistoryEntries(readHistoryRaw(k), remote[k] ?? []);
      return { ...raw, inputHistories: merged };
    });
    if (ok) for (const k of keys) dirtyHistoryKeys.delete(k);
  } catch { /* retry on the next save */ }
}

/** Once per account: merge the account's histories into this browser's storage. */
function ensureAccountSync() {
  if (accountSyncInFlight || accountSyncFor) return;
  accountSyncInFlight = (async () => {
    try {
      const userId = await resolveAccountUserId();
      if (!userId) return;
      accountUserId = userId;
      if (accountSyncFor === userId) return;
      const { getProfile } = await import('@/lib/supabase');
      const { parseShellPreferences } = await import('@/lib/shellPreferences');
      const profile = await getProfile(userId);
      const remote = parseShellPreferences(profile?.shell_preferences)?.inputHistories ?? {};
      accountSyncFor = userId;
      let changed = false;
      for (const [key, entries] of Object.entries(remote)) {
        const local = readHistoryRaw(key);
        const merged = mergeHistoryEntries(local, entries);
        if (JSON.stringify(merged) !== JSON.stringify(local)) { writeHistory(key, merged); changed = true; }
      }
      if (changed && typeof window !== 'undefined') window.dispatchEvent(new Event(HISTORY_EVENT));
      if (dirtyHistoryKeys.size > 0) void persistHistoriesToAccount();
    } catch { /* local-only fallback */ }
    finally { accountSyncInFlight = null; }
  })();
}

export interface PredictiveInputProps {
  /** Stable key used for localStorage persistence (e.g. "breakdown_location") */
  historyKey: string;
  value: string;
  onChange: (v: string) => void;
  /** Called when the user commits a value (blur or Enter on single-line) */
  onCommit?: (v: string) => void;
  /** Plain string in most cases; accepts richer content (e.g. an icon + text) too —
   *  it's rendered as-is inside this component's own properly-associated <label>. */
  label?: React.ReactNode;
  /** Override the generated id used for the input/textarea (e.g. to associate an
   *  external, custom-styled <label htmlFor> instead of this component's own). */
  id?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  /** Marks the control invalid (aria-invalid; the red border follows from
   *  controlClasses). Used with `describedBy` when a surrounding Field owns
   *  the message, so the error is not rendered twice. */
  invalid?: boolean;
  /** IDs the control is described by (a surrounding Field's hint/error). */
  describedBy?: string;
  /** Extra class on wrapper */
  className?: string;
  /** Use textarea instead of input */
  multiline?: boolean;
  rows?: number;
  /** Seed suggestions to show even before user has history */
  hints?: string[];
  /** Additional Tailwind classes on the input/textarea itself */
  inputClassName?: string;
}

export function PredictiveInput({
  historyKey,
  value,
  onChange,
  onCommit,
  label,
  id: idProp,
  placeholder = '',
  required = false,
  disabled = false,
  error,
  invalid = false,
  describedBy,
  className = '',
  multiline = false,
  rows = 3,
  hints = [],
  inputClassName = '',
}: PredictiveInputProps) {
  const [history,   setHistory]   = useState<HistoryEntry[]>([]);
  const [ghost,     setGhost]     = useState('');        // inline ghost text
  const [open,      setOpen]      = useState(false);    // dropdown open
  const [highlight, setHighlight] = useState(0);
  const wrapRef  = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // Portal + real ARIA roles (2026-08-29, UI foundation hardening plan Phase 3, item
  // 4 — audit/07-ui-polish-findings.md flagged this component as a second, hand-rolled
  // combobox-like dropdown, not portaled (clips inside an overflow-hidden ancestor,
  // same bug class Combobox's own portal already fixes) and with no ARIA roles. Kept
  // as its OWN component rather than merged into Combobox: this is genuinely
  // different UX (ghost-text/Tab-to-accept, localStorage frequency-ranked history) —
  // not a duplicate implementation of the same feature, so a forced merge would be a
  // much larger, riskier rewrite for no real benefit. Position is measured off the
  // wrapper (not just the input) to reproduce the exact placement the old `absolute
  // top-full` on the wrapper had — including sitting below the error message when
  // both are shown, not just below the input — rather than quietly changing it.
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const listboxId = useId();
  const optionId = (i: number) => `${listboxId}-opt-${i}`;
  const generatedFieldId = useId();
  const fieldId = idProp ?? generatedFieldId;

  useEffect(() => setMounted(true), []);

  // Refresh suggestions when the account sync merges remote histories in.
  useEffect(() => {
    const refresh = () => setHistory(loadHistory(historyKey));
    window.addEventListener(HISTORY_EVENT, refresh);
    return () => window.removeEventListener(HISTORY_EVENT, refresh);
  }, [historyKey]);

  const reposition = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: r.left, width: r.width });
  }, []);

  // Load history on mount
  useEffect(() => {
    setHistory(loadHistory(historyKey));
  }, [historyKey]);

  // Derive suggestions and ghost text. `history` is already frequency-then-
  // recency ranked; hints are seeded defaults, so they go after real history
  // (a value the user's actually typed should always outrank a static hint).
  const suggestions = useCallback(() => {
    const ranked = [...history.map(e => e.value), ...hints].filter((v, i, a) => a.indexOf(v) === i);
    if (!value.trim()) return ranked.slice(0, 8);
    const q = value.toLowerCase();
    return ranked.filter(s => s.toLowerCase().includes(q) && s.toLowerCase() !== q).slice(0, 8);
  }, [value, history, hints]);

  // Update ghost text
  useEffect(() => {
    const q = value;
    if (!q.trim()) { setGhost(''); return; }
    const match = suggestions().find(s => s.toLowerCase().startsWith(q.toLowerCase()));
    setGhost(match ? match.slice(q.length) : '');
  }, [value, suggestions]);

  // Outside click closes dropdown
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  useEffect(() => {
    if (!open) return;
    reposition();
    const on = () => reposition();
    window.addEventListener('scroll', on, true);
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on, true); window.removeEventListener('resize', on); };
  }, [open, reposition]);

  function acceptGhost() {
    if (!ghost) return false;
    const accepted = value + ghost;
    onChange(accepted);
    setGhost('');
    return true;
  }

  function commit(v: string) {
    if (!v.trim()) return;
    saveToHistory(historyKey, v.trim());
    setHistory(loadHistory(historyKey));
    onCommit?.(v.trim());
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Tab' && ghost) {
      e.preventDefault();
      acceptGhost();
      setOpen(false);
      return;
    }
    if (!open) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHighlight(0); }
      return;
    }
    const list = suggestions();
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight(h => Math.min(h + 1, list.length - 1)); }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setHighlight(h => Math.max(h - 1, 0)); }
    if (e.key === 'Enter' && !multiline && list[highlight]) {
      e.preventDefault();
      const chosen = list[highlight];
      onChange(chosen);
      commit(chosen);
      setOpen(false);
    }
    // Reached only when `open` is already true (the `!open` branch above returns
    // unconditionally). stopPropagation here is for plain React-tree nesting; the
    // CenterModal case is actually handled by CenterModal's own onEscapeKeyDown
    // (design-system/primitives.tsx), which checks aria-expanded on the event
    // target — Radix's Escape handling runs outside React's synthetic bubble
    // chain, so stopPropagation alone does not stop it (confirmed empirically).
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
  }

  function handleChange(v: string) {
    onChange(v);
    setOpen(true);
    setHighlight(0);
  }

  function handleBlur() {
    // small delay so click-on-suggestion fires first
    setTimeout(() => {
      commit(value);
      setOpen(false);
    }, 150);
  }

  const list = suggestions();
  const showPanel = open && list.length > 0 && !disabled;

  const BASE_CLS = cn(controlClasses, 'resize-none', error && 'border-danger', inputClassName);

  // Shared filler content for both branches below — doesn't itself need to be a
  // literal, unconditional JSX child of <label> (only the actual control does, for
  // label-has-for's static nesting check), so a variable reference is fine here.
  const captionId = label ? `${fieldId}-caption` : undefined;
  const captionSpan = label && (
    <span id={captionId} className="mb-1.5 block font-sans text-label font-medium text-ink">
      {label}{required && <span aria-hidden="true" className="ml-0.5 text-danger">*</span>}
    </span>
  );
  const ghostOverlay = !multiline && ghost && (
    <div
      aria-hidden
      className="pointer-events-none absolute left-0 right-0 flex h-9 items-center overflow-hidden px-3 font-sans text-body"
      style={{ top: label ? 'calc(1.25rem + 4px)' : 0 }}
    >
      <span className="invisible whitespace-pre">{value}</span>
      <span className="whitespace-pre text-ink-subtle">{ghost}</span>
      <span className="ml-1 rounded-xs border border-line px-1 font-sans text-caption text-ink-muted">Tab</span>
    </div>
  );
  const labelClassName = label ? 'block' : undefined;

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      {/* Always wrapped in <label> (with htmlFor+id, even when there's no visible
          caption) so the control is a real nested-and-id-associated label target —
          the caption span itself is optional/visual only. Two literal <label> blocks
          (rather than one wrapping a ternary) so each one's control child is a direct,
          unconditional descendant — label-has-for's nesting check doesn't evaluate
          conditional expressions, only literal JSX structure. */}
      {multiline ? (
        <label htmlFor={fieldId} className={labelClassName}>
          {captionSpan}
          {ghostOverlay}
          <textarea
            ref={inputRef as React.Ref<HTMLTextAreaElement>}
            id={fieldId}
            aria-label={captionId || idProp ? undefined : (placeholder || undefined)}
            aria-labelledby={captionId}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            aria-required={required || undefined}
            value={value}
            disabled={disabled}
            placeholder={placeholder}
            rows={rows}
            role="combobox"
            aria-expanded={showPanel}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={showPanel && list[highlight] ? optionId(highlight) : undefined}
            className={cn(BASE_CLS, 'py-2 leading-6')}
            onChange={e => handleChange(e.target.value)}
            onFocus={() => setOpen(true)}
            onBlur={handleBlur}
            onKeyDown={handleKey}
          />
        </label>
      ) : (
        <label htmlFor={fieldId} className={labelClassName}>
          {captionSpan}
          {ghostOverlay}
          <input
            ref={inputRef as React.Ref<HTMLInputElement>}
            type="text"
            id={fieldId}
            aria-label={captionId || idProp ? undefined : (placeholder || undefined)}
            aria-labelledby={captionId}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            aria-required={required || undefined}
            value={value}
            disabled={disabled}
            placeholder={placeholder}
            autoComplete="off"
            role="combobox"
            aria-expanded={showPanel}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={showPanel && list[highlight] ? optionId(highlight) : undefined}
            className={cn(BASE_CLS, 'h-9')}
            onChange={e => handleChange(e.target.value)}
            onFocus={() => setOpen(true)}
            onBlur={handleBlur}
            onKeyDown={handleKey}
          />
        </label>
      )}

      {error && <p role="alert" className="mt-1 font-sans text-caption font-medium text-danger">{error}</p>}

      {/* Dropdown — portaled (see the note above the position-tracking state) so it
          can't be clipped by an overflow-hidden ancestor. */}
      {mounted && showPanel && pos && createPortal(
        <div
          id={listboxId}
          role="listbox"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, zIndex: 180 }}
          // pointer-events-auto — a CenterModal (Radix Dialog) sets pointer-events:none
          // on <body> while open; this panel is portaled to document.body directly (a
          // sibling of Dialog.Content, not a descendant), so without this it silently
          // inherits `none` and becomes unclickable from inside any modal.
          className={cn(floatingSurface, 'pointer-events-auto')}
        >
          <div className="max-h-44 overflow-y-auto p-1">
            {list.map((s, i) => {
              // Highlight matching portion
              const qi = s.toLowerCase().indexOf(value.toLowerCase());
              const before = qi >= 0 ? s.slice(0, qi) : s;
              const match  = qi >= 0 ? s.slice(qi, qi + value.length) : '';
              const after  = qi >= 0 ? s.slice(qi + value.length) : '';
              return (
                <button
                  key={s}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === highlight}
                  type="button"
                  onMouseDown={e => { e.preventDefault(); onChange(s); commit(s); setOpen(false); }}
                  onMouseEnter={() => setHighlight(i)}
                  className={cn('focus-ring flex min-h-9 w-full items-center rounded-control px-2.5 py-1.5 text-left font-sans text-body text-ink', i === highlight && 'bg-surface-muted')}
                >
                  {before}
                  <span className="font-semibold text-action">{match}</span>
                  {after}
                </button>
              );
            })}
          </div>
          {!multiline && ghost && (
            <div className="border-t border-line-subtle px-3 py-1.5 font-sans text-caption text-ink-muted">
              Tab to accept suggestion · ↑↓ navigate
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

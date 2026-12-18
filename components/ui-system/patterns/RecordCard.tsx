import type { ReactNode } from 'react';
import { cn } from '../foundations/cn';
import { Icon } from '../foundations/Icon';
import { type } from '../foundations/typography';
import { cardVariants } from '../primitives/Card';
import { Checkbox } from '../primitives/Checkbox';

/**
 * The sage person well a record card leads with when the record is about a person (Employees,
 * Leaves, Overtime, Pachedu) — the Dallaglio card header (owner, 19 Dec 2026). Decorative: the
 * person's name beside it carries the meaning, so it is hidden from assistive technology.
 */
export function PersonAvatar({ className, iconSize = 'lg' }: { className?: string; iconSize?: 'lg' | 'xl' }) {
  return (
    <span aria-hidden="true" className={cn('flex size-12 items-center justify-center rounded-full bg-action-soft text-action', className)}>
      <Icon name="user" size={iconSize} />
    </span>
  );
}

export interface RecordCardProps {
  /** Leading well before the identity (a PersonAvatar when the record is about a person). Decorative
   *  content only: on an openable card the stretched open button covers it, so keep it non-interactive. */
  leading?: ReactNode;
  /** Small identifier line above the title (register number, WO number, employee number). */
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Status badge(s) — meaning is carried by label + tone. */
  status?: ReactNode;
  /** Where the status sits: 'header' beside the identity (the shared default), 'below' as its own left-aligned row directly under the identity above the facts, or 'footer' as the standing summary at the foot of the card, left of the action. Below and footer both start one badge in the same slot as two at every width; below keeps a desktop-only spacer when there is no status so facts stay aligned, while footer needs none because the facts never move. */
  statusPlacement?: 'header' | 'below' | 'footer';
  /** Key/value facts rendered as a compact definition list. */
  facts?: ReadonlyArray<{ label: string; value: ReactNode }>;
  /** Footer: assignee, location, due date. */
  meta?: ReactNode;
  /** Primary action for the card (e.g. Issue / Receive). A separate control stacked above the open target. */
  action?: ReactNode;
  selected?: boolean;
  /** Show a selection checkbox at the top-left. A shared prop: any card list can select. */
  selectable?: boolean;
  /** Fires when the selection checkbox changes. Checking never opens the card. */
  onSelectedChange?: (selected: boolean) => void;
  /** Accessible name for the selection checkbox. Defaults to "Select this record". */
  selectLabel?: string;
  /** Makes the whole card open the record. Implemented as ONE real button (the title) stretched over the card. */
  onOpen?: () => void;
  /** Accessible name for the open button; defaults to the title text. */
  openLabel?: string;
  className?: string;
}

/**
 * The one record card: eyebrow → title/subtitle → status (header slot, its own row below the identity, or the footer) → facts → meta → action.
 *
 * Whole-card activation uses the "stretched button" pattern: the title is a native
 * <button> whose ::after covers the card, so keyboard, touch and screen readers get
 * one correct control, and nested actions stay valid sibling controls (a role=button
 * wrapper around other buttons is invalid ARIA). Stationary: no lift or tilt.
 */
export function RecordCard({ leading, eyebrow, title, subtitle, status, statusPlacement = 'header', facts, meta, action, selected, selectable, onSelectedChange, selectLabel, onOpen, openLabel, className }: RecordCardProps) {
  const interactive = Boolean(onOpen);
  const belowStatus = statusPlacement === 'below';
  const footerStatus = statusPlacement === 'footer';
  // One consistent status slot/row wherever it sits. On an openable card the badges let clicks
  // fall through to the stretched open button; a real control in the slot keeps its own click.
  const statusSlot = cn('relative z-10 flex min-h-6 max-w-full flex-wrap items-start gap-1.5', interactive && 'pointer-events-none [&_a]:pointer-events-auto [&_button]:pointer-events-auto');
  return (
    <div
      className={cn(
        cardVariants({ padding: 'md', interactive, selected: Boolean(selected) }),
        'flex h-full flex-col gap-3',
        // The stretched button owns focus; show the shared ring on the whole card.
        interactive && 'cursor-pointer has-[[data-open-target]:focus-visible]:shadow-ring',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        {selectable && (
          <span className="relative z-10 -m-2 flex size-11 shrink-0 items-center justify-center">
            <Checkbox
              aria-label={selectLabel ?? 'Select this record'}
              checked={selected ?? false}
              onChange={event => onSelectedChange?.(event.target.checked)}
            />
          </span>
        )}
        {leading && <div className="shrink-0">{leading}</div>}
        <div className="min-w-0 flex-1 basis-40">
          {eyebrow && <p className="truncate font-sans text-caption text-ink-muted tabular">{eyebrow}</p>}
          <h3 className={cn(type.recordTitle, '[overflow-wrap:anywhere]')}>
            {onOpen ? (
              <button
                type="button"
                data-open-target=""
                aria-label={openLabel}
                onClick={onOpen}
                className="text-left outline-none after:absolute after:inset-0 after:rounded-card after:content-['']"
              >
                {title}
              </button>
            ) : title}
          </h3>
          {subtitle && <p className="mt-0.5 font-sans text-body-sm text-ink-muted [overflow-wrap:anywhere]">{subtitle}</p>}
        </div>
        {status && !belowStatus && !footerStatus && <div className={statusSlot}>{status}</div>}
      </div>
      {/* Below placement: the dedicated row under the identity, so one badge and two start in the
          same slot at every width (the header slot wraps under the subtitle only when it runs out
          of room). No status at all keeps a desktop-only spacer — facts stay level with
          neighbouring cards there, and the single-column mobile layout gains no empty gap. */}
      {belowStatus && status && <div className={statusSlot}>{status}</div>}
      {belowStatus && !status && <div aria-hidden="true" className="hidden sm:block sm:min-h-6" />}
      {facts && facts.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-sans text-body-sm">
          {facts.map(fact => (
            <div key={fact.label} className="contents">
              <dt className="text-ink-muted">{fact.label}</dt>
              <dd className="min-w-0 text-ink [overflow-wrap:anywhere]">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(meta || action || (footerStatus && status)) && (
        <div className={cn('mt-auto flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3', !(footerStatus && status) && 'justify-between')}>
          {footerStatus && status && <div className={cn(statusSlot, 'min-w-0 flex-1')}>{status}</div>}
          {meta && <div className="min-w-0 font-sans text-caption text-ink-muted">{meta}</div>}
          {action && <div className="relative z-10 ml-auto">{action}</div>}
        </div>
      )}
    </div>
  );
}

'use client';

import type { MouseEvent, ReactNode } from 'react';
import { cn } from '../foundations/cn';
import { mailtoHref, phoneContactParts } from '@/lib/contact';

/**
 * Read-only contact values as real anchors: mailto: opens the device mail
 * composer, tel: opens the dialler/calling app. The visible formatted value
 * is the label. Invalid legacy values stay plain text — never a dead link.
 * Clicks stop propagation so a link inside a clickable card or table row
 * activates only the contact, never the record.
 */
const LINK_CLASS =
  'focus-ring rounded-sm text-action underline-offset-2 [overflow-wrap:anywhere] hover:underline';

function stop(event: MouseEvent) {
  event.stopPropagation();
}

/**
 * A stored email address as a mailto: link to exactly that recipient.
 * A malformed stored value stays plain text; a blank renders nothing.
 */
export function EmailLink({ email, className }: { email?: string | null; className?: string }) {
  const shown = (email ?? '').trim();
  if (!shown) return null;
  const href = mailtoHref(shown);
  if (!href) return <span className={className}>{shown}</span>;
  return (
    <span className="relative z-10">
      <a href={href} aria-label={`Email ${shown}`} onClick={stop} className={cn(LINK_CLASS, className)}>
        {shown}
      </a>
    </span>
  );
}

/**
 * A stored phone field as one tel: link per number, joined with the usual
 * clean separator. A segment that is not dialable stays plain text beside
 * the real links. A blank renders nothing.
 */
export function PhoneLinks({ value, className }: { value?: string | null; className?: string }) {
  const parts = phoneContactParts(value);
  if (parts.length === 0) return null;
  const nodes: ReactNode[] = [];
  parts.forEach((part, i) => {
    if (i > 0) nodes.push(<span key={`sep-${i}`} aria-hidden="true"> / </span>);
    nodes.push(
      part.href ? (
        <a key={i} href={part.href} aria-label={`Call ${part.label}`} onClick={stop} className={LINK_CLASS}>
          {part.label}
        </a>
      ) : (
        <span key={i}>{part.label}</span>
      ),
    );
  });
  return (
    <span className={cn('relative z-10', className)}>{nodes}</span>
  );
}

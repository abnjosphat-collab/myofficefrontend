// lib/contact.ts — actionable contact values: safe mailto:/tel: targets for
// addresses and numbers already displayed in the register. Validation is
// strict and display-only: anything doubtful renders as plain text.
import { canonicalPhoneNumber, splitPhoneNumbers, telHrefForNumber } from './phone';

const LOCAL_RE = /^[A-Za-z0-9.!#$'*+\/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/;

/**
 * mailto: href for a single stored address, or '' when the value is not one
 * safe recipient. Rejects blanks, whitespace/CR/LF, multiple recipients
 * (commas/semicolons), URI parameter breakouts (? & # %), quotes/brackets,
 * and malformed domain shapes. Valid aliases (plus addressing included) are
 * preserved literally.
 */
export function mailtoHref(raw?: string | null): string {
  if (/[\r\n]/.test(raw ?? '')) return '';
  const email = (raw ?? '').trim();
  if (!email || email.length > 254) return '';
  if (/[\s,;?&#%<>()[\]"\\]/.test(email)) return '';
  const parts = email.split('@');
  if (parts.length !== 2) return '';
  const [local, domain] = parts;
  if (!local || local.length > 64 || !LOCAL_RE.test(local)) return '';
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return '';
  const labels = domain.split('.');
  if (labels.length < 2) return '';
  if (!labels.every((label) => label.length >= 1 && label.length <= 63 && DOMAIN_LABEL_RE.test(label))) return '';
  if (!/^[A-Za-z]{2,}$/.test(labels[labels.length - 1])) return '';
  return `mailto:${email}`;
}

/** One display part of a phone field: its canonical label and its own tel: target. */
export interface PhoneContactPart {
  /** The number as displayed (canonical form for a recognised number). */
  label: string;
  /** tel: target for this number alone, or '' when not dialable (render as text). */
  href: string;
}

/**
 * One display part per stored number, in stored order: canonical label plus
 * its own tel: target. Invalid legacy segments stay legible with href ''.
 */
export function phoneContactParts(raw?: string | null): PhoneContactPart[] {
  if (!raw?.trim()) return [];
  return splitPhoneNumbers(raw)
    .map((part) => ({ label: canonicalPhoneNumber(part), href: telHrefForNumber(part) }))
    .filter((part) => part.label);
}

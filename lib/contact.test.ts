// lib/contact.test.ts — safe mailto:/tel: targets for displayed contact
// values: a valid email opens its composer, each valid phone segment dials
// its own number, and doubtful legacy text gets no link at all.
import { describe, expect, it } from 'vitest';
import { mailtoHref, phoneContactParts } from './contact';

describe('mailtoHref', () => {
  it('keeps a valid recipient literally, plus addressing included', () => {
    expect(mailtoHref('john.doe+site@example.co.zw')).toBe('mailto:john.doe+site@example.co.zw');
    expect(mailtoHref('  a@b.co  ')).toBe('mailto:a@b.co');
  });
  it('rejects blanks, multiple recipients and URI breakouts', () => {
    for (const raw of ['', '   ', null, undefined, 'a@b.co,c@d.co', 'a@b.co?subject=x',
      'a@b.co&x=1', 'a b@c.co', 'a@b', 'a@.co', '.a@b.co', 'a..b@c.co', 'a@b.c',
      'a@[1.2.3.4]', '"a"@b.co', 'a@b.co\nBcc: x@y.co']) {
      expect(mailtoHref(raw)).toBe('');
    }
  });
});

describe('phoneContactParts', () => {
  it('gives each number its own tel target', () => {
    expect(phoneContactParts('0771234567 / 0719876543')).toEqual([
      { label: '+263 77 1234 567', href: 'tel:+263771234567' },
      { label: '+263 71 9876 543', href: 'tel:+263719876543' },
    ]);
  });
  it('keeps an invalid legacy segment legible with no link', () => {
    expect(phoneContactParts('0771234567 / call office')).toEqual([
      { label: '+263 77 1234 567', href: 'tel:+263771234567' },
      { label: 'call office', href: '' },
    ]);
  });
  it('preserves landline and international meanings', () => {
    expect(phoneContactParts('0242751234')[0].href).toBe('tel:0242751234');
    expect(phoneContactParts('+44 20 7946 0958')[0].href).toBe('tel:+442079460958');
    expect(phoneContactParts('00263778973142')[0].href).toBe('tel:+263778973142');
  });
  it('returns nothing for a blank field', () => {
    expect(phoneContactParts()).toEqual([]);
    expect(phoneContactParts('   ')).toEqual([]);
  });
});

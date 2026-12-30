// components/shared/signatureLevels.test.ts — where a record stands in the
// Foreman → Section Head → HOD chain, and the words the UI uses for it.
import { describe, expect, it } from 'vitest';
import {
  canReject, canSignNextLevel, hasSignatureChain, nextSignatureLevel, signActionLabel, signedLevelCount,
  signedToast, signatureProgressNote, type SignatureLevelRecord,
} from './signatureLevels';

const unsigned: SignatureLevelRecord = {};
const oneSigned: SignatureLevelRecord = { sig_level_1_by: 'Jane Foreman', sig_level_1_at: '2026-12-26T07:00:00Z' };
const twoSigned: SignatureLevelRecord = { ...oneSigned, sig_level_2_by: 'Sam Section', sig_level_2_at: '2026-12-26T09:00:00Z' };
const allSigned: SignatureLevelRecord = { ...twoSigned, sig_level_3_by: 'Ed Engineer', sig_level_3_at: '2026-12-26T11:00:00Z' };

describe('nextSignatureLevel / signedLevelCount', () => {
  it('walks the levels in strict order', () => {
    expect(nextSignatureLevel(unsigned)).toBe(1);
    expect(nextSignatureLevel(oneSigned)).toBe(2);
    expect(nextSignatureLevel(twoSigned)).toBe(3);
    expect(nextSignatureLevel(allSigned)).toBeNull();
    expect(signedLevelCount(twoSigned)).toBe(2);
  });
});

describe('wording', () => {
  it('labels the next signing', () => {
    expect(signActionLabel(unsigned)).toBe('Sign Foreman signature');
    expect(signActionLabel(oneSigned)).toBe('Sign Section Head signature');
    expect(signActionLabel(twoSigned)).toBe('Sign HOD signature and approve');
    expect(signActionLabel(allSigned)).toBe('Signed');
  });

  it('notes partial progress and stays silent before the first signature', () => {
    expect(signatureProgressNote(unsigned)).toBeNull();
    expect(signatureProgressNote(oneSigned)).toBe('Foreman signed');
    expect(signatureProgressNote(twoSigned)).toBe('Section Head signed');
    expect(signatureProgressNote(allSigned)).toBe('All signatures done');
  });

  it('toast names the level signed and what waits next', () => {
    expect(signedToast(1)).toContain('Foreman signature signed');
    expect(signedToast(1)).toContain('Waiting for Section Head');
    expect(signedToast(3)).toContain('Approved');
  });
});

describe('canSignNextLevel', () => {
  it('offers the next level only to accounts whose set includes it', () => {
    expect(canSignNextLevel(unsigned, [1])).toBe(true);
    expect(canSignNextLevel(unsigned, [2, 3])).toBe(false);
    expect(canSignNextLevel(oneSigned, [1])).toBe(false);
    expect(canSignNextLevel(oneSigned, [1, 2])).toBe(true);
    expect(canSignNextLevel(twoSigned, [3])).toBe(true);
  });

  it('hides sign actions while loading, for empty sets, and once fully signed', () => {
    expect(canSignNextLevel(unsigned, null)).toBe(false);
    expect(canSignNextLevel(unsigned, [])).toBe(false);
    expect(canSignNextLevel(unsigned, undefined)).toBe(false);
    expect(canSignNextLevel(allSigned, [1, 2, 3])).toBe(false);
  });
});

describe('canReject', () => {
  it('allows designated signers at ordinary roles, and nobody undesignated', () => {
    expect(canReject([1], 'manager')).toBe(true);
    expect(canReject([1], 'user')).toBe(true);
    expect(canReject([2], 'user')).toBe(true);
    expect(canReject([], 'manager')).toBe(false);
    expect(canReject(null, 'manager')).toBe(false);
    expect(canReject(undefined, 'manager')).toBe(false);
  });

  it('never allows admin or super-admin accounts, however designated', () => {
    expect(canReject([1, 2, 3], 'super_admin')).toBe(false);
    expect(canReject([1, 2, 3], 'admin')).toBe(false);
  });
});

describe('legacy records', () => {
  it('show no chain before any level stamp exists', () => {
    expect(hasSignatureChain(unsigned)).toBe(false);
    expect(hasSignatureChain(oneSigned)).toBe(true);
  });
});

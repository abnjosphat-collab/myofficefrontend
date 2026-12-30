// components/shared/signatureLevels.ts — the three-level signing chain shared by
// leaves and overtime (owner-confirmed 26 Dec 2026): Foreman → Section Head →
// HOD, in strict order. The server enforces who may sign each level (by
// personnel designation); these helpers only describe where a record stands so
// the UI can label the next signing and show the chain. A record the server
// has not given level columns yet (legacy rows) reads as fully unsigned.

export interface SignatureLevelRecord {
  sig_level_1_by?: string | null;
  sig_level_1_at?: string | null;
  sig_level_2_by?: string | null;
  sig_level_2_at?: string | null;
  sig_level_3_by?: string | null;
  sig_level_3_at?: string | null;
}

export type SignatureLevel = 1 | 2 | 3;

export const SIGNATURE_LEVEL_NAMES: Record<SignatureLevel, string> = {
  1: 'Foreman',
  2: 'Section Head',
  3: 'HOD',
};

const byKey = (level: SignatureLevel) => `sig_level_${level}_by` as const;
const atKey = (level: SignatureLevel) => `sig_level_${level}_at` as const;

export function levelSigner(rec: SignatureLevelRecord, level: SignatureLevel): { by: string; at?: string | null } | null {
  const by = rec[byKey(level)];
  return by ? { by, at: rec[atKey(level)] } : null;
}

/** The first unsigned level, or null when all three are signed. */
export function nextSignatureLevel(rec: SignatureLevelRecord): SignatureLevel | null {
  for (const level of [1, 2, 3] as SignatureLevel[]) {
    if (!rec[byKey(level)]) return level;
  }
  return null;
}

/** How many levels are signed (0–3). */
export function signedLevelCount(rec: SignatureLevelRecord): number {
  return ([1, 2, 3] as SignatureLevel[]).filter(l => !!rec[byKey(l)]).length;
}

/** True once any level stamp exists — legacy records approved before levels render no chain. */
export function hasSignatureChain(rec: SignatureLevelRecord): boolean {
  return signedLevelCount(rec) > 0;
}

/** May this account sign the record's next level? `levels` is the server-reported
 *  set from the account's designation (null while loading): unknown or empty
 *  means no sign action is offered. The server still enforces on submit. */
export function canSignNextLevel(rec: SignatureLevelRecord, levels: readonly number[] | null | undefined): boolean {
  if (!levels?.length) return false;
  const next = nextSignatureLevel(rec);
  return next !== null && levels.includes(next);
}

/** May this account reject a request? Designated signers only (the server-reported
 *  levels are non-empty — foremen and chargehands among them), and never admin or
 *  super-admin accounts, however senior (owner, 29 Dec 2026). The server enforces
 *  the same rule on submit; this only decides what the UI offers. */
export function canReject(levels: readonly number[] | null | undefined, role?: string | null): boolean {
  return !!levels?.length && role !== 'super_admin' && role !== 'admin';
}

/** Button/gate wording for signing the next level: "Sign Foreman signature",
 *  "Sign Section Head signature", "Sign HOD signature and approve". */
export function signActionLabel(rec: SignatureLevelRecord): string {
  const next = nextSignatureLevel(rec);
  if (next === null) return 'Signed';
  return next === 3 ? 'Sign HOD signature and approve' : `Sign ${SIGNATURE_LEVEL_NAMES[next]} signature`;
}

/** Short list note for a partly-signed record: "Foreman signed", then
 *  "Section Head signed"; null when nothing is signed yet. */
export function signatureProgressNote(rec: SignatureLevelRecord): string | null {
  const count = signedLevelCount(rec);
  if (count === 0) return null;
  if (count >= 3) return 'All signatures done';
  return `${SIGNATURE_LEVEL_NAMES[count as SignatureLevel]} signed`;
}

/** Toast wording after a successful signing, from the level just signed. */
export function signedToast(justSigned: SignatureLevel): string {
  if (justSigned === 3) return 'Approved — all three signatures are in.';
  const waiting = SIGNATURE_LEVEL_NAMES[(justSigned + 1) as SignatureLevel];
  return `${SIGNATURE_LEVEL_NAMES[justSigned]} signature signed. Waiting for ${waiting}.`;
}

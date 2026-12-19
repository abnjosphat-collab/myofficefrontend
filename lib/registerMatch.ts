// lib/registerMatch.ts — does a record (leave, overtime, PPE) point at someone on the employee register?
// Records copy the employee's mine number and name when they are saved; the database does not enforce it,
// so older records can hold a number that matches no one. One rule, used by every page that flags them:
//   linked           the record's employee_id is a mine number on the register — or both sides are
//                    deliberately numberless and the name matches (owner, 19 Dec 2026: dummy numbers
//                    removed, so a blank record number is no longer a mismatch)
//   number-differs   the number matches no mine number, but the name (or the register's internal row id) does
//   not-on-register  neither the number nor the name matches anyone

export type RegisterMatch = 'linked' | 'number-differs' | 'not-on-register';

type Person = { id?: string | number; employee_id?: string | null; first_name?: string | null; last_name?: string | null; full_name?: string | null; name?: string | null };
export type RecordRef = { employee_db_id?: number | null; employee_id?: string | null; employee_name?: string | null };

const norm = (s?: string | null) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const nameOf = (p: Person) => norm(p.full_name || p.name || `${p.first_name ?? ''} ${p.last_name ?? ''}`);

export interface RegisterIndex {
  numbers: Set<string>;
  rowIds: Set<string>;
  /** Names of people who HAVE a mine number. */
  names: Set<string>;
  /** Names of people with no mine number yet (numberless on the register). */
  numberlessNames: Set<string>;
}

export function indexRegister(people: readonly Person[]): RegisterIndex {
  const index: RegisterIndex = { numbers: new Set(), rowIds: new Set(), names: new Set(), numberlessNames: new Set() };
  for (const p of people) {
    const n = nameOf(p);
    if (p.employee_id) {
      index.numbers.add(norm(p.employee_id));
      if (n) index.names.add(n);
    } else if (n) {
      index.numberlessNames.add(n);
    }
    if (p.id !== undefined && p.id !== null) index.rowIds.add(String(p.id));
  }
  return index;
}

export function matchToRegister(record: RecordRef, index: RegisterIndex): RegisterMatch {
  if (record.employee_db_id != null) {
    return index.rowIds.has(String(record.employee_db_id)) ? 'linked' : 'not-on-register';
  }
  const number = norm(record.employee_id);
  if (number && index.numbers.has(number)) return 'linked';
  const name = norm(record.employee_name);
  // Both sides numberless and the same person: nothing differs, so the record
  // is linked. A same-named person WITH a number makes it ambiguous instead.
  if (!number && name && index.numberlessNames.has(name) && !index.names.has(name)) return 'linked';
  if ((record.employee_id && index.rowIds.has(String(record.employee_id).trim())) || index.names.has(name) || index.numberlessNames.has(name)) return 'number-differs';
  return 'not-on-register';
}

/** A mine number for display: dotted or blank numbers (never issued one) read as words, never as dots. */
export function formatMineNumber(id?: string | null): string {
  return (id ?? '').replace(/^\.+$/, '').trim() || 'No mine number';
}

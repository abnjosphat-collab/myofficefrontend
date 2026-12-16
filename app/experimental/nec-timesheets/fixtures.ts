// app/experimental/nec-timesheets/fixtures.ts — synthetic NEC roster and period days for the experimental
// timesheet prototype. Generated against the current NEC cycle (13th-12th) so the page always opens mid-period
// with a believable mix: entered days, blanks to fill, a derived leave stretch, module overtime chips, a
// standby run, an absent day and a custom-times day. No live data; names and numbers are invented.
import { necPeriodFor, periodDayIsos } from './calcXnec';

export interface ProtoPerson {
  id: number;
  employeeId: string;
  name: string;
  position: string;
  department: string;
  normalHours: number;
  shiftKind: 'day' | 'night';
}

/** What the source modules already say about a day (read-only in the prototype). */
export interface ProtoDerived {
  leaveLabel?: string;
  holidayPaid?: boolean;
  ot15?: number;
  ot20?: number;
  pending?: boolean;
}

export type ProtoDayKind = 'blank' | 'standard' | 'night' | 'custom' | 'off' | 'absent';

export interface ProtoDay {
  date: string;
  kind: ProtoDayKind;
  start?: string;
  end?: string;
  standby?: boolean;
  notes?: string;
  derived?: ProtoDerived;
}

export const PROTO_PEOPLE: ProtoPerson[] = [
  { id: 1, employeeId: 'C101', name: 'Ann Alpha', position: 'Fitter', department: 'Mechanical', normalHours: 10, shiftKind: 'day' },
  { id: 2, employeeId: 'C102', name: 'Bob Beta', position: 'Winding Engine Driver', department: 'Underground', normalHours: 12, shiftKind: 'night' },
  { id: 3, employeeId: 'C103', name: 'Cy Gamma', position: 'Lamp Room Attendant', department: 'Surface', normalHours: 8, shiftKind: 'day' },
  { id: 4, employeeId: 'C104', name: 'Dairai Moyo', position: 'Boilermaker', department: 'Mechanical', normalHours: 10, shiftKind: 'day' },
  { id: 5, employeeId: 'C105', name: 'Esnath Ncube', position: 'Clerk', department: 'Office', normalHours: 8, shiftKind: 'day' },
  { id: 6, employeeId: 'C106', name: 'Farai Zhou', position: 'Rigger', department: 'Underground', normalHours: 10, shiftKind: 'day' },
];

const blanks = (): ProtoDay[] => periodDayIsos(necPeriodFor().start, necPeriodFor().end).map(date => ({ date, kind: 'blank' as ProtoDayKind }));

const set = (days: ProtoDay[], at: number, patch: Partial<ProtoDay>) => { if (days[at]) days[at] = { ...days[at], ...patch }; };
const span = (days: ProtoDay[], from: number, to: number, patch: Partial<ProtoDay>) => { for (let i = from; i <= to; i += 1) set(days, i, patch); };

/** The starting days per person for the current period. Offsets count from the 13th. */
export function initialDaysByPerson(): Record<number, ProtoDay[]> {
  const ann = blanks();
  span(ann, 0, 4, { kind: 'standard' });
  span(ann, 5, 6, { kind: 'off' });
  span(ann, 7, 9, { kind: 'standard' });
  set(ann, 9, { derived: { ot15: 2, pending: true } });
  set(ann, 10, { kind: 'custom', start: '07:00', end: '12:00', notes: 'Stopped early' });
  span(ann, 11, 12, { kind: 'standard', standby: true });
  set(ann, 13, { kind: 'off' });
  set(ann, 14, { kind: 'absent', notes: 'No show' });
  set(ann, 16, { derived: { leaveLabel: 'Annual leave' } });
  set(ann, 17, { derived: { holidayPaid: true } });
  set(ann, 20, { kind: 'standard' });

  const bob = blanks();
  span(bob, 0, 3, { kind: 'night' });
  span(bob, 4, 5, { kind: 'off' });
  span(bob, 6, 9, { kind: 'night' });
  set(bob, 10, { kind: 'custom', start: '03:00', end: '15:00', notes: 'Early start to cover breakdown' });
  set(bob, 12, { derived: { ot15: 3 } });

  const cy = blanks();
  span(cy, 0, 2, { kind: 'standard' });
  set(cy, 3, { kind: 'off' });

  const dairai = blanks();
  span(dairai, 0, 1, { kind: 'standard' });
  span(dairai, 4, 6, { kind: 'standard' });
  set(dairai, 8, { derived: { leaveLabel: 'Sick leave' } });

  const esnath = blanks();
  span(esnath, 0, 4, { kind: 'standard' });
  span(esnath, 7, 9, { kind: 'standard' });

  const farai = blanks();
  span(farai, 2, 3, { kind: 'standard' });

  return { 1: ann, 2: bob, 3: cy, 4: dairai, 5: esnath, 6: farai };
}

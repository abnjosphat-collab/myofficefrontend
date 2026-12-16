// app/experimental/employees/calcPrototype.test.ts — search by name/number/designation, section and status
// filtering, and sorting (including the long-name and shared-surname fixtures).
import { describe, expect, it } from 'vitest';
import { PROTO_EMPLOYEES } from './fixtures';
import { filterPeople, sortPeople, PROTO_DEFAULT_FILTERS, type ProtoFilters } from './calcPrototype';

const names = (list: readonly { firstName: string; lastName: string }[]) => list.map(p => `${p.firstName} ${p.lastName}`);
const withQuery = (query: string): ProtoFilters => ({ ...PROTO_DEFAULT_FILTERS, query, sections: new Set<string>() });

describe('filterPeople', () => {
  it('defaults to active people only', () => {
    const result = filterPeople(PROTO_EMPLOYEES, PROTO_DEFAULT_FILTERS);
    expect(result).toHaveLength(9);
    expect(result.some(p => p.lastName === 'Moyo')).toBe(false);
  });
  it('finds people by name, mine number and designation alike', () => {
    expect(names(filterPeople(PROTO_EMPLOYEES, withQuery('sibanda')))).toEqual(['Rutendo Sibanda', 'Tendai Sibanda']);
    expect(names(filterPeople(PROTO_EMPLOYEES, withQuery('c101')))).toEqual(['Rutendo Sibanda']);
    expect(names(filterPeople(PROTO_EMPLOYEES, withQuery('crane')))).toEqual(['Rutendo Sibanda']);
    expect(names(filterPeople(PROTO_EMPLOYEES, withQuery('  TAKUDZWA ')))).toEqual(['Takudzwa Christopher Mavoura-Chikafu']);
  });
  it('narrows by section set and status slice', () => {
    const mechanical = filterPeople(PROTO_EMPLOYEES, { query: '', sections: new Set(['Mechanical']), status: 'active' });
    expect(names(mechanical)).toEqual(['Ann Alpha', 'Rutendo Sibanda', 'Tendai Sibanda']);
    expect(names(filterPeople(PROTO_EMPLOYEES, { query: '', sections: new Set(), status: 'archived' }))).toEqual(['Rudo Moyo']);
    expect(filterPeople(PROTO_EMPLOYEES, { query: '', sections: new Set(), status: 'all' })).toHaveLength(10);
  });
  it('combines controls and reads empty when nothing matches', () => {
    expect(filterPeople(PROTO_EMPLOYEES, { query: 'sibanda', sections: new Set(['Electrical']), status: 'all' })).toEqual([]);
    expect(filterPeople(PROTO_EMPLOYEES, withQuery('zzzz'))).toEqual([]);
  });
});

describe('sortPeople', () => {
  it('sorts by surname, mine number and section in both directions without mutating the input', () => {
    const input = [...PROTO_EMPLOYEES];
    const byName = sortPeople(input, 'name', 'asc');
    expect(byName[0].lastName).toBe('Alpha');
    expect(sortPeople(input, 'name', 'desc')[0].lastName).toBe('Zvobgo');
    expect(sortPeople(input, 'number', 'asc')[0].employeeId).toBe('C019');
    expect(sortPeople(input, 'number', 'desc')[0].employeeId).toBe('C500');
    expect(sortPeople(input, 'section', 'asc')[0].section).toBe('Electrical');
    expect(input[0].lastName).toBe('Alpha');
    expect(byName).not.toBe(input);
  });
});

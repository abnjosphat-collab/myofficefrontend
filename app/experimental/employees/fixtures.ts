// app/experimental/employees/fixtures.ts — synthetic people for the experimental Employees register prototype.
// Deliberately ordinary register shapes (including the awkward ones: a long name, a blank phone, two people
// sharing a surname, an archived record) so search, filter and sort can be judged honestly. No live data.
export interface ProtoEmployee {
  id: number;
  employeeId: string;
  firstName: string;
  lastName: string;
  designation: string;
  section: string;
  department: string;
  phone: string;
  email: string;
  supervisor: string;
  status: 'active' | 'archived';
  employmentType: string;
  classKind: string;
  started: string;
}

export const PROTO_EMPLOYEES: ProtoEmployee[] = [
  { id: 1, employeeId: 'C100', firstName: 'Ann', lastName: 'Alpha', designation: 'Fitter', section: 'Mechanical', department: 'Engineering', phone: '+263 77 111 1111', email: 'ann.alpha@example.test', supervisor: 'Sam Supervisor', status: 'active', employmentType: 'NEC', classKind: 'Permanent', started: '2020-03-01' },
  { id: 2, employeeId: 'C200', firstName: 'Bob', lastName: 'Beta', designation: 'Electrician', section: 'Electrical', department: 'Engineering', phone: '+263 71 222 2222', email: 'bob.beta@example.test', supervisor: 'Sam Supervisor', status: 'active', employmentType: 'Salaried', classKind: 'Contract', started: '2021-06-15' },
  { id: 3, employeeId: 'C101', firstName: 'Rutendo', lastName: 'Sibanda', designation: 'Crane Operator', section: 'Mechanical', department: 'Engineering', phone: '+263 78 333 3333', email: 'rutendo.sibanda@example.test', supervisor: 'Pat Foreman', status: 'active', employmentType: 'NEC', classKind: 'Permanent', started: '2019-01-20' },
  { id: 4, employeeId: 'C245', firstName: 'Tendai', lastName: 'Sibanda', designation: 'Boilermaker', section: 'Mechanical', department: 'Engineering', phone: '', email: '', supervisor: 'Pat Foreman', status: 'active', employmentType: 'NEC', classKind: 'Permanent', started: '2022-11-03' },
  { id: 5, employeeId: 'C087', firstName: 'Takudzwa Christopher', lastName: 'Mavoura-Chikafu', designation: 'Winding Engine Driver', section: 'Underground', department: 'Mining', phone: '+263 77 444 4444', email: 'takudzwa.mavoura@example.test', supervisor: 'Ireen Captain', status: 'active', employmentType: 'NEC', classKind: 'Permanent', started: '2018-05-27' },
  { id: 6, employeeId: 'C310', firstName: 'Farai', lastName: 'Chikafu', designation: 'Storekeeper', section: 'Stores', department: 'Engineering', phone: '+263 71 555 5555', email: 'farai.chikafu@example.test', supervisor: 'Munashe Stores', status: 'active', employmentType: 'Salaried', classKind: 'Permanent', started: '2023-02-14' },
  { id: 7, employeeId: 'C052', firstName: 'Nyasha', lastName: 'Dube', designation: 'Light Vehicle Driver', section: 'Surface', department: 'Mining', phone: '+263 78 666 6666', email: 'nyasha.dube@example.test', supervisor: 'Ireen Captain', status: 'active', employmentType: 'NEC', classKind: 'Contract', started: '2024-08-08' },
  { id: 8, employeeId: 'C418', firstName: 'Ivan', lastName: 'Ngwenya', designation: 'Auto Electrician', section: 'Electrical', department: 'Engineering', phone: '+263 77 777 7777', email: 'ivan.ngwenya@example.test', supervisor: 'Sam Supervisor', status: 'active', employmentType: 'NEC', classKind: 'Permanent', started: '2020-12-01' },
  { id: 9, employeeId: 'C019', firstName: 'Rudo', lastName: 'Moyo', designation: 'Hoist Driver', section: 'Underground', department: 'Mining', phone: '+263 71 888 8888', email: 'rudo.moyo@example.test', supervisor: 'Ireen Captain', status: 'archived', employmentType: 'NEC', classKind: 'Permanent', started: '2015-04-19' },
  { id: 10, employeeId: 'C500', firstName: 'Kuda', lastName: 'Zvobgo', designation: 'Clerk', section: 'Office', department: 'Engineering', phone: '+263 78 999 9999', email: 'kuda.zvobgo@example.test', supervisor: 'Munashe Stores', status: 'active', employmentType: 'Salaried', classKind: 'Permanent', started: '2025-09-29' },
];

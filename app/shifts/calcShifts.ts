// app/shifts/calcShifts.ts — re-export shim (F-3): the shared pure logic now lives
// in lib/calcShifts.ts so artisan/NEC timesheets import it from lib. Existing
// shifts callers keep this import path and behaviour.
export * from '@/lib/calcShifts';

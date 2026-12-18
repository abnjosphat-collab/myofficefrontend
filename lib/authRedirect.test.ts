// lib/authRedirect.test.ts — the ?next= guard every sign-in surface shares:
// same-app paths pass, open-redirect shapes fall back to home.
import { describe, expect, it } from 'vitest';
import { safeNextPath } from './authRedirect';

describe('safeNextPath', () => {
  it('passes ordinary same-app paths through', () => {
    expect(safeNextPath('/')).toBe('/');
    expect(safeNextPath('/maintenance')).toBe('/maintenance');
    expect(safeNextPath('/overtime?month=2026-12')).toBe('/overtime?month=2026-12');
    expect(safeNextPath('/ppe#issue-log')).toBe('/ppe#issue-log');
    expect(safeNextPath('/auth/set-password?next=/ppe')).toBe('/auth/set-password?next=/ppe');
  });

  it('rejects full URLs and protocol-relative hosts', () => {
    expect(safeNextPath('https://evil.example/phish')).toBe('/');
    expect(safeNextPath('//evil.example/phish')).toBe('/');
    expect(safeNextPath('/\\evil.example')).toBe('/');
    expect(safeNextPath('\\\\evil.example')).toBe('/');
  });

  it('rejects non-paths and smuggled whitespace or controls', () => {
    expect(safeNextPath(null)).toBe('/');
    expect(safeNextPath(undefined)).toBe('/');
    expect(safeNextPath('')).toBe('/');
    expect(safeNextPath('maintenance')).toBe('/');
    expect(safeNextPath('javascript:alert(1)')).toBe('/');
    expect(safeNextPath('/path with space')).toBe('/');
    expect(safeNextPath('/path\n/injected')).toBe('/');
    expect(safeNextPath('/path\\backslash')).toBe('/');
  });
});

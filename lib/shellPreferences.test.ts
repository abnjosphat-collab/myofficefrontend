// lib/shellPreferences.test.ts — account shell-preferences validation and
// first-sync planning (apply server / upload local / dirty-wins).
import { describe, expect, it } from 'vitest';
import { parseShellPreferences, planInitialSync, type ShellPreferences } from './shellPreferences';

describe('parseShellPreferences', () => {
  it('keeps a valid blob intact', () => {
    expect(parseShellPreferences({
      favorites: ['/ppe', '/overtime'],
      quickActions: ['/leaves'],
      dismissedAuto: ['/tools'],
      dismissedBuiltin: ['qa-home'],
      sidebarCollapsed: true,
    })).toEqual({
      favorites: ['/ppe', '/overtime'],
      quickActions: ['/leaves'],
      dismissedAuto: ['/tools'],
      dismissedBuiltin: ['qa-home'],
      sidebarCollapsed: true,
    });
  });

  it('returns null for absent or unrecognizable values', () => {
    expect(parseShellPreferences(null)).toBeNull();
    expect(parseShellPreferences(undefined)).toBeNull();
    expect(parseShellPreferences({})).toBeNull();
    expect(parseShellPreferences('favorites')).toBeNull();
    expect(parseShellPreferences([['/ppe']])).toBeNull();
    expect(parseShellPreferences({ unrelated: 1 })).toBeNull();
  });

  it('drops wrong-typed entries and dedupes lists', () => {
    expect(parseShellPreferences({
      favorites: ['/ppe', 42, '/ppe', null, '/leaves'],
      sidebarCollapsed: 'yes',
      quickActions: '/not-a-list',
    })).toEqual({ favorites: ['/ppe', '/leaves'] });
  });

  it('keeps an explicitly empty list (a reset must be able to sync)', () => {
    expect(parseShellPreferences({ favorites: [] })).toEqual({ favorites: [] });
  });

  it('keeps valid device slices (appearance, view, motion, sound)', () => {
    expect(parseShellPreferences({
      appearance: { version: 1, font: 'manrope', fontSize: 115, guidance: false, theme: 'mono', darkness: 'dark' },
      defaultView: 'list',
      motion: 'reduce',
      sound: { muted: true, voice: 'marimba' },
    })).toEqual({
      appearance: { version: 1, font: 'manrope', fontSize: 115, guidance: false, theme: 'mono', darkness: 'dark' },
      defaultView: 'list',
      motion: 'reduce',
      sound: { muted: true, voice: 'marimba' },
    });
  });

  it('keeps valid input histories and shift presets, dropping malformed entries', () => {
    expect(parseShellPreferences({
      inputHistories: {
        overtime_reason: [
          { value: 'Crusher breakdown', count: 4, lastUsed: 100 },
          { value: '', count: 1, lastUsed: 1 },
          { value: 'Too many counts', count: 'many', lastUsed: 1 },
          'not-an-entry',
        ],
        broken: 'nope',
      },
      shiftPresets: [
        { start: '7:00', end: '17:00', useCount: 3, lastUsedAt: 50, userAdded: false },
        { start: '07:00', end: '07:00', useCount: 1, lastUsedAt: 1 },
        { start: '18:00', end: '04:00', useCount: 1, lastUsedAt: 9, userAdded: true, label: 'Late check' },
      ],
    })).toEqual({
      inputHistories: { overtime_reason: [{ value: 'Crusher breakdown', count: 4, lastUsed: 100 }] },
      shiftPresets: [
        { start: '07:00', end: '17:00', useCount: 3, lastUsedAt: 50, userAdded: false },
        { start: '18:00', end: '04:00', useCount: 1, lastUsedAt: 9, userAdded: true, label: 'Late check' },
      ],
    });
  });

  it('drops invalid device slices and keeps the valid remainder', () => {
    expect(parseShellPreferences({
      appearance: { version: 9, font: 'comic-sans' },
      defaultView: 'mosaic',
      motion: 'sometimes',
      sound: { muted: 'yes', voice: 'airhorn' },
      favorites: ['/ppe'],
    })).toEqual({ favorites: ['/ppe'] });
    expect(parseShellPreferences({ sound: { voice: 'chime' } })).toEqual({ sound: { voice: 'chime' } });
  });
});

describe('planInitialSync', () => {
  const local: ShellPreferences = { favorites: ['/ppe'], sidebarCollapsed: false };

  it('applies the account copy when the account holds preferences', () => {
    const plan = planInitialSync({ favorites: ['/leaves'] }, local, false);
    expect(plan).toEqual({ kind: 'apply', preferences: { favorites: ['/leaves'] } });
  });

  it('uploads this browser copy when the account holds none yet', () => {
    expect(planInitialSync(null, local, false)).toEqual({ kind: 'upload', preferences: local });
    expect(planInitialSync({}, local, false)).toEqual({ kind: 'upload', preferences: local });
  });

  it('uploads this browser copy when the person already changed a preference (dirty wins)', () => {
    const plan = planInitialSync({ favorites: ['/leaves'] }, local, true);
    expect(plan).toEqual({ kind: 'upload', preferences: local });
  });
});

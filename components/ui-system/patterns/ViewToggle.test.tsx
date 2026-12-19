// ViewToggle's useViewPreference: a module's own stored choice always wins;
// with nothing stored and no explicit fallback, the Settings "Default view"
// (lib/prefs oz_defaultView) seeds the first visit — grid → first option,
// list → second. An explicit fallback beats the setting.
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useViewPreference, VIEW_CARDS_TABLE, VIEW_GRID_LIST } from './ViewToggle';
import { setDefaultView } from '@/lib/prefs';

beforeEach(() => {
  window.localStorage.removeItem('oz_defaultView');
  window.localStorage.removeItem('myoffice_view_probe');
  window.localStorage.removeItem('myoffice_view_probe2');
});

describe('useViewPreference default-view seeding', () => {
  it('seeds the second option when the setting is List and nothing is stored', async () => {
    setDefaultView('list');
    const { result } = renderHook(() => useViewPreference('probe', VIEW_CARDS_TABLE));
    await waitFor(() => expect(result.current[0]).toBe('table'));
  });

  it('seeds the first option when the setting is Cards (the default)', async () => {
    const { result } = renderHook(() => useViewPreference('probe', VIEW_GRID_LIST));
    await waitFor(() => expect(result.current[2]).toBe(true));
    expect(result.current[0]).toBe('grid');
  });

  it('a stored module choice wins over the setting', async () => {
    setDefaultView('list');
    window.localStorage.setItem('myoffice_view_probe', JSON.stringify('cards'));
    const { result } = renderHook(() => useViewPreference('probe', VIEW_CARDS_TABLE));
    await waitFor(() => expect(result.current[2]).toBe(true));
    expect(result.current[0]).toBe('cards');
  });

  it('an explicit fallback wins over the setting', async () => {
    setDefaultView('list');
    const { result } = renderHook(() => useViewPreference('probe2', VIEW_CARDS_TABLE, 'cards'));
    await waitFor(() => expect(result.current[2]).toBe(true));
    expect(result.current[0]).toBe('cards');
  });
});

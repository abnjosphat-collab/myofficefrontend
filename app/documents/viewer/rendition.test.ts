// app/documents/viewer/rendition.test.ts — the rendition endpoint shape: every state,
// the old-backend absence, and the labels the viewer shows.
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: () => getSession() } },
}));

import {
  RENDITION_LABEL, fetchRendition, isRenditionEndpointMissing, isTerminalRendition,
  renditionUrl, useRendition,
} from './rendition';

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => handler(String(url), init));
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('renditionUrl', () => {
  it('addresses one file and encodes the id', () => {
    expect(renditionUrl('a/b c')).toBe('/api/documents/a%2Fb%20c/rendition');
  });
});

describe('isRenditionEndpointMissing', () => {
  it('treats a missing route as an old backend, not a failure', () => {
    expect([404, 405, 501].every(isRenditionEndpointMissing)).toBe(true);
  });

  it('leaves real answers alone', () => {
    expect([200, 400, 401, 403, 500].some(isRenditionEndpointMissing)).toBe(false);
  });
});

describe('fetchRendition', () => {
  beforeEach(() => {
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session: null } });
  });

  it.each(['queued', 'preparing', 'ready', 'unsupported', 'password', 'failed'] as const)('reads the %s state', async state => {
    stubFetch(() => json({ status: state }));
    await expect(fetchRendition('d1')).resolves.toEqual({ present: true, state, detail: undefined });
  });

  it('reads the alternate `state` key', async () => {
    stubFetch(() => json({ state: 'preparing' }));
    await expect(fetchRendition('d1')).resolves.toMatchObject({ present: true, state: 'preparing' });
  });

  it('keeps the server detail beside the state', async () => {
    stubFetch(() => json({ status: 'failed', detail: 'converter crashed' }));
    await expect(fetchRendition('d1')).resolves.toEqual({ present: true, state: 'failed', detail: 'converter crashed' });
  });

  it('reads an unknown state as failed with the server words attached', async () => {
    stubFetch(() => json({ status: 'mystery' }));
    const info = await fetchRendition('d1');
    expect(info).toEqual({ present: true, state: 'failed', detail: 'The server answered “mystery”.' });
  });

  it('treats the old backend as absent and keeps the manual-copy behavior', async () => {
    stubFetch(() => new Response('no such route', { status: 404 }));
    await expect(fetchRendition('d1')).resolves.toEqual({ present: false });
  });

  it('throws on a real failure so the caller decides', async () => {
    stubFetch(() => new Response('denied', { status: 403 }));
    await expect(fetchRendition('d1')).rejects.toThrow('the server said 403');
  });
});

describe('isTerminalRendition', () => {
  it('keeps polling only while queued or preparing', () => {
    expect(isTerminalRendition('queued')).toBe(false);
    expect(isTerminalRendition('preparing')).toBe(false);
    expect((['ready', 'unsupported', 'password', 'failed'] as const).every(isTerminalRendition)).toBe(true);
  });
});

describe('RENDITION_LABEL', () => {
  it('names every state the viewer can show', () => {
    expect(Object.keys(RENDITION_LABEL).sort()).toEqual(['failed', 'password', 'preparing', 'queued', 'ready', 'unsupported']);
    expect(Object.values(RENDITION_LABEL).every(v => v.length > 0)).toBe(true);
  });
});

describe('useRendition', () => {
  beforeEach(() => {
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session: null } });
  });

  it('polls a transient state until it turns terminal, then stops asking', async () => {
    const calls: string[] = [];
    stubFetch(url => {
      calls.push(url);
      return json({ status: calls.length < 3 ? 'preparing' : 'ready' });
    });
    const { result } = renderHook(() => useRendition('d1', true, 5));
    await waitFor(() => expect(result.current.info?.state).toBe('ready'));
    const settled = calls.length;
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(calls.length).toBe(settled);
  });

  it('shows nothing on an old backend', async () => {
    stubFetch(() => new Response('no such route', { status: 404 }));
    const { result } = renderHook(() => useRendition('d1', true, 5));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.info).toBeNull();
  });

  it('stays idle without a document', async () => {
    const calls: string[] = [];
    stubFetch(url => { calls.push(url); return json({ status: 'ready' }); });
    const { result } = renderHook(() => useRendition(null, true, 5));
    expect(result.current).toEqual({ info: null, loading: false });
    await new Promise(resolve => setTimeout(resolve, 15));
    expect(calls).toHaveLength(0);
  });
});

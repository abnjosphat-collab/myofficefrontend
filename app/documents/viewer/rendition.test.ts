// app/documents/viewer/rendition.test.ts — the rendition contract: the server renders synchronously on POST and
// answers {state, rendition_url}; an old backend without the endpoint reads as absent, never as a failure.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: () => getSession() } },
}));

import { RENDITION_LABEL, isRenditionEndpointMissing, renditionUrl, requestRendition } from './rendition';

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

describe('requestRendition', () => {
  beforeEach(() => {
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session: null } });
  });

  it('asks by POST (the server renders on the ask, synchronously)', async () => {
    let method: string | undefined;
    stubFetch((_url, init) => { method = init?.method; return json({ state: 'unsupported' }); });
    await requestRendition('d1');
    expect(method).toBe('POST');
  });

  it('reads a ready rendition with its PDF address', async () => {
    stubFetch(() => json({ state: 'ready', rendition_url: 'https://files.test/r.pdf', rendition_size: 42 }));
    await expect(requestRendition('d1')).resolves.toEqual({ present: true, state: 'ready', url: 'https://files.test/r.pdf', detail: undefined });
  });

  it.each(['unsupported', 'failed'] as const)('reads the %s state', async state => {
    stubFetch(() => json({ state, detail: 'server words' }));
    await expect(requestRendition('d1')).resolves.toEqual({ present: true, state, url: undefined, detail: 'server words' });
  });

  it('reads the backend password_required state as password', async () => {
    stubFetch(() => json({ state: 'password_required' }));
    await expect(requestRendition('d1')).resolves.toMatchObject({ present: true, state: 'password' });
  });

  it('reads an unknown state as failed in a shape this page does not read', async () => {
    stubFetch(() => json({ state: 'mystery' }));
    await expect(requestRendition('d1')).resolves.toEqual({ present: true, state: 'failed', url: undefined, detail: 'The server answered in a shape this page does not read.' });
  });

  it('treats the old backend as absent and keeps the manual-copy behavior', async () => {
    stubFetch(() => new Response('no such route', { status: 405 }));
    await expect(requestRendition('d1')).resolves.toEqual({ present: false });
  });

  it('throws on a real failure so the caller decides', async () => {
    stubFetch(() => new Response('denied', { status: 403 }));
    await expect(requestRendition('d1')).rejects.toThrow('the server said 403');
  });
});

describe('RENDITION_LABEL', () => {
  it('names every state the viewer can show', () => {
    expect(Object.keys(RENDITION_LABEL).sort()).toEqual(['failed', 'password', 'ready', 'unsupported']);
    expect(Object.values(RENDITION_LABEL).every(v => v.length > 0)).toBe(true);
  });
});

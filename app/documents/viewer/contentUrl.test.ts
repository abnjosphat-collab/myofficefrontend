// app/documents/viewer/contentUrl.test.ts — the viewer's content endpoint: address building and the old-backend fallback.
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Control what supabase.auth.getSession() returns per-test (same pattern as lib/api.test.ts).
const getSession = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: () => getSession() } },
}));

import { contentUrl, fetchContent, isContentEndpointMissing, useContentSrc } from './contentUrl';

const LEGACY = 'https://files.test/d1';

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => handler(String(url), init));
}

describe('contentUrl', () => {
  it('builds the bare endpoint address for the current file', () => {
    expect(contentUrl('d1')).toBe('/api/documents/d1/content');
  });

  it('asks for one saved version when given', () => {
    expect(contentUrl('d1', { version: 'v9' })).toBe('/api/documents/d1/content?version=v9');
  });

  it('asks for a download when asked', () => {
    expect(contentUrl('d1', { disposition: 'attachment' })).toBe('/api/documents/d1/content?disposition=attachment');
  });

  it('sends both, and encodes ids that are not address-safe', () => {
    expect(contentUrl('a/b c', { version: 'v 1', disposition: 'inline' })).toBe('/api/documents/a%2Fb%20c/content?version=v+1&disposition=inline');
  });
});

describe('isContentEndpointMissing', () => {
  it('treats a missing route as an old backend, not a failure', () => {
    expect([404, 405, 501].every(isContentEndpointMissing)).toBe(true);
  });

  it('leaves real answers alone', () => {
    expect([200, 302, 400, 401, 403, 500].some(isContentEndpointMissing)).toBe(false);
  });
});

describe('fetchContent', () => {
  beforeEach(() => getSession.mockReset());

  it('reads through the endpoint with the user token', async () => {
    const token = 'tok';
    getSession.mockResolvedValue({ data: { session: { access_token: token } } });
    let seen: { url: string; init?: RequestInit } | null = null;
    stubFetch((url, init) => { seen = { url, init }; return new Response('bytes', { status: 200 }); });
    const res = await fetchContent({ id: 'd1', url: LEGACY });
    expect(getSession).toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(seen!.url).toContain('/api/documents/d1/content');
    expect(new Headers(seen!.init?.headers).get('Authorization')).toBe('Bearer' + ' ' + token);
  });

  it('falls back to the stored link when the backend has no endpoint', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    const calls: string[] = [];
    stubFetch(url => {
      calls.push(url);
      return url.includes('/content') ? new Response('no such route', { status: 404 }) : new Response('legacy-bytes', { status: 200 });
    });
    const res = await fetchContent({ id: 'd1', url: LEGACY });
    expect(await res.text()).toBe('legacy-bytes');
    expect(calls).toEqual([expect.stringContaining('/api/documents/d1/content'), LEGACY]);
  });

  it('falls back when the endpoint itself cannot be reached', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    stubFetch(url => {
      if (url.includes('/content')) throw new TypeError('fetch failed');
      return new Response('legacy-bytes', { status: 200 });
    });
    expect(await (await fetchContent({ id: 'd1', url: LEGACY })).text()).toBe('legacy-bytes');
  });

  it('never falls back for an explicitly asked version: unknown version is a real error', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    const calls: string[] = [];
    stubFetch(url => { calls.push(url); return new Response('unknown version', { status: 404 }); });
    const res = await fetchContent({ id: 'd1', url: LEGACY, version: 'gone' });
    expect(res.status).toBe(404);
    expect(calls).toHaveLength(1);
  });

  it('passes a real endpoint failure through', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    stubFetch(() => new Response('denied', { status: 403 }));
    expect((await fetchContent({ id: 'd1', url: LEGACY })).status).toBe(403);
  });

  it('falls back when the endpoint answers 200 JSON without redirecting', async () => {
    // Mocks (and some proxies) answer unmocked paths with 200 JSON instead of the file.
    getSession.mockResolvedValue({ data: { session: null } });
    const calls: string[] = [];
    const placeholder = {
      ok: true, status: 200, url: `http://localhost${contentUrl('d1')}`,
      headers: new Headers({ 'content-type': 'application/json' }),
    } as unknown as Response;
    stubFetch(url => {
      calls.push(url);
      return url.includes('/content') ? placeholder : new Response('legacy-bytes', { status: 200 });
    });
    const res = await fetchContent({ id: 'd1', url: LEGACY });
    expect(await res.text()).toBe('legacy-bytes');
    expect(calls).toEqual([expect.stringContaining('/api/documents/d1/content'), LEGACY]);
  });

  it('keeps a 200 JSON answer that arrived through a redirect', async () => {
    // A genuine .json document served by the new backend redirects to a signed address first.
    getSession.mockResolvedValue({ data: { session: null } });
    const calls: string[] = [];
    const redirected = {
      ok: true, status: 200, url: 'https://storage.test/signed?token=x',
      headers: new Headers({ 'content-type': 'application/json' }),
      text: () => Promise.resolve('{"real":"document"}'),
    } as unknown as Response;
    stubFetch(url => { calls.push(url); return redirected; });
    const res = await fetchContent({ id: 'd1', url: LEGACY });
    expect(await res.text()).toBe('{"real":"document"}');
    expect(calls).toHaveLength(1);
  });

  it('never falls back on JSON for an explicitly asked version', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    const placeholder = {
      ok: true, status: 200, url: `http://localhost${contentUrl('d1', { version: 'gone' })}`,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: () => Promise.resolve('[]'),
    } as unknown as Response;
    const calls: string[] = [];
    stubFetch(url => { calls.push(url); return placeholder; });
    const res = await fetchContent({ id: 'd1', url: LEGACY, version: 'gone' });
    expect(await res.text()).toBe('[]');
    expect(calls).toHaveLength(1);
  });
});

describe('useContentSrc', () => {
  const realCreate = URL.createObjectURL;
  const realRevoke = URL.revokeObjectURL;
  const created = vi.fn(() => 'blob:preview');
  const revoked = vi.fn();

  beforeEach(() => {
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session: null } });
    created.mockClear();
    revoked.mockClear();
    URL.createObjectURL = created as typeof URL.createObjectURL;
    URL.revokeObjectURL = revoked as typeof URL.revokeObjectURL;
  });

  afterEach(() => {
    URL.createObjectURL = realCreate;
    URL.revokeObjectURL = realRevoke;
  });

  it('shows the endpoint bytes from memory on the new backend', async () => {
    stubFetch(url => new Response(new Blob([url.includes('/content') ? 'endpoint-bytes' : 'legacy']), { status: 200 }));
    const { result, unmount } = renderHook(() => useContentSrc({ id: 'd1', url: LEGACY }));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe('blob:preview'));
    expect(created).toHaveBeenCalledTimes(1);
    unmount();
    expect(revoked).toHaveBeenCalledWith('blob:preview');
  });

  it('shows the stored link bytes on an old backend', async () => {
    stubFetch(url => (url.includes('/content') ? new Response('no such route', { status: 404 }) : new Response(new Blob(['legacy']), { status: 200 })));
    const { result } = renderHook(() => useContentSrc({ id: 'd1', url: LEGACY }));
    await waitFor(() => expect(result.current).toBe('blob:preview'));
    expect(created).toHaveBeenCalledTimes(1);
  });

  it('hands back the stored link itself when nothing can be read', async () => {
    stubFetch(() => new Response('gone', { status: 404 }));
    const { result } = renderHook(() => useContentSrc({ id: 'd1', url: LEGACY }));
    await waitFor(() => expect(result.current).toBe(LEGACY));
    expect(created).not.toHaveBeenCalled();
  });
});

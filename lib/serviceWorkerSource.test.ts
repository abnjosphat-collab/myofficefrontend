// Evaluates the generated service worker in a sandbox with fake globals and asserts its policy: what it never
// touches, the only thing it caches, and that it never activates itself.
import { describe, expect, it, vi } from 'vitest';
import vm from 'node:vm';
import { buildServiceWorkerSource } from './serviceWorkerSource';

type Handler = (event: Record<string, unknown>) => void;

function load(buildId = 'build-1') {
  const handlers: Record<string, Handler> = {};
  const cachePut = vi.fn();
  const cacheDelete = vi.fn().mockResolvedValue(true);
  const skipWaiting = vi.fn();
  const claim = vi.fn().mockResolvedValue(undefined);
  const fetchMock = vi.fn();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const matchAll = vi.fn().mockResolvedValue([]);
  const sandbox: Record<string, unknown> = {
    self: {
      addEventListener: (type: string, handler: Handler) => { handlers[type] = handler; },
      skipWaiting, clients: { claim, matchAll, openWindow }, location: { origin: 'https://app.test' },
      registration: { showNotification },
    },
    caches: {
      keys: () => Promise.resolve(['myoffice-shell-v2', 'myoffice-icons-v3', 'other']),
      delete: cacheDelete,
      open: () => Promise.resolve({ put: cachePut }),
      match: () => Promise.resolve(undefined),
    },
    fetch: fetchMock,
    URL, Response, JSON, Promise,
  };
  vm.runInNewContext(buildServiceWorkerSource(buildId), sandbox);
  return { handlers, cachePut, cacheDelete, skipWaiting, claim, fetchMock, showNotification, openWindow, matchAll };
}

const fetchEvent = (url: string, over: Record<string, unknown> = {}) => {
  const respondWith = vi.fn();
  return { event: { request: { url, method: 'GET', mode: 'cors', ...over }, respondWith }, respondWith };
};

describe('service worker source', () => {
  it('stamps the build id so every deployment is a different file', () => {
    expect(buildServiceWorkerSource('abc123')).toContain('Build: abc123');
    expect(buildServiceWorkerSource('abc123')).not.toBe(buildServiceWorkerSource('def456'));
  });

  it('sanitises the build id so it cannot inject code', () => {
    const source = buildServiceWorkerSource('x";self.evil();//');
    expect(source).not.toContain('self.evil()');
    expect(source).toContain('const BUILD_ID = "xself.evil";'); // only the safe characters remain, inside a string literal
  });

  it('does not activate itself on install and only skips waiting on an explicit message', () => {
    const { handlers, skipWaiting } = load();
    handlers.install({});
    expect(skipWaiting).not.toHaveBeenCalled();
    handlers.message({ data: { type: 'SOMETHING_ELSE' } });
    expect(skipWaiting).not.toHaveBeenCalled();
    handlers.message({ data: { type: 'SKIP_WAITING' } });
    expect(skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('on activation removes caches from older versions, keeps the icon cache and claims clients', async () => {
    const { handlers, cacheDelete, claim } = load();
    let pending: Promise<unknown> = Promise.resolve();
    handlers.activate({ waitUntil: (p: Promise<unknown>) => { pending = p; } });
    await pending;
    expect(cacheDelete).toHaveBeenCalledWith('myoffice-shell-v2');
    expect(cacheDelete).toHaveBeenCalledWith('other');
    expect(cacheDelete).not.toHaveBeenCalledWith('myoffice-icons-v3');
    expect(claim).toHaveBeenCalled();
  });

  it.each([
    ['a page navigation', 'https://app.test/contractors', { mode: 'navigate' }],
    ['the home document', 'https://app.test/', { mode: 'navigate' }],
    ['an API read', 'https://app.test/api/employees', {}],
    ['an API write', 'https://app.test/api/employees', { method: 'POST' }],
    ['a Supabase call', 'https://project.supabase.co/rest/v1/user_profiles', {}],
    ['a Next.js build asset', 'https://app.test/_next/static/chunks/main.js', {}],
    ['the manifest', 'https://app.test/manifest.json', {}],
    ['a cross-origin icon', 'https://cdn.test/icons/icon-192.png', {}],
  ])('never intercepts %s', (_label, url, over) => {
    const { handlers } = load();
    const { event, respondWith } = fetchEvent(url, over);
    handlers.fetch(event);
    expect(respondWith).not.toHaveBeenCalled();
  });

  it('serves a same-origin icon network-first, caching the fresh copy', async () => {
    const { handlers, fetchMock, cachePut } = load();
    fetchMock.mockResolvedValue(new Response('png', { status: 200 }));
    const { event, respondWith } = fetchEvent('https://app.test/icons/icon-192.png');
    handlers.fetch(event);
    expect(respondWith).toHaveBeenCalledTimes(1);
    await respondWith.mock.calls[0][0];
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalled();
    expect(cachePut).toHaveBeenCalled();
  });

  it('shows a notification from a push payload, with safe defaults', async () => {
    const { handlers, showNotification } = load();
    let pending: Promise<unknown> = Promise.resolve();
    handlers.push({
      data: { json: () => ({ title: 'Task reminder', body: 'Check winder', url: '/tasks-events', tag: 'reminder-9' }) },
      waitUntil: (p: Promise<unknown>) => { pending = p; },
    });
    await pending;
    expect(showNotification).toHaveBeenCalledWith('Task reminder', expect.objectContaining({
      body: 'Check winder', tag: 'reminder-9', data: { url: '/tasks-events' },
    }));
  });

  it('still shows the generic reminder for a malformed push payload', async () => {
    const { handlers, showNotification } = load();
    let pending: Promise<unknown> = Promise.resolve();
    handlers.push({
      data: { json: () => { throw new Error('not json'); } },
      waitUntil: (p: Promise<unknown>) => { pending = p; },
    });
    await pending;
    expect(showNotification).toHaveBeenCalledWith('MyOffice reminder', expect.objectContaining({ body: 'A task reminder is due.' }));
  });

  it('opens the payload path on notification click when no tab is open', async () => {
    const { handlers, openWindow, matchAll } = load();
    matchAll.mockResolvedValue([]);
    const close = vi.fn();
    let pending: Promise<unknown> = Promise.resolve();
    handlers.notificationclick({
      notification: { close, data: { url: '/tasks-events' } },
      waitUntil: (p: Promise<unknown>) => { pending = p; },
    });
    await pending;
    expect(close).toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith('/tasks-events');
  });

  it('falls back to the cache for an icon only when the network fails', async () => {
    const { handlers, fetchMock } = load();
    fetchMock.mockRejectedValue(new Error('offline'));
    const { event, respondWith } = fetchEvent('https://app.test/icons/icon-192.png');
    handlers.fetch(event);
    const response = await respondWith.mock.calls[0][0];
    expect(response.type).toBe('error');
  });
});

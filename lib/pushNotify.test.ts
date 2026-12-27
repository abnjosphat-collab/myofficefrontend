// lib/pushNotify.test.ts — the device-side push subscription flow: permission
// first (only from the Settings toggle gesture), the server's VAPID public
// key, subscribe + register with the API, and a clean unsubscribe.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const post = vi.fn();
const del = vi.fn();
vi.mock('@/lib/apiClient', () => ({
  api: {
    get: (...args: unknown[]) => get(...args),
    post: (...args: unknown[]) => post(...args),
    delete: (...args: unknown[]) => del(...args),
  },
}));

import { disablePush, enablePush, getPushState } from './pushNotify';

const requestPermission = vi.fn();
const subscribe = vi.fn();
const unsubscribe = vi.fn().mockResolvedValue(true);
const subscription = {
  endpoint: 'https://push.example/abc',
  toJSON: () => ({ keys: { p256dh: 'p256', auth: 'authkey' } }),
  unsubscribe,
};
const registration = {
  pushManager: {
    subscribe,
    getSubscription: vi.fn().mockResolvedValue(subscription),
  },
};

function stubBrowser(permission: NotificationPermission) {
  vi.stubGlobal('Notification', { permission, requestPermission });
  Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true });
  Object.defineProperty(navigator, 'serviceWorker', {
    value: {
      getRegistration: vi.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
    },
    configurable: true,
  });
}

beforeEach(() => {
  get.mockReset(); post.mockReset(); del.mockReset();
  requestPermission.mockReset(); subscribe.mockReset(); unsubscribe.mockClear();
  post.mockResolvedValue({ subscribed: true });
  del.mockResolvedValue({ subscribed: false });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('enablePush', () => {
  it('throws a readable message when permission is denied', async () => {
    stubBrowser('default');
    requestPermission.mockResolvedValue('denied');
    await expect(enablePush()).rejects.toThrow(/blocked for this site/);
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('throws when permission is dismissed without a choice', async () => {
    stubBrowser('default');
    requestPermission.mockResolvedValue('default');
    await expect(enablePush()).rejects.toThrow(/not granted/);
  });

  it('throws when the server has no push key configured yet', async () => {
    stubBrowser('default');
    requestPermission.mockResolvedValue('granted');
    get.mockResolvedValue({ publicKey: null, configured: false });
    await expect(enablePush()).rejects.toThrow(/not set up on the server yet/);
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('subscribes with the server key and registers the endpoint', async () => {
    stubBrowser('default');
    requestPermission.mockResolvedValue('granted');
    // A real 65-byte uncompressed P-256 point, base64url.
    const keyBytes = new Uint8Array(65).fill(7);
    keyBytes[0] = 4;
    const publicKey = btoa(String.fromCharCode(...keyBytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    get.mockResolvedValue({ publicKey, configured: true });
    subscribe.mockResolvedValue(subscription);
    const state = await enablePush();
    expect(state).toEqual({ supported: true, permission: 'granted', subscribed: true });
    expect(subscribe).toHaveBeenCalledWith(expect.objectContaining({
      userVisibleOnly: true,
      applicationServerKey: expect.any(ArrayBuffer),
    }));
    const passedKey = subscribe.mock.calls[0][0].applicationServerKey as ArrayBuffer;
    expect(new Uint8Array(passedKey)).toEqual(keyBytes);
    expect(post).toHaveBeenCalledWith('/api/push/subscribe', {
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'p256', auth: 'authkey' },
    });
  });
});

describe('disablePush', () => {
  it('unsubscribes locally and tells the server to forget the endpoint', async () => {
    stubBrowser('granted');
    const state = await disablePush();
    expect(state.subscribed).toBe(false);
    expect(unsubscribe).toHaveBeenCalled();
    expect(del).toHaveBeenCalledWith('/api/push/subscribe?endpoint=' + encodeURIComponent('https://push.example/abc'));
  });
});

describe('getPushState', () => {
  it('reports an existing subscription', async () => {
    stubBrowser('granted');
    await expect(getPushState()).resolves.toEqual({ supported: true, permission: 'granted', subscribed: true });
  });
});

// lib/pushNotify.ts — true Web Push for task reminders: subscribe this
// device (browser permission + PushManager), register the endpoint with the
// API, and unsubscribe cleanly. The server sends through the service worker
// (lib/serviceWorkerSource.ts), so reminders alert even when no MyOffice tab
// is open. Every failure is a thrown, readable message — never silent.
import { api } from './apiClient';

export interface PushState {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export function pushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

async function currentRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return existing;
  return navigator.serviceWorker.ready;
}

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return { supported: false, permission: 'unsupported', subscribed: false };
  const registration = await currentRegistration();
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  return {
    supported: true,
    permission: Notification.permission,
    subscribed: Boolean(subscription),
  };
}

/** Ask permission, subscribe this device and register it with the API.
 * Must be called from a user gesture (the Settings toggle). */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) throw new Error('Push alerts are not supported in this browser or device.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Alerts were blocked for this site. Allow notifications for MyOffice in your browser settings, then try again.'
      : 'Notification permission was not granted.');
  }
  const key = await api.get<{ publicKey: string | null; configured: boolean }>('/api/push/vapid-public-key');
  if (!key.configured || !key.publicKey) {
    throw new Error('Push alerts are not set up on the server yet. An admin can finish setup in Settings.');
  }
  const registration = await currentRegistration();
  if (!registration) throw new Error('The app worker is not ready yet. Reopen MyOffice and try again.');
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key.publicKey).buffer as ArrayBuffer,
  });
  const json = subscription.toJSON();
  await api.post('/api/push/subscribe', {
    endpoint: subscription.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
  });
  return { supported: true, permission: 'granted', subscribed: true };
}

export async function disablePush(): Promise<PushState> {
  if (!pushSupported()) return { supported: false, permission: 'unsupported', subscribed: false };
  const registration = await currentRegistration();
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  if (subscription) {
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe().catch(() => undefined);
    await api.delete(`/api/push/subscribe?endpoint=${encodeURIComponent(endpoint)}`).catch(() => undefined);
  }
  return { supported: true, permission: Notification.permission, subscribed: false };
}

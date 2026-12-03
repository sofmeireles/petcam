// Web Push subscribe/unsubscribe flow. See web/public/push-sw.js for the service worker side
// (push/notificationclick handlers, layered onto the PWA's own service worker — see
// vite.config.js) and api/app/controllers/api/push_subscriptions_controller.rb for the API side.
// Errors thrown here carry a translation key as their message (see i18n/en.js "push.error.*").

import { getVapidPublicKey, subscribeToPush, unsubscribeFromPush } from "./api";

const SW_READY_TIMEOUT_MS = 3000;

// PushManager wants the VAPID public key as a Uint8Array, but the API hands it back
// base64url-encoded (see Webpush::VapidKey#public_key) — the standard conversion between them.
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export function pushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

// `serviceWorker.ready` never settles when no SW is registered (e.g. `npm run dev`) — resolves
// null after a timeout instead.
async function getRegistration() {
  if (!pushSupported()) return null;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), SW_READY_TIMEOUT_MS);
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function getExistingSubscription() {
  const registration = await getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

// "unsupported" | "off" | "on". When subscribed, re-POSTs the subscription (an upsert) so a
// server-side prune, an earlier failed POST or a locale change heals itself — best effort,
// a failure here doesn't change what the browser is subscribed to.
export async function syncPushSubscription(locale) {
  const registration = await getRegistration();
  if (!registration) return "unsupported";
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return "off";
  subscribeToPush(subscription.toJSON(), locale).catch(() => {});
  return "on";
}

export async function subscribeToPushNotifications(locale) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("push.error.permissionDenied");
  }

  const { public_key: publicKey } = await getVapidPublicKey();
  if (!publicKey) {
    throw new Error("push.error.noVapidKey");
  }

  const registration = await getRegistration();
  if (!registration) {
    throw new Error("push.error.noServiceWorker");
  }

  const options = { userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) };
  let subscription;
  try {
    subscription = await registration.pushManager.subscribe(options);
  } catch (err) {
    if (err.name !== "InvalidStateError") throw err;
    // An existing subscription made with a different (rotated) VAPID key blocks a new one —
    // drop it and retry once.
    const stale = await registration.pushManager.getSubscription();
    if (stale) {
      unsubscribeFromPush(stale.endpoint).catch(() => {});
      await stale.unsubscribe();
    }
    subscription = await registration.pushManager.subscribe(options);
  }

  // Don't leave the browser subscribed to something the server never heard about.
  try {
    await subscribeToPush(subscription.toJSON(), locale);
  } catch (err) {
    await subscription.unsubscribe().catch(() => {});
    throw err;
  }
  return subscription;
}

export async function unsubscribeFromPushNotifications() {
  const subscription = await getExistingSubscription();
  if (!subscription) return;

  await unsubscribeFromPush(subscription.endpoint);
  await subscription.unsubscribe();
}

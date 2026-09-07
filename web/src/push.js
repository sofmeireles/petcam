// Web Push subscribe/unsubscribe flow. See web/public/push-sw.js for the service worker side
// (push/notificationclick handlers, layered onto the PWA's own service worker — see
// vite.config.js) and api/app/controllers/api/push_subscriptions_controller.rb for the API side.

import { getVapidPublicKey, subscribeToPush, unsubscribeFromPush } from "./api";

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

export async function getExistingSubscription() {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export async function subscribeToPushNotifications() {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("permissão de notificações recusada");
  }

  const { public_key: publicKey } = await getVapidPublicKey();
  if (!publicKey) {
    throw new Error("o servidor ainda não tem uma chave VAPID configurada");
  }

  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });

  await subscribeToPush(subscription.toJSON());
  return subscription;
}

export async function unsubscribeFromPushNotifications() {
  const subscription = await getExistingSubscription();
  if (!subscription) return;

  await unsubscribeFromPush(subscription.endpoint);
  await subscription.unsubscribe();
}

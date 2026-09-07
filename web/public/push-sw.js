// Layered onto the PWA's auto-generated service worker via vite-plugin-pwa's
// workbox.importScripts (see vite.config.js) — handles incoming Web Push events and taps on
// their notifications. Doesn't touch caching/precache, that's still all generateSW's own code.

self.addEventListener("push", (event) => {
  let data = { title: "petcam", body: "" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    // Malformed/empty payload — still show something rather than nothing.
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/pwa-192.png",
      badge: "/pwa-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

// Deep-links a tap straight to the meal it's about — matches MealCard.jsx's own link target
// and the /meal/:date/:time route (see main.jsx).
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((c) => new URL(c.url).pathname === url);
      if (existing) return existing.focus();
      return self.clients.openWindow(url);
    }),
  );
});

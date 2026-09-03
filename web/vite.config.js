import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // Data changes every 15 min (meal_report.py) and clips can be large — none of that
      // should be captured by the service worker's precache/runtime cache.
      workbox: {
        navigateFallbackDenylist: [/^\/api\//, /^\/media\//],
      },
      manifest: {
        name: "petcam",
        short_name: "petcam",
        description: "Refeições do alimentador dos gatos",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#0f1420",
        theme_color: "#1f2937",
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});

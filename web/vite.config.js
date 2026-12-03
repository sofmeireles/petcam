import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// https://vite.dev/config/
export default defineConfig({
  server: {
    // Lets `npm run dev` hit the real API/media through the compose stack's nginx (port
    // 8080) with hot-reload, instead of only working once built and served by that nginx.
    proxy: {
      "/api": "http://127.0.0.1:8080",
      "/media": "http://127.0.0.1:8080",
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // Data changes every 15 min (meal_report.py) and clips can be large — none of that
      // should be captured by the service worker's precache/runtime cache.
      workbox: {
        navigateFallbackDenylist: [/^\/api\//, /^\/media\//],
        // Layers push/notificationclick handling (see src/push.js) onto the generated
        // service worker without switching strategies (generateSW, unchanged).
        importScripts: ["push-sw.js"],
        // Default globPatterns skip fonts — without this the self-hosted Archivo Black/Space
        // Mono files (see src/main.jsx) are fetched on first paint but never precached, so a
        // fully-offline install would fall back to a system font. woff2 only: every browser
        // with service workers supports it, the .woff fallbacks are never fetched.
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
      },
      manifest: {
        name: "petcam",
        short_name: "petcam",
        description: "Meals from the cat feeder",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#d9d2c4",
        theme_color: "#d9d2c4",
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});

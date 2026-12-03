# petcam web

The petcam PWA: today's meals, history, per-meal photos/clips, the feeder schedule and
missed-meal push notifications. Vite + React, plain JS, no UI framework. In production it's
built into static files and served by nginx (see `Dockerfile` and `nginx.conf`), which also
proxies `/api` to the Rails API and `/media/frigate` to Frigate.

## Development

```sh
npm install
npm run dev     # Vite dev server with hot reload
```

`npm run dev` proxies `/api` and `/media` to the compose stack's nginx on `127.0.0.1:8080`
(see `vite.config.js`), so start the stack first (`docker compose up` from the repo root).
No service worker is registered in dev, so push notifications show as unavailable there.

```sh
npm run build   # production build into dist/ (incl. the service worker)
npm run lint    # oxlint
npm test        # vitest unit tests
```

## Settings

The cats (names, colors, bowls) and camera settings aren't in this code: they come from
`config/petcam.yml` at the repo root, served by `GET /api/config` (see `src/config/`). The
app keeps the last copy in localStorage so it starts offline.

## Translations

UI strings live in `src/i18n/`: `en.js` is the source language, `pt.js` the Portuguese
translation (missing keys fall back to English). Components get `t(key, vars)` from `useT()`;
`{name}`-style placeholders are filled from `vars`. The locale is the saved choice in
Settings, else the browser language, else English.

To add a language:

1. Copy `src/i18n/en.js` to `src/i18n/<code>.js` and translate the values (including the
   `date.*` arrays).
2. Register it in `MESSAGES` and `LOCALES` in `src/i18n/translate.js` (browser-language
   detection picks it up from there).
3. Teach the API to localize push notifications for it (the app sends its locale along with
   the push subscription).

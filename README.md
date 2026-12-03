# petcam

A self-hosted camera setup for a two-bowl automatic cat feeder. It records clips when a cat
shows up, works out which cat ate from which bowl, and gives you a phone app that answers at
a glance: *did the cats eat today, and who ate where?* It also sends a push notification
when a meal is missed.

Everything runs locally: no cloud, no subscriptions.

- **[Frigate](https://frigate.video)** detects cats, records clips and tracks the two bowl zones.
- **`scripts/meal_report.py`** reads Frigate's events for each scheduled meal, tells the cats
  apart by fur color (or brightness, under night-time infrared) and writes a meal history.
- **`api/`** is a small Rails API over that history, plus the feeding schedule, manual
  corrections and push subscriptions.
- **`web/`** is a React PWA (English and Portuguese) to install on your phone, with a live
  view of the camera.

The cat identification is deliberately simple: it assumes **two cats that look different**
(one dark, one light/orange) and that each is trained to eat from its own bowl. The
interesting case it catches is when one eats from the other's bowl.

## The app

<!-- Screenshots go here. -->

- **Today**: each of today's meals (who ate, from which bowl, or how overdue a missed meal
  is) and a week-at-a-glance grid.
- **History**: every day's meals, with a date picker to jump back.
- **Meal detail**: per cat, the photos and clips of the meal (while Frigate still has them),
  every event the camera picked up in that window, and a form to correct the verdict by
  hand when the camera got it wrong.
- **Live**: the camera's live video, optionally with the bowl zones and detections drawn
  on, and a shortcut to the camera maker's app.
- **Settings**: meal times (permanent, or just for some dates), missed-meal notifications,
  and the language.

## Architecture

```
Camera (RTSP) ──▶ go2rtc ──▶ Frigate ──▶ storage/ (clips + snapshots)
                  (inside the Frigate container; also serves the live view)
                                 │
                                 │ internal API (port 5000, compose network only)
                                 ▼
     scripts/meal_report.py  (cron, every 15 min, inside the Frigate container)
       │  reads config/petcam.yml, data/schedule.json, data/overrides.json
       │  writes data/meals.json
       └─▶ POST api/internal/missed_meal ──▶ Web Push to subscribed phones

phone (Tailscale) ──HTTPS──▶ tailscale serve ──▶ 127.0.0.1:8080
                                                    │
                                              web (nginx)
                                               ├── /                → React PWA
                                               ├── /api/*           → api (Rails)
                                               └── /media/frigate/* → Frigate: event snapshots/
                                                                      clips, the latest frame and
                                                                      the live video stream only
```

Settings live in `config/petcam.yml` (see [Customizing](#customizing)), read by the meal
report and the API, which passes them on to the app. All state is a handful of JSON files in
`data/` — there is no database:

| File | Written by | Contents |
| --- | --- | --- |
| `meals.json` | `meal_report.py` | What the camera saw for every meal slot |
| `schedule.json` | Rails (Settings page) | Meal times, permanent or for a date range |
| `overrides.json` | Rails (meal detail page) | Manual corrections when the camera got it wrong |
| `push_subscriptions.json` | Rails | One entry per phone with notifications on |
| `camera_heartbeats.json` | `meal_report.py` | When the camera was streaming, to tell "nobody came" from "camera was down" |

Each file has a single writer, and every write is atomic (temp file + rename).

### Meal states

For each scheduled meal the app shows one of:

- **eaten**: a cat was seen at a bowl (the app shows which cat(s) and whether one used the
  other's bowl), or a manual correction says so
- **pending**: the meal time hasn't arrived yet
- **missed**: the camera was watching the whole window and nobody came, or a correction says
  so. Triggers a push notification once the window closes.
- **unknown**: the time has passed but there's no record — the report hasn't run yet, or the
  camera wasn't running. The app never claims "nobody showed up" in this case.

A meal's window is 45 minutes either side of its scheduled time (`window_minutes` in
`config/petcam.yml`).

## Getting started

Requirements: Docker with Docker Compose. Linux for production (the setup was built for an
always-on laptop running Ubuntu); macOS works for development (e.g. with
[OrbStack](https://orbstack.dev)).

```bash
cp .env.example .env
cp config/config.example.yml config/config.yml
# edit config/config.yml: the camera's IP (see "Cameras" below)
cp config/petcam.example.yml config/petcam.yml
# edit config/petcam.yml: your cats (see "Customizing" below)
docker compose up -d --build
docker compose logs -f frigate
```

If `config.yml` has an error, Frigate's log points at the exact line.

Open **http://localhost:8971** for Frigate's own UI. It creates an admin user on first launch
and prints the password in the log (`docker compose logs frigate | grep -i password`); change
it under Settings → Users.

The PWA is at **http://127.0.0.1:8080** on the host. To use it from your phone, see
[Phone access with Tailscale](#phone-access-with-tailscale).

### Scheduling the meal report

`meal_report.py` needs to run periodically. Every 15 minutes is cheap (it only re-reads the
day's events) and keeps the app's "data out of date" warning away. On the host, `crontab -e`:

```
*/15 * * * * docker exec frigate python3 /scripts/meal_report.py >> /path/to/petcam/data/meals.log 2>&1
```

Run it by hand to see what it found:

```bash
docker exec frigate python3 /scripts/meal_report.py                    # today
docker exec frigate python3 /scripts/meal_report.py --day 2026-09-03   # a specific day
docker exec frigate python3 /scripts/meal_report.py --json --no-history
```

```
2026-09-03 07:00 — orange/white ate from the left bowl (2 events, 63s, mode color)
2026-09-03 16:00 — black ate from the left bowl (4 events, 187s, mode ir)  ⚠ broke the trained pattern
```

The log only grows; rotate it with `logrotate` or truncate it now and then.

### Push notifications

Generate a VAPID key pair once and put it in `.env`:

```bash
docker compose run --rm api bin/rails runner \
  'k = Webpush.generate_key; puts "VAPID_PUBLIC_KEY=#{k.public_key}"; puts "VAPID_PRIVATE_KEY=#{k.private_key}"'
docker compose up -d api
```

Then turn notifications on from the app's Settings page (needs HTTPS — see the next section).

## Phone access with Tailscale

A PWA can only be installed (and receive push notifications) over HTTPS.
[Tailscale](https://tailscale.com) provides a valid certificate without a domain or any open
router ports.

1. Install Tailscale on the host: `curl -fsSL https://tailscale.com/install.sh | sh`
2. Bring it up with a neutral hostname. Machine names end up in public Certificate
   Transparency logs, so avoid anything personal:
   ```bash
   sudo tailscale up --hostname=petcam
   ```
3. Enable HTTPS certificates in the admin console: https://login.tailscale.com/admin/dns →
   **HTTPS Certificates**.
4. Serve the PWA:
   ```bash
   sudo tailscale serve --bg --https=443 localhost:8080
   tailscale serve status   # → https://petcam.<tailnet>.ts.net → localhost:8080
   ```
5. Install the Tailscale app on your phone, sign in with the same account, and open
   `https://petcam.<tailnet>.ts.net`.
6. Install it: **Android (Chrome)** ⋮ → *Add to Home screen*; **iPhone (Safari)** Share →
   *Add to Home Screen*.

## Cameras

### Enabling RTSP on a Tapo camera

Developed with a Tapo C100 (a C200 works the same; just don't pan it once calibrated). RTSP
is off by default and needs its own account, separate from your TP-Link cloud login:

1. In the **Tapo** app: camera → ⚙ → **Advanced Settings** → **Camera Account**. Create a
   username (`feeder` in the example config) and password. The password goes in `.env` as
   `FRIGATE_RTSP_PASSWORD`.
2. Give the camera a fixed IP (a DHCP reservation on your router) and put it in the
   `go2rtc` section of `config/config.yml`. `stream1` is full-res (recordings), `stream2`
   is low-res (detection and the live view). Frigate reads both through go2rtc, so the
   camera only ever sees one connection per stream.
3. Night vision switches on by itself. The image turns monochrome, which the meal report
   handles (see [Calibrating color detection](#calibrating-color-detection)).

### Testing with a phone

The Android app **IP Webcam** works as a stand-in camera. Pick a modest resolution
(640x480), keep the screen on and disable battery optimization for the app, tap
**Start server**, then put the URL the app shows in the `go2rtc` streams of
`config/config.yml` (see the comment there). A phone has no infrared, so this only tests the
pipeline, not the night-time thresholds.

## Calibration

Do both of these with the camera and feeder in their final position, and again whenever
either moves.

### Calibrating the zones

`left_bowl` and `right_bowl` in the example config just split the frame in half.

1. In Frigate's UI, open the `feeder` camera → **Settings → Zones** and draw a polygon for
   each bowl over the live image. Frigate matches zones on the bottom-center of the cat's
   bounding box, which while eating is on the floor in front of the bowl — draw down and out
   toward that area, not just around the rim.
2. Keep the names `left_bowl` and `right_bowl`; the meal report depends on them.
3. Save (Frigate writes the coordinates into `config.yml`) and restart Frigate if asked.
4. Check them from the app: **Live** → *show bowl zones and detections* draws the zones and
   any cat Frigate is tracking over the camera image.

### Calibrating color detection

The thresholds in the `meal_report` section of `config/petcam.yml` (`min_color_saturation`,
`ir_brightness_threshold`, the `orange_*` range…) need tuning to your cats and camera.

1. Let Frigate collect some real cat events, day and night.
2. Run:
   ```bash
   docker exec frigate python3 /scripts/calibrate.py --n 30 --save /data/calibration
   ```
   It prints, per event, the saturation signal, average brightness, % orange pixels and the
   current verdict, and saves the crops to `data/calibration/`.
3. Compare the crops with the numbers:
   - Night events (`[IR]`) swap the cats → move `ir_brightness_threshold` between the two
     cats' typical brightness.
   - Events wrongly flagged (or not flagged) as IR → adjust `min_color_saturation`.
   - The light cat isn't recognized in daylight → widen `orange_hue_min`/`orange_hue_max` or
     lower `orange_sat_min`.
   - Real short meals are dropped, or pass-throughs count as meals → adjust
     `min_diner_weight`.

## Customizing

Everything specific to your household is in **`config/petcam.yml`** (copy it from
[`config/petcam.example.yml`](config/petcam.example.yml), which documents every option and
is used as long as there's no `petcam.yml`):

- **Cats**: names, colors, avatars, and which bowl each is trained to eat from.
- **Camera**: the stream's aspect ratio, and an optional button that opens the camera maker's
  app from the live view (set up for Tapo).
- **Media retention**: how many days Frigate keeps clips (must match `config.yml`).
- **Meal detection**: the meal window and the color-classifier thresholds (see
  [Calibrating color detection](#calibrating-color-detection)).

The meal report reads it on every run; restart the API after editing it
(`docker compose restart api`) and reopen the app.

Also configurable:

- **Meal times**: from the app's Settings page (defaults: 07:00 and 16:00).
- **App language**: English and Portuguese, following the phone's language or chosen in
  Settings. Translations are in `web/src/i18n/`; notification texts in
  `api/config/locales/`.
- **Retention in Frigate**: `record`/`snapshots` in `config.yml`. The meal history itself is
  kept forever; older meals show their verdict without media.

## Security

This is built for a single household and assumes everyone on your tailnet is trusted:

- **The PWA and its API have no authentication.** Anyone who can reach
  `https://petcam.<tailnet>.ts.net` can see the history and change the schedule,
  corrections and push subscriptions. Don't expose port 8080 or use Tailscale Funnel.
- **Frigate's internal API (port 5000) has no authentication** and is never published. Only
  the meal report, Rails and nginx reach it, over the compose network. nginx forwards just
  a fixed set of URLs to it: an event's `snapshot.jpg` and `clip.mp4`, the camera's latest
  frame, and the live video websocket, pinned to the feeder's low-res stream.
- `/api/internal/*` (used by the meal report) is refused by nginx, so it's only reachable
  from inside the compose network.
- Push subscriptions are only accepted for known browser push services, so the API can't be
  turned into a proxy into the compose network.
- **Frigate's UI (port 8971)** has its own login, but TLS is disabled, so on your LAN the
  login travels over plain HTTP. Bind it to `127.0.0.1` in `docker-compose.yml` if you
  don't need it from other machines. Note that Docker-published ports bypass `ufw`.
- **Never port-forward any of these ports to the internet.** Use Tailscale or another VPN.
- `.env` holds the camera password and VAPID private key and is git-ignored. The Tapo RTSP
  account is separate from your TP-Link cloud account.

## Production notes

- Enable Intel iGPU video decoding on Linux by uncommenting `devices: /dev/dri/renderD128`
  in `docker-compose.yml`.
- All services use `restart: unless-stopped`, so they come back after a reboot as long as the
  Docker service is enabled (`sudo systemctl enable docker`). `tailscale serve --bg`
  persists too. The cron job is the only other piece to set up.
- Keep the host's clock and time zone right: meal times are local time, and both the Frigate
  and API containers read the host's `/etc/localtime`.

## Development

| Part | Commands |
| --- | --- |
| `api/` | `bin/rails test`, `bin/rubocop`, `bin/brakeman` (see [api/README.md](api/README.md)) |
| `web/` | `npm run dev`, `npm test`, `npm run lint` (see [web/README.md](web/README.md)) |
| `scripts/` | `python -m unittest discover -s scripts/tests` (needs `opencv-python-headless`, `numpy` and `pyyaml`) |

CI runs all of these on every push and pull request.

## Troubleshooting

- **Frigate won't start**: `docker compose logs -f frigate` points at the bad line. Usually
  YAML indentation, zone coordinates outside 0–1, or a missing `.env`.
- **No image**: check the camera's IP (use a DHCP reservation) and that it's on the same
  network as the host.
- **Cats not detected, especially at night**: lower `objects.filters.cat.threshold` in
  `config.yml` and check the zones cover where the cats stand.
- **Cats consistently mixed up**: see [Calibrating color detection](#calibrating-color-detection).
- **Every meal shows "no data"**: check the cron job is running (`data/meals.log`) and that
  Frigate reports the camera streaming (`camera_fps` in Frigate's System page).
- **Many meals with an "unidentified bowl"**: the cats are eating outside the zones — the
  camera or the feeder probably moved. Check with the zones overlay on the Live page and
  redraw them (see [Calibrating the zones](#calibrating-the-zones)).
- **The app says it can't reach the server**: the API isn't running or `config/petcam.yml`
  is invalid — `docker compose logs api` says what's wrong with it.
- **Live view shows still frames instead of video**: the browser can't play the stream, or
  go2rtc can't reach the camera. Check `docker compose logs frigate` for go2rtc errors.
- **High CPU**: confirm `detect.fps: 5` and a low detect resolution (`detect.width`/`height`
  in `config.yml`, matching the stream's aspect ratio); on Linux, check ffmpeg is using
  VAAPI.

## Ideas

- A small SQLite store instead of `meals.json` if long-term stats are ever needed.
- A custom-trained detection model if `cat` detection is weak under infrared.

## License

[MIT](LICENSE)

# petcam

Home-grown surveillance system for the Petlibro cat feeder (2 bowls). Records clips when there's
activity, tries to figure out which cat ate from which bowl, and produces a per-meal report. All
local, no cloud, no subscriptions.

## Architecture

```
Camera (Tapo C100 / phone) --RTSP--> Frigate (Docker) --> storage/ (clips + snapshots)
                                          |
                                          v
                                 Authenticated API (port 8971)
                                          |
                                          v
                          scripts/meal_report.py (cross-references events + meal
                          times, classifies the cat by color/brightness with OpenCV)
                                          |
                                          v
                               data/meals.json (history)
```

- **Frigate** handles detecting the `cat` object, recording clips, and the bowl zones
  (`left_bowl` / `right_bowl`).
- **scripts/meal_report.py** doesn't touch detection at all — it only reads the events Frigate
  already detected via its internal API, cross-references them with the fixed meal times, and
  classifies the cat's color/brightness in the snapshot to say who ate.
- Development on the Mac with **OrbStack**, phone camera as a placeholder. Production on the
  Ubuntu laptop with the real **Tapo C100**.

## Requirements

- Mac: [OrbStack](https://orbstack.dev/) (or Docker Desktop) with Docker Compose.
- Android phone with the **IP Webcam** app (free, Play Store) for testing.
- Ubuntu (production): Docker + Docker Compose.

## Getting started on the Mac (development)

```bash
cd ~/petcam
cp .env.example .env        # adjust later, once you hook up the real Tapo
docker compose up -d
docker compose logs -f frigate
```

If `config.yml` has a schema error, Frigate points to the exact line in the logs — it won't
half-start with an invalid config.

Open **http://localhost:8971** — you'll be asked to log in (Frigate generates an admin user and
password on first launch; the initial password is printed in the container logs — search for
"admin" in `docker compose logs frigate`, then change it under Settings → Users). You should see
the `feeder` camera in the list, no image yet until you set the input (next section).

> Why 8971 and not 5000? Frigate also exposes an internal, unauthenticated API/UI on port 5000,
> but this compose setup deliberately does **not** publish it to the host — see "Security notes"
> below for why.

## Testing with the phone (IP Webcam)

1. Install **IP Webcam** on Android.
2. Open the app, go to **Video settings** and pick a reasonable resolution (e.g. 640x480 or
   800x600 — no need for 4K, Frigate downsizes for detection anyway).
3. Under **Power settings**, turn off "screen off" / keep screen on, and disable battery
   optimization for the app so Android doesn't kill it while it's serving video.
4. Mount/point the phone straight down at the feeder (double-sided tape or an improvised stand is
   enough for testing).
5. Tap **"Start server"**. The app shows an IP and port, e.g. `192.168.1.50:8080`.
6. Edit `config/config.yml` and replace `192.168.1.50` with the phone's actual IP, under
   `cameras.feeder.ffmpeg.inputs` (the RTSP input is already active by default).
7. `docker compose restart frigate` and check on http://localhost:8971 that the image shows up.

> Note: if IP Webcam's RTSP stream is unstable on your network, there's an MJPEG fallback
> commented out right below the RTSP input in `config.yml` — uncomment that one and comment out
> the RTSP one instead.

> Note 2: the phone has no infrared like the Tapo, so night tests with the phone only validate the
> pipeline (detection → zones → script), not the IR thresholds — that calibration only makes sense
> with the final camera (see "Calibrating color detection").

## Calibrating the zones

The `left_bowl`/`right_bowl` coordinates in `config.yml` are placeholders (they split the image
down the middle, left/right). To calibrate them to the real bowl positions:

1. In the UI (http://localhost:8971), go to the `feeder` camera → **Settings → Zones** (or "Zone
   editor", depending on the version).
2. Draw a polygon around each bowl over the live image (ideally with the feeder already in its
   final spot and the camera already mounted).
3. The UI shows/exports the list of normalized coordinates (0 to 1) for that polygon.
4. Copy those coordinates into `coordinates:` for each zone in `config/config.yml`, keeping the
   names `left_bowl` and `right_bowl` exactly as they are (`scripts/meal_report.py` depends on
   these exact names).
5. `docker compose restart frigate`.

Repeat whenever the camera or the feeder gets moved.

## Calibrating color detection

The color thresholds (`MIN_COLOR_SATURATION`, `IR_BRIGHTNESS_THRESHOLD`, etc.) at the top of
`scripts/meal_report.py` are starting points — they need tuning to your actual cats and camera.

1. Let Frigate accumulate a few real `cat` events (day and night).
2. Run:
   ```bash
   docker exec frigate python3 /scripts/calibrate.py --n 30 --save /data/calibration
   ```
3. The script prints a table with median saturation, average brightness, % of "orange" pixels,
   and the current verdict, event by event. `--save` keeps the crops used in
   `data/calibration/` (mounted on the Mac, so you can open them in Finder/Preview).
4. Compare the crops against the numbers:
   - If night events (flagged `[IR]`) swap the two cats, adjust `IR_BRIGHTNESS_THRESHOLD` in
     `meal_report.py` to sit between each cat's typical average brightness.
   - If events that should be IR aren't being flagged as such (or vice versa), adjust
     `MIN_COLOR_SATURATION`.
   - If the orange/white cat isn't well captured during the day, widen
     `ORANGE_HUE_MIN`/`ORANGE_HUE_MAX` or lower `ORANGE_SAT_MIN`.
5. Repeat until the verdicts match what you see in the crops.

## Running the meal report

Inside the container (recommended — already has opencv/numpy, zero install):

```bash
docker exec frigate python3 /scripts/meal_report.py                    # today
docker exec frigate python3 /scripts/meal_report.py --day 2026-09-03   # a specific day
docker exec frigate python3 /scripts/meal_report.py --json             # also prints JSON
```

Example output:

```
08:00 — orange/white ate from the left bowl (2 events, 63s, mode color)
20:00 — black ate from the right bowl (4 events, 187s, mode ir)  ⚠ different from the trained pattern
```

("⚠" shows up when the identified cat doesn't match the bowl it was seen at — e.g. the black cat
ate from the left bowl, breaking the trained pattern. That's exactly the interesting case to
catch.)

Every run updates `data/meals.json` with the history (indexed by day+time), ready for a future app
to read without reprocessing anything.

### Alternative: running on the host (outside the container)

Only needed if you'd rather not use `docker exec` (e.g. to schedule via `cron` on the host instead
of inside the container). Requires Python 3 with `opencv-python` and `numpy`:

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install opencv-python numpy
FRIGATE_URL=http://localhost:5000 MEAL_HISTORY_JSON=./data/meals.json python3 scripts/meal_report.py
```

Note: this requires port 5000 to be reachable from the host, which is disabled by default (see
"Security notes"). Either temporarily uncomment `"127.0.0.1:5000:5000"` in `docker-compose.yml`
for this, or just use `docker exec` instead (recommended).

### Scheduling it automatically

To generate the report automatically after each meal, schedule it via `cron` on the host (Ubuntu),
e.g. at 08:50 and 20:50:

```
50 8,20 * * * docker exec frigate python3 /scripts/meal_report.py >> /path/to/petcam/data/meals.log 2>&1
```

## Deploying to Ubuntu (production)

1. On the Ubuntu machine, install Docker + Docker Compose (`docker.io`, `docker-compose-plugin`, or
   follow Docker's official Ubuntu guide).
2. Copy the project folder from the Mac to Ubuntu, e.g.:
   ```bash
   rsync -avz --exclude storage --exclude data/*.json ~/petcam/ user@ubuntu-host:~/petcam/
   ```
   (no point copying `storage/` or the Mac's history — on Ubuntu you start fresh with the real
   camera).
3. On Ubuntu: `cp .env.example .env` and fill in `FRIGATE_RTSP_PASSWORD` with the real Tapo
   password (see next section).
4. In `config/config.yml`: comment out the phone (IP Webcam) input and uncomment the Tapo C100
   block, with the camera's real IP.
5. Uncomment the `devices: /dev/dri/renderD128` block in `docker-compose.yml` to use VAAPI (Intel
   hardware acceleration) for decoding — helps a laptop CPU keep up running 24/7.
6. `docker compose up -d`.
7. To start automatically on boot (the laptop stays on 24/7): `restart: unless-stopped` in the
   compose file already handles this as long as the Docker service itself is enabled
   (`sudo systemctl enable docker`), which is the default on most installs.
8. Recalibrate the zones and color thresholds at the final location (the camera/feeder position
   changes between the Mac test and the real spot).

## Enabling RTSP on the Tapo C100

> **Testing with a C200 in the meantime?** The C200 (pan/tilt) uses the exact same setup — same
> app, same "Camera Account" step, same `stream1`/`stream2` on port 554. Everything below applies
> unchanged; just swap in the C200's IP. The only difference is the C200 can pan/tilt, which
> doesn't matter here since the feeder needs a fixed top-down view — just leave it pointed at the
> feeder and don't use the pan/tilt controls once it's calibrated (moving it invalidates the zone
> coordinates, see "Calibrating the zones"). Swap in the real C100 tomorrow with zero config
> changes beyond the IP/password.

The Tapo C100 speaks RTSP natively, but the stream is off by default and needs a dedicated camera
account (separate from your TP-Link/Tapo cloud account):

1. In the **Tapo** app (phone), open the camera → settings icon (gear) → **Advanced Settings** →
   **Camera Account**.
2. Create a username and password just for RTSP (not your Tapo/cloud account). This is the
   password that goes into `.env` as `FRIGATE_RTSP_PASSWORD`.
3. The resulting RTSP URLs are:
   - `rtsp://<username>:<password>@<camera-IP>:554/stream1` — 1080p, for recording.
   - `rtsp://<username>:<password>@<camera-IP>:554/stream2` — low resolution, for detection.
4. Set a **static IP (DHCP reservation)** for the camera on your router, so `config.yml` doesn't
   break every time the IP changes.
5. Night vision (IR) kicks in automatically in low light — nothing to configure on the Frigate
   side, just keep in mind the image goes monochrome (see "Calibrating color detection").
6. In `config.yml`, uncomment the Tapo block (already set up with `stream1`/`stream2` and
   `{FRIGATE_RTSP_PASSWORD}`) and comment out the phone input.

## Security notes

- **Port 5000 (internal, unauthenticated) is not published** in `docker-compose.yml` on purpose —
  it's meant for services inside the Docker network (like `scripts/meal_report.py`, running via
  `docker exec`) that don't speak Frigate's auth. It never needs to be reachable from your LAN.
- **Port 8971 is the one to use for anything external** — browser, and eventually the Android app.
  It requires login (Frigate's built-in auth: username/password, JWT session, or
  `Authorization: Bearer <token>` for non-browser clients via `POST /api/login`). A future app
  should log in the same way instead of talking to an open port.
- `tls.enabled: false` is set in `config.yml` — Frigate turns TLS on by default on 8971 (self-
  signed cert), which would otherwise cause `http://` requests to fail with a "400 Bad Request".
  Since this stays on the home LAN with no reverse proxy in front, plain HTTP is an acceptable
  tradeoff for the simplicity it buys (no cert warnings in the browser or in the future app).
- **Never port-forward any of these ports (8971, 8554, 8555) from your home router to the
  internet.** If you ever want remote access, use a VPN into your home network (e.g. Tailscale,
  WireGuard) instead of exposing ports directly.
- `.env` (with the real RTSP password) is git-ignored — never commit it. `.env.example` is the
  only one that should be versioned.
- The Tapo RTSP account is separate from your Tapo cloud account, so a leak of the RTSP password
  doesn't expose your TP-Link login.

## Retention and disk space

- `record.alerts.retain.days` and `record.detections.retain.days` are set to **7 days** — clips of
  `cat` events, not continuous recording (`record.retain.days: 0`).
- `snapshots.retain.default` is also 7 days.
- To change retention, edit those values in `config/config.yml` and `docker compose restart
  frigate`. A 1TB SSD comfortably handles 7 days of short feeder clips (few events per
  day, a few seconds each).

## Troubleshooting

- **Frigate won't start / config error**: the logs (`docker compose logs -f frigate`) point to the
  exact line in `config.yml`. Common causes: YAML indentation, zone coordinates outside the 0–1
  range, or `{FRIGATE_RTSP_PASSWORD}` referenced without `.env` being loaded.
- **No image from the camera**: check the phone's/Tapo's IP (it may have changed — use a static
  IP), and that the phone/camera is on the same network as Docker.
- **Not detecting `cat`, especially at night**: lower `objects.filters.cat.threshold` in
  `config.yml` (e.g. from 0.6 to 0.5) and check the zone actually covers the bowl area.
- **Consistently wrong color classification**: run `scripts/calibrate.py` and adjust the
  thresholds — see "Calibrating color detection".
- **High CPU / stream stuttering**: confirm `detect.fps: 5` and the detection resolution
  (640x480) are active; on Ubuntu, check the ffmpeg logs to confirm VAAPI (`/dev/dri`) is actually
  being used.

## Next steps (out of scope for this scaffold)

- A proper Android app that reads `data/meals.json` (and optionally Frigate's `go2rtc`/WebRTC for
  live view) — the JSON is already shaped for that, no script changes needed. The app should log
  in against port 8971 like any other client (see "Security notes").
- Eventually training a custom model (instead of the generic COCO one) if `cat` detection turns
  out weak in IR in practice.

#!/usr/bin/env python3
"""
meal_report.py — cross-references Frigate's "cat" events with the fixed meal times and
tries to figure out which cat ate from which bowl, based on the color/brightness of the
event snapshot.

Runs inside the Frigate container, which already ships opencv and numpy:

    docker exec frigate python3 /scripts/meal_report.py --day 2026-09-03

(without --day, defaults to today). See README for more examples and for calibrating
the thresholds below.
"""

import argparse
import json
import os
import urllib.request
from datetime import datetime, timedelta

import cv2
import numpy as np

# ---------------------------------------------------------------------------
# CONFIG — adjust here, no need to touch the rest of the script.
# ---------------------------------------------------------------------------

# Meal times are no longer a hardcoded constant here — see load_schedule()/effective_times_for()
# below, which read the same config/schedule.json the Rails app's Settings page writes to
# (see api/app/models/schedule_repository.rb). Editing the schedule from the app takes effect
# on this script's very next run, no restart needed.

# How many minutes before/after the fixed time still count as that meal.
# Cats don't eat on the dot, but neighboring meals shouldn't bleed into each other either.
WINDOW_MINUTES = 45

# Minimum accumulated weight (duration_s * confidence, summed across every event that shares
# the same cat+bowl combo) for a pair to count as an actual "diner" of that meal. Filters out
# noise from a single brief/low-confidence sighting being promoted into "this cat also ate" —
# calibrate alongside the color thresholds below if it feels too strict/loose.
#
# Lowered from 3.0 on 2026-09-03: a genuine, visually-confirmed 7s meal from the black cat
# (right_bowl, confidence 0.27 -> weight 1.89) was being dropped. At the confidence levels IR
# mode actually produces for the black cat near the IR_BRIGHTNESS_THRESHOLD boundary (~0.15-0.3),
# 3.0 effectively demanded 10-20s of dwell time, which doesn't match how fast this cat eats. 1.5
# was picked because every other (cat, bowl) pair seen so far lands either well below (<1.3, real
# pass-throughs) or well above (>3, real meals) — nothing else sits in the 1.5-3.0 gap yet.
MIN_DINER_WEIGHT = 1.5

# Where to reach the Frigate API. Inside the container (docker exec) this is always
# localhost:5000 — the internal, unauthenticated port, reachable only from inside the
# container's own network namespace (it is deliberately NOT published to the host, see
# docker-compose.yml). This has nothing to do with the authenticated port 8971 used for
# the UI/app on the LAN.
FRIGATE_URL = os.environ.get("FRIGATE_URL", "http://localhost:5000")
CAMERA = "feeder"
LABEL = "cat"  # label configured in config.yml (objects.track)

# Zone names, matching config/config.yml.
LEFT_BOWL = "left_bowl"
RIGHT_BOWL = "right_bowl"

# Trained pattern (used as a "prior" and to flag mismatches in the report).
EXPECTED_CAT = {
    LEFT_BOWL: "orange/white",
    RIGHT_BOWL: "black",
}

# Where the meal history (JSON) accumulates, ready to be read by a future app.
# Default path is what docker-compose mounts at /data.
HISTORY_JSON = os.environ.get("MEAL_HISTORY_JSON", "/data/meals.json")

# The feeding schedule — see load_schedule()/effective_times_for() below. Written by the
# Rails app (Settings page); default path is what docker-compose mounts at /config, same
# volume this script's own container already has read-write.
SCHEDULE_JSON = os.environ.get("SCHEDULE_JSON", "/config/schedule.json")

# Manual corrections to a meal's outcome — see load_overrides()/apply_override() below.
# Written by the Rails app (MealDetail's "corrigir à mão"), read fresh on every run so a
# correction sticks across every future tick instead of being silently reverted (the whole
# reason this file exists — see main()).
OVERRIDES_JSON = os.environ.get("OVERRIDES_JSON", "/data/overrides.json")

# Where Rails is reachable from inside this container, to POST a missed-meal notification —
# see notify_missed_meal() below and api/app/controllers/api/internal/notifications_controller.rb.
API_URL = os.environ.get("API_URL", "http://api:80")

# --- Color classification thresholds (HSV, 0-255 for S and V, 0-179 for H in OpenCV) ---
# These are starting points — calibrate with scripts/calibrate.py using real snapshots of
# your own cats (see README > "Calibrating color detection").

# If the crop's saturation signal (see saturation_signal() below) is below this, the camera
# is assumed to be in infrared mode (monochrome image) and classification switches to
# brightness-based.
MIN_COLOR_SATURATION = 40

# Percentile used to summarize a crop's saturation (see saturation_signal()). Found
# 2026-09-07, after the camera swap: a plain median (or mean) is computed over the *whole*
# detector box, and a loose box often includes a lot of low-saturation background (light
# tile floor) — enough of it that the median stayed below MIN_COLOR_SATURATION even for a
# clear, full-color daylight photo of the orange/white cat, silently routing it through the
# IR/brightness path instead of the intended hue-based one. A high percentile instead asks
# "is there a meaningfully-sized patch of real color anywhere in this crop", which survives
# a background-heavy box as long as the cat itself (not necessarily most of the box) is
# clearly colored.
SATURATION_PERCENTILE = 90

# --- IR mode (black & white) ---
# Orange/white fur reflects a lot of infrared and comes out bright; black fur absorbs it
# and comes out dark. IR_BRIGHTNESS_THRESHOLD is the cutoff in V (0-255).
# Calibrated 2026-09-03 with scripts/calibrate.py against confirmed crops (visually checked
# against the raw snapshot): the black cat sits at ~95-112 average brightness (a loose
# detector box around it still drags in some bright floor/wood), the orange/white cat at
# ~142-157 — 110 sat right in between and was tipping close black-cat crops the wrong way.
IR_BRIGHTNESS_THRESHOLD = 130

# --- Color mode (daytime) ---
# Hue range (0-179 in OpenCV) considered "orange".
ORANGE_HUE_MIN = 5
ORANGE_HUE_MAX = 30
ORANGE_SAT_MIN = 60  # minimum saturation to count as orange (avoids confusing it with beige/wood)
BLACK_MAX_V = 70  # in color mode, dark pixels (regardless of hue) count as "black"


# ---------------------------------------------------------------------------
# Frigate API access
# ---------------------------------------------------------------------------

def fetch_json(url):
    """Plain GET via urllib — no extra dependencies needed, the internal port has no auth."""
    with urllib.request.urlopen(url, timeout=10) as resp:
        return json.loads(resp.read())


def fetch_bytes(url):
    with urllib.request.urlopen(url, timeout=10) as resp:
        return resp.read()


def get_events(start_epoch, end_epoch):
    """
    Fetches events from Frigate in a time window and filters in Python (camera, label,
    has_snapshot). Filtering here instead of relying on API query params avoids breaking
    the script if those parameter names change in a future Frigate update — only the JSON
    response shape needs to stay stable.
    """
    url = f"{FRIGATE_URL}/api/events?after={int(start_epoch)}&before={int(end_epoch)}&limit=500"
    events = fetch_json(url)
    return [
        e for e in events
        if e.get("camera") == CAMERA
        and e.get("label") == LABEL
        and e.get("has_snapshot")
    ]


def has_camera_coverage(start_epoch, end_epoch):
    """
    Whether Frigate has ANY recording segments for CAMERA overlapping the window.

    An empty events list means two very different things: "checked, nobody showed up" and
    "the camera wasn't even running yet" (e.g. a meal window before Frigate was started/
    deployed, or a stretch it was down). This script has no business reporting "ate: false"
    for the second case — see analyze_meal, which skips writing history for a no-events
    result when this comes back False, leaving the slot absent so the API/app report it as
    "unknown" instead of a confident miss.
    """
    url = f"{FRIGATE_URL}/api/{CAMERA}/recordings?after={int(start_epoch)}&before={int(end_epoch)}"
    try:
        segments = fetch_json(url)
    except Exception:
        # Can't even ask Frigate — don't claim to know either way.
        return False
    return bool(segments)


def get_snapshot(event):
    """
    Snapshot for the event, cropped locally to the tracked object's bounding box.

    Frigate's own crop/bbox/height query params on this endpoint only take effect while the
    event is still in progress (see the route's docstring in frigate/api/media.py) — by the
    time this script runs (well after the meal, on a schedule), the event has already ended
    and Frigate just returns the full, unmodified frame straight from disk, ignoring those
    params entirely. That silently defeated the color classifier: with two cats sharing the
    same scene, "the crop" was actually the whole kitchen floor for both of them, so their
    stats came out nearly identical. Cropping ourselves from event["data"]["box"] (the
    detector's normalized [x, y, w, h] for the object, 0-1) is what actually isolates the cat.
    """
    url = f"{FRIGATE_URL}/api/events/{event['id']}/snapshot.jpg?bbox=0"
    data = fetch_bytes(url)
    arr = np.frombuffer(data, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return None

    box = (event.get("data") or {}).get("box")
    if not box or len(box) != 4:
        return img  # no box data (e.g. still-tracked event) — fall back to the full frame

    height, width = img.shape[:2]
    x, y, w, h = box
    x1, y1 = max(int(x * width), 0), max(int(y * height), 0)
    x2, y2 = min(int((x + w) * width), width), min(int((y + h) * height), height)
    if x2 <= x1 or y2 <= y1:
        return img
    return img[y1:y2, x1:x2]


# ---------------------------------------------------------------------------
# Cat classification by color/brightness (day/IR hybrid)
# ---------------------------------------------------------------------------

def saturation_signal(s):
    """
    Summarizes a crop's HSV saturation channel into the single number that decides IR vs.
    color mode below. A high percentile rather than the median/mean — see
    SATURATION_PERCENTILE's comment for why (a loose detector box often includes a lot of
    low-saturation background, which a whole-crop average lets dominate the reading).
    """
    return float(np.percentile(s, SATURATION_PERCENTILE))


def classify_cat(img_bgr):
    """
    Returns (cat, confidence, mode) for a BGR crop of the cat.

    - "orange/white" or "black" as the identification.
    - confidence in [0, 1] — margin between the two hypotheses (0 = complete tie).
    - mode "ir" or "color", depending on whether the image was considered monochrome.

    At night the camera switches to infrared and the image turns black & white — there's
    no hue left to tell the cats apart, so the criterion switches to brightness: light fur
    (orange/white) reflects more IR than black fur.
    """
    if img_bgr is None or img_bgr.size == 0:
        return None, 0.0, "unknown"

    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)

    if saturation_signal(s) < MIN_COLOR_SATURATION:
        # --- infrared mode: decide by average brightness ---
        avg_brightness = float(np.mean(v))
        diff = abs(avg_brightness - IR_BRIGHTNESS_THRESHOLD)
        confidence = min(diff / IR_BRIGHTNESS_THRESHOLD, 1.0)
        cat = "orange/white" if avg_brightness >= IR_BRIGHTNESS_THRESHOLD else "black"
        return cat, confidence, "ir"

    # --- color mode: compares the fraction of "orange/white" vs "black" pixels ---
    orange_mask = (
        (h >= ORANGE_HUE_MIN) & (h <= ORANGE_HUE_MAX) & (s >= ORANGE_SAT_MIN)
    )
    # "white" is counted separately: low saturation but high brightness (not to be confused
    # with IR mode — we already know there's color elsewhere in the image, so genuine white
    # is reliable here)
    white_mask = (s < MIN_COLOR_SATURATION) & (v > 180)
    black_mask = v <= BLACK_MAX_V

    total = h.size
    light_fraction = float(np.count_nonzero(orange_mask | white_mask)) / total
    black_fraction = float(np.count_nonzero(black_mask)) / total

    confidence = abs(light_fraction - black_fraction)
    cat = "orange/white" if light_fraction >= black_fraction else "black"
    return cat, confidence, "color"


def event_zone(event):
    """
    Picks the relevant zone for the event. An event may pass through more than one zone
    (e.g. the cat walks across the feeder) — the first bowl zone found wins, matching what
    the UI also treats as the primary reference.
    """
    zones = event.get("zones") or []
    for z in (LEFT_BOWL, RIGHT_BOWL):
        if z in zones:
            return z
    return None


# ---------------------------------------------------------------------------
# Per-meal aggregation
# ---------------------------------------------------------------------------

def meal_window(day, time_str):
    hour, minute = map(int, time_str.split(":"))
    center = day.replace(hour=hour, minute=minute, second=0, microsecond=0)
    start = center - timedelta(minutes=WINDOW_MINUTES)
    end = center + timedelta(minutes=WINDOW_MINUTES)
    return center, start, end


def analyze_meal(center, start, end):
    """
    Fetches the window's events, classifies each one, and aggregates into per-(cat, bowl)
    "diners" — every pair whose accumulated weight (duration * confidence, summed across every
    event sharing that same cat+bowl combo) crosses MIN_DINER_WEIGHT counts as a diner. This
    matters because both cats can eat in the same window: picking a single "winner" cat and a
    single "winner" bowl independently (voting on each separately) can silently drop one cat's
    meal — e.g. if the black cat eats 60s at the right bowl and the orange/white eats 40s at the
    left bowl at the same time, an independent vote on cat and on bowl only ever reports one
    combination, even though both actually happened.

    `cat`/`bowl`/`mismatch` are kept as the top diner by weight, for whatever still expects a
    single answer (the one-line summary below); `diners` has the full picture and is what
    should be used to tell "both ate" apart from "one ate twice".
    """
    events = get_events(start.timestamp(), end.timestamp())

    details = []
    for event in events:
        zone = event_zone(event)
        try:
            img = get_snapshot(event)
            cat, confidence, mode = classify_cat(img)
        except Exception as err:
            # a missing or corrupt snapshot for one event shouldn't take down the whole report
            cat, confidence, mode = None, 0.0, f"error: {err}"

        duration = float(event.get("end_time") or event["start_time"]) - float(event["start_time"])
        details.append({
            "event_id": event["id"],
            "zone": zone,
            "estimated_cat": cat,
            "confidence": round(confidence, 2),
            "mode": mode,
            "duration_s": round(max(duration, 0), 1),
            "score": event.get("top_score") or event.get("score"),
        })

    if not details:
        return {
            "date": center.strftime("%Y-%m-%d"),
            "time": center.strftime("%H:%M"),
            "ate": False,
            "cat": None,
            "bowl": None,
            "mismatch": False,
            "diners": [],
            "events": [],
            # Internal only — stripped in main() before writing to history (see there). No
            # cat events AND no recording coverage at all means we never actually watched
            # this meal, so it shouldn't be recorded as a checked "nobody ate".
            "_no_coverage": not has_camera_coverage(start.timestamp(), end.timestamp()),
        }

    # "weight" of each event = duration * classification confidence — long, well-classified
    # events count for more than a quick pass-through or an ambiguous image.
    def event_weight(d):
        return (d["duration_s"] or 0.1) * max(d["confidence"], 0.1)

    # Only events with BOTH a known cat and a known zone can be attributed to a diner — that's
    # the pairing that actually matters (see docstring above for why voting on each separately
    # isn't enough).
    diner_weights = {}
    for d in details:
        cat, bowl = d["estimated_cat"], d["zone"]
        if cat and bowl:
            key = (cat, bowl)
            diner_weights[key] = diner_weights.get(key, 0) + event_weight(d)

    diners = [
        {
            "cat": cat,
            "bowl": bowl,
            "weight": round(weight, 1),
            "mismatch": EXPECTED_CAT.get(bowl) != cat,
        }
        for (cat, bowl), weight in diner_weights.items()
        if weight >= MIN_DINER_WEIGHT
    ]
    diners.sort(key=lambda entry: entry["weight"], reverse=True)

    if diners:
        top_cat, top_bowl, top_mismatch = diners[0]["cat"], diners[0]["bowl"], diners[0]["mismatch"]
    else:
        # Fallback for the edge case where no single event had both cat AND zone confidently
        # identified (e.g. every zone lookup missed, or every snapshot fetch failed) — best
        # effort guess from whichever partial signal exists, voting on cat and bowl separately
        # same as before.
        cat_weights, bowl_weights = {}, {}
        for d in details:
            weight = event_weight(d)
            if d["estimated_cat"]:
                cat_weights[d["estimated_cat"]] = cat_weights.get(d["estimated_cat"], 0) + weight
            if d["zone"]:
                bowl_weights[d["zone"]] = bowl_weights.get(d["zone"], 0) + weight
        top_cat = max(cat_weights, key=cat_weights.get) if cat_weights else None
        top_bowl = max(bowl_weights, key=bowl_weights.get) if bowl_weights else None
        top_mismatch = (
            top_cat is not None
            and top_bowl is not None
            and EXPECTED_CAT.get(top_bowl) != top_cat
        )

    return {
        "date": center.strftime("%Y-%m-%d"),
        "time": center.strftime("%H:%M"),
        "ate": True,
        "cat": top_cat,
        "bowl": top_bowl,
        "mismatch": top_mismatch,
        "diners": diners,
        "events": details,
    }


def format_bowl(zone):
    if zone == LEFT_BOWL:
        return "left bowl"
    if zone == RIGHT_BOWL:
        return "right bowl"
    return "unknown bowl"


def print_summary(result):
    time_str = result["time"]
    if not result["ate"]:
        if result.get("_no_coverage"):
            print(f"{time_str} — no camera coverage for this window, skipping (not writing history)")
        else:
            print(f"{time_str} — NOBODY ate")
        return

    n_events = len(result["events"])
    total_duration = sum(e["duration_s"] for e in result["events"])
    modes = {e["mode"] for e in result["events"]}
    modes_str = "/".join(sorted(modes))

    if len(result["diners"]) > 1:
        # Both cats ate in the same window — list every diner instead of picking one.
        parts = [f"{d['cat']} from the {format_bowl(d['bowl'])}" for d in result["diners"]]
        warning = (
            "  ⚠ one of them is different from the trained pattern"
            if any(d["mismatch"] for d in result["diners"])
            else ""
        )
        print(
            f"{time_str} — {' AND '.join(parts)} "
            f"({n_events} events, {total_duration:.0f}s, mode {modes_str}){warning}"
        )
        return

    cat = result["cat"] or "unidentified cat"
    bowl = format_bowl(result["bowl"]) if result["bowl"] else "unidentified bowl"
    warning = "  ⚠ different from the trained pattern" if result["mismatch"] else ""
    print(
        f"{time_str} — {cat} ate from the {bowl} "
        f"({n_events} events, {total_duration:.0f}s, mode {modes_str}){warning}"
    )


# ---------------------------------------------------------------------------
# JSON history
# ---------------------------------------------------------------------------

def load_history(path):
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def save_history(path, history):
    """
    Writes to a temp file in the same directory and atomically renames it into place
    (os.replace). Without this, a reader (the Rails app, polled every few minutes) could
    catch the file mid-write and see truncated/invalid JSON — os.replace on the same
    filesystem is atomic on POSIX, so readers only ever see the old or the new content,
    never a partial one.
    """
    directory = os.path.dirname(path) or "."
    os.makedirs(directory, exist_ok=True)
    tmp_path = f"{path}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(history, f, ensure_ascii=False, indent=2, sort_keys=True)
    os.replace(tmp_path, path)


# ---------------------------------------------------------------------------
# Schedule, manual overrides, missed-meal notifications
# ---------------------------------------------------------------------------

DEFAULT_SCHEDULE = [{"id": "morning", "time": "07:00"}, {"id": "evening", "time": "16:00"}]


def load_schedule(path):
    if not os.path.exists(path):
        return DEFAULT_SCHEDULE
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f).get("meal_times", DEFAULT_SCHEDULE)


def effective_times_for(day, schedule):
    """
    Every distinct "HH:MM" that applies on `day` (a datetime at midnight), sorted. An entry
    with no "from"/"to" is permanent (applies every day); one with both is a dated, inclusive
    range (can be a single day) — e.g. "also fed at 22:00 that one night".

    Must match ScheduleRepository#effective_times_for in
    api/app/models/schedule_repository.rb — the one piece of this feature still duplicated by
    hand across languages, since it's a small stable algorithm, not data (the data itself now
    lives in one shared file, config/schedule.json, instead of a MEAL_TIMES constant
    hardcoded separately in each language).
    """
    day_str = day.strftime("%Y-%m-%d")
    times = set()
    for entry in schedule:
        start, end = entry.get("from"), entry.get("to")
        if start and end and not (start <= day_str <= end):
            continue
        times.add(entry["time"])
    return sorted(times)


def load_overrides(path):
    if not os.path.exists(path):
        return {}
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def apply_override(result, override):
    """
    Layers a manual correction (see OverrideRepository / data/overrides.json, written by the
    Rails app's MealDetail page) on top of an auto-detected result. Keeps whatever events/
    photos the pipeline actually found — a correction shouldn't make real snapshots
    disappear from the app — but the ate/cat/bowl/mismatch/diners verdict itself comes from
    the override, and _no_coverage is forced off: a human confirming the outcome makes "did
    we even watch this window" moot. This is what makes an override stick across every future
    cron tick instead of being silently clobbered by the next run (main() used to do
    `history[key] = result` unconditionally, with no way to know a slot had been hand-corrected).
    """
    diners = override.get("diners") or []
    top = diners[0] if diners else None
    result = dict(result)
    result["ate"] = bool(override.get("ate"))
    result["cat"] = top["cat"] if top else None
    result["bowl"] = top["bowl"] if top else None
    result["mismatch"] = bool(top["mismatch"]) if top else False
    result["diners"] = diners
    result["manual_override"] = True
    result["_no_coverage"] = False
    return result


def notify_missed_meal(date_str, time_str):
    """
    Tells Rails a meal was missed so it can push a notification to subscribed phones (see
    api/app/controllers/api/internal/notifications_controller.rb) — Rails does the actual
    VAPID signing/send, not this script (see that controller's docstring for why). Wrapped so
    a delivery failure here never crashes the report; returns whether it succeeded, so the
    caller only marks the slot "notified" on success — a network hiccup just means it's
    retried on the next 15-min cron tick instead of the notification silently getting lost.
    """
    url = f"{API_URL}/api/internal/missed_meal"
    body = json.dumps({"date": date_str, "time": time_str}).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return 200 <= resp.getcode() < 300
    except Exception as err:
        print(f"  (couldn't send missed-meal notification for {time_str}: {err})")
        return False


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description="Feeder meal report, based on Frigate events.")
    parser.add_argument("--day", default=None, help="Day to analyze (YYYY-MM-DD). Defaults to today.")
    parser.add_argument("--json", action="store_true", help="Also print the result as JSON on stdout.")
    parser.add_argument("--no-history", action="store_true", help="Don't write/update the history file.")
    args = parser.parse_args()

    day = datetime.strptime(args.day, "%Y-%m-%d") if args.day else datetime.now().replace(
        hour=0, minute=0, second=0, microsecond=0
    )

    meal_times = effective_times_for(day, load_schedule(SCHEDULE_JSON))
    overrides = load_overrides(OVERRIDES_JSON)
    day_key = day.strftime("%Y-%m-%d")

    results = []
    no_coverage = {}  # time_str -> bool, kept out of `results` so --json never leaks it
    window_end = {}  # time_str -> datetime, needed later to know if a window has fully closed
    for time_str in meal_times:
        center, start, end = meal_window(day, time_str)
        window_end[time_str] = end
        result = analyze_meal(center, start, end)
        override = overrides.get(f"{day_key} {time_str}")
        if override is not None:
            result = apply_override(result, override)
        print_summary(result)
        no_coverage[time_str] = result.pop("_no_coverage", False)
        results.append(result)

    if not args.no_history:
        history = load_history(HISTORY_JSON)
        for result in results:
            key = f"{day_key} {result['time']}"
            if no_coverage[result["time"]]:
                # No camera coverage at all for this window — leave the slot absent rather
                # than persist a confident "nobody ate" (self-heals any earlier wrong entry
                # too, e.g. from before this check existed).
                history.pop(key, None)
                continue

            # Carry forward whether we already pushed a missed-meal notification for this
            # slot, so it fires at most once — not once per 15-min tick until the window
            # rolls over to the next day's history key.
            existing = history.get(key)
            result["missed_notified"] = bool(existing and existing.get("missed_notified"))

            window_closed = datetime.now() >= window_end[result["time"]]
            should_notify = (
                not result["ate"]
                and not result.get("manual_override")  # already fully explained, no need to alert
                and not result["missed_notified"]
                and window_closed
            )
            if should_notify and notify_missed_meal(result["date"], result["time"]):
                result["missed_notified"] = True

            history[key] = result
        save_history(HISTORY_JSON, history)

    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

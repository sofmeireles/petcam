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

# Fixed meal times ("HH:MM", local time) — matches the feeder's own drop schedule.
MEAL_TIMES = ["07:00", "16:00"]

# How many minutes before/after the fixed time still count as that meal.
# Cats don't eat on the dot, but neighboring meals shouldn't bleed into each other either.
WINDOW_MINUTES = 45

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

# --- Color classification thresholds (HSV, 0-255 for S and V, 0-179 for H in OpenCV) ---
# These are starting points — calibrate with scripts/calibrate.py using real snapshots of
# your own cats (see README > "Calibrating color detection").

# If the crop's median saturation is below this, the camera is assumed to be in infrared
# mode (monochrome image) and classification switches to brightness-based.
MIN_COLOR_SATURATION = 40

# --- IR mode (black & white) ---
# Orange/white fur reflects a lot of infrared and comes out bright; black fur absorbs it
# and comes out dark. IR_BRIGHTNESS_THRESHOLD is the cutoff in V (0-255).
IR_BRIGHTNESS_THRESHOLD = 110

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


def get_snapshot(event_id):
    """
    "Clean" snapshot for the event: no bounding box drawn (bounding_box=0) and already
    cropped to the object (crop=1), so the color analysis only looks at the cat itself.
    """
    url = f"{FRIGATE_URL}/api/events/{event_id}/snapshot.jpg?crop=1&bounding_box=0&height=300"
    data = fetch_bytes(url)
    arr = np.frombuffer(data, dtype=np.uint8)
    return cv2.imdecode(arr, cv2.IMREAD_COLOR)


# ---------------------------------------------------------------------------
# Cat classification by color/brightness (day/IR hybrid)
# ---------------------------------------------------------------------------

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
    median_saturation = float(np.median(s))

    if median_saturation < MIN_COLOR_SATURATION:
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
    Fetches the window's events, classifies each one, and aggregates by dominant
    cat/bowl. Returns a dict ready to be printed and saved to the history.
    """
    events = get_events(start.timestamp(), end.timestamp())

    details = []
    for event in events:
        zone = event_zone(event)
        try:
            img = get_snapshot(event["id"])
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
            "events": [],
        }

    # "weight" of each event = duration * classification confidence — long, well-classified
    # events count for more than a quick pass-through or an ambiguous image.
    cat_weights = {}
    bowl_weights = {}
    for d in details:
        weight = (d["duration_s"] or 0.1) * max(d["confidence"], 0.1)
        if d["estimated_cat"]:
            cat_weights[d["estimated_cat"]] = cat_weights.get(d["estimated_cat"], 0) + weight
        if d["zone"]:
            bowl_weights[d["zone"]] = bowl_weights.get(d["zone"], 0) + weight

    dominant_cat = max(cat_weights, key=cat_weights.get) if cat_weights else None
    dominant_bowl = max(bowl_weights, key=bowl_weights.get) if bowl_weights else None

    mismatch = (
        dominant_cat is not None
        and dominant_bowl is not None
        and EXPECTED_CAT.get(dominant_bowl) != dominant_cat
    )

    return {
        "date": center.strftime("%Y-%m-%d"),
        "time": center.strftime("%H:%M"),
        "ate": True,
        "cat": dominant_cat,
        "bowl": dominant_bowl,
        "mismatch": mismatch,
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
        print(f"{time_str} — NOBODY ate")
        return

    n_events = len(result["events"])
    total_duration = sum(e["duration_s"] for e in result["events"])
    cat = result["cat"] or "unidentified cat"
    bowl = format_bowl(result["bowl"]) if result["bowl"] else "unidentified bowl"
    modes = {e["mode"] for e in result["events"]}
    modes_str = "/".join(sorted(modes))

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

    results = []
    for time_str in MEAL_TIMES:
        center, start, end = meal_window(day, time_str)
        result = analyze_meal(center, start, end)
        results.append(result)
        print_summary(result)

    if not args.no_history:
        history = load_history(HISTORY_JSON)
        day_key = day.strftime("%Y-%m-%d")
        for result in results:
            key = f"{day_key} {result['time']}"
            history[key] = result
        save_history(HISTORY_JSON, history)

    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

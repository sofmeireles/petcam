#!/usr/bin/env python3
"""
meal_report.py — cross-references Frigate's "cat" events with the feeding schedule and
works out which cat ate from which bowl, based on the color/brightness of each event's
snapshot.

Runs inside the Frigate container, which already ships opencv and numpy:

    docker exec frigate python3 /scripts/meal_report.py                  # today
    docker exec frigate python3 /scripts/meal_report.py --day 2026-09-03

See the README for scheduling it with cron and for calibrating the thresholds below.
"""

import argparse
import fcntl
import json
import os
import sys
import tempfile
import urllib.request
from datetime import datetime, timedelta

import cv2
import numpy as np
import yaml

# ---------------------------------------------------------------------------
# CONFIG — cats, bowls and thresholds come from config/petcam.yml (see
# config/petcam.example.yml); the rest is wiring.
# ---------------------------------------------------------------------------

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
# /config inside the Frigate container; the repo's config/ when run from a checkout.
CONFIG_DIR = os.environ.get("PETCAM_CONFIG_DIR", os.path.join(SCRIPT_DIR, "..", "config"))

CLASSIFIER_VALUES = ("black", "orange/white")

# Zone names, matching config/config.yml.
LEFT_BOWL = "left_bowl"
RIGHT_BOWL = "right_bowl"


def load_settings(config_dir):
    """config_dir/petcam.yml, or the bundled petcam.example.yml when there isn't one."""
    path = os.path.join(config_dir, "petcam.yml")
    if not os.path.isfile(path):
        path = os.path.join(config_dir, "petcam.example.yml")
    with open(path, "r", encoding="utf-8") as f:
        settings = yaml.safe_load(f) or {}

    cats = settings.get("cats") or []
    problems = []
    if sorted(c.get("classifier") for c in cats) != sorted(CLASSIFIER_VALUES):
        problems.append(f"cats must be exactly one with classifier {CLASSIFIER_VALUES[0]!r} and one with {CLASSIFIER_VALUES[1]!r}")
    if sorted(c.get("bowl") for c in cats) != sorted((LEFT_BOWL, RIGHT_BOWL)):
        problems.append(f"each cat needs its own bowl: {LEFT_BOWL!r} or {RIGHT_BOWL!r}")
    if problems:
        sys.exit(f"error: invalid {path}: " + "; ".join(problems))
    return settings


SETTINGS = load_settings(CONFIG_DIR)
_report = SETTINGS.get("meal_report") or {}

# Which cat is trained to eat from which bowl. Used to flag mismatches.
EXPECTED_CAT = {cat["bowl"]: cat["classifier"] for cat in SETTINGS["cats"]}

# How many minutes before/after a scheduled time still count as that meal.
WINDOW_MINUTES = _report.get("window_minutes", 45)

# Minimum accumulated weight (duration_s * confidence, summed over every event with the same
# cat+bowl pair) for that pair to count as a "diner" of the meal. Filters out a single brief,
# low-confidence sighting.
MIN_DINER_WEIGHT = _report.get("min_diner_weight", 1.5)

# Frigate's internal, unauthenticated API. Only reachable from inside the compose network —
# port 5000 is deliberately not published to the host (see docker-compose.yml).
FRIGATE_URL = os.environ.get("FRIGATE_URL", "http://localhost:5000")
CAMERA = "feeder"
LABEL = "cat"

HISTORY_JSON = os.environ.get("MEAL_HISTORY_JSON", "/data/meals.json")
# Written by the Rails app (Settings page and manual corrections); read fresh on every run.
SCHEDULE_JSON = os.environ.get("SCHEDULE_JSON", "/data/schedule.json")
OVERRIDES_JSON = os.environ.get("OVERRIDES_JSON", "/data/overrides.json")
# Timestamps of runs where the camera was streaming — see has_camera_coverage().
HEARTBEATS_JSON = os.environ.get("HEARTBEATS_JSON", "/data/camera_heartbeats.json")
HEARTBEAT_RETENTION_DAYS = 30
# How long after a window closes a heartbeat still vouches for it (cron runs every 15 min).
HEARTBEAT_SLACK = timedelta(minutes=20)

# Rails, for missed-meal push notifications (it holds the VAPID keys).
API_URL = os.environ.get("API_URL", "http://api:80")

# --- Color classification thresholds (HSV: H is 0-179, S and V are 0-255 in OpenCV) ---
# Calibrate them for your own cats with scripts/calibrate.py (README > "Calibrating color
# detection").

# Below this saturation signal the camera is assumed to be in infrared (monochrome) mode and
# classification switches to brightness.
MIN_COLOR_SATURATION = _report.get("min_color_saturation", 40)

# Percentile used to summarize a crop's saturation. A median is dragged down by the
# low-saturation background a loose detector box includes; a high percentile instead asks
# "is there a decent patch of real color anywhere in the crop".
SATURATION_PERCENTILE = _report.get("saturation_percentile", 90)

# IR mode: light fur reflects infrared and comes out bright, black fur comes out dark.
# Cutoff on average V.
IR_BRIGHTNESS_THRESHOLD = _report.get("ir_brightness_threshold", 130)

# Color mode (daytime).
ORANGE_HUE_MIN = _report.get("orange_hue_min", 5)
ORANGE_HUE_MAX = _report.get("orange_hue_max", 30)
ORANGE_SAT_MIN = _report.get("orange_sat_min", 60)  # below this it's beige/wood, not fur
BLACK_MAX_V = _report.get("black_max_v", 70)  # dark pixels (any hue) count as "black"


# ---------------------------------------------------------------------------
# Frigate API access
# ---------------------------------------------------------------------------

def fetch_json(url):
    with urllib.request.urlopen(url, timeout=10) as resp:
        return json.loads(resp.read())


def fetch_bytes(url):
    with urllib.request.urlopen(url, timeout=10) as resp:
        return resp.read()


def get_events(start_epoch, end_epoch):
    """
    Cat events with a snapshot in the window. Filtered in Python rather than with query
    params so a renamed param in a future Frigate release can't silently break it.
    """
    url = f"{FRIGATE_URL}/api/events?after={int(start_epoch)}&before={int(end_epoch)}&limit=500"
    return [
        e for e in fetch_json(url)
        if e.get("camera") == CAMERA
        and e.get("label") == LABEL
        and e.get("has_snapshot")
    ]


def camera_is_streaming():
    try:
        stats = fetch_json(f"{FRIGATE_URL}/api/stats")
    except Exception:
        return False
    camera = (stats.get("cameras") or {}).get(CAMERA) or {}
    return (camera.get("camera_fps") or 0) > 0


def load_heartbeats(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return [float(t) for t in json.load(f)]
    except FileNotFoundError:
        return []
    except (ValueError, TypeError) as err:
        print(f"warning: ignoring unreadable {path}: {err}", file=sys.stderr)
        return []


def record_heartbeat(path, now):
    """Appends `now` to the heartbeat log if the camera is streaming right now."""
    if not camera_is_streaming():
        return
    cutoff = now.timestamp() - HEARTBEAT_RETENTION_DAYS * 86400
    beats = [t for t in load_heartbeats(path) if t >= cutoff]
    beats.append(now.timestamp())
    write_json_atomic(path, beats, indent=None)


def has_camera_coverage(start, end, heartbeats):
    """
    Whether the camera was actually watching during the window. An empty event list means
    either "nobody showed up" or "the camera was down" — only the first is a missed meal.

    Frigate only records around detections, so recording segments can't answer this for a
    window where nothing happened. Instead every run of this script logs a heartbeat while
    the camera is streaming; a heartbeat during (or shortly after) the window counts as
    coverage. Recording segments are still accepted as evidence, for windows that predate
    the heartbeat log.
    """
    lo, hi = start.timestamp(), (end + HEARTBEAT_SLACK).timestamp()
    if any(lo <= t <= hi for t in heartbeats):
        return True
    url = f"{FRIGATE_URL}/api/{CAMERA}/recordings?after={int(start.timestamp())}&before={int(end.timestamp())}"
    try:
        return bool(fetch_json(url))
    except Exception:
        return False


def get_snapshot(event):
    """
    The event's snapshot, cropped locally to the detector's bounding box.

    Frigate ignores its own crop/bbox params once an event has ended (which it always has by
    the time this runs), so without cropping here both cats' "crops" would be the whole floor.
    """
    data = fetch_bytes(f"{FRIGATE_URL}/api/events/{event['id']}/snapshot.jpg?bbox=0")
    img = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return None

    box = (event.get("data") or {}).get("box")  # normalized [x, y, w, h]
    if not box or len(box) != 4:
        return img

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
    return float(np.percentile(s, SATURATION_PERCENTILE))


def classify_cat(img_bgr):
    """
    Returns (cat, confidence, mode) for a BGR crop of a cat:
    - cat: "orange/white" or "black"
    - confidence: margin between the two hypotheses, 0 (tie) to 1
    - mode: "ir" or "color", depending on whether the image looked monochrome

    At night the camera switches to infrared and there's no hue left, so the criterion
    becomes brightness: light fur reflects more IR than black fur.
    """
    if img_bgr is None or img_bgr.size == 0:
        return None, 0.0, "unknown"

    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)

    if saturation_signal(s) < MIN_COLOR_SATURATION:
        avg_brightness = float(np.mean(v))
        diff = abs(avg_brightness - IR_BRIGHTNESS_THRESHOLD)
        confidence = min(diff / IR_BRIGHTNESS_THRESHOLD, 1.0)
        cat = "orange/white" if avg_brightness >= IR_BRIGHTNESS_THRESHOLD else "black"
        return cat, confidence, "ir"

    orange_mask = (h >= ORANGE_HUE_MIN) & (h <= ORANGE_HUE_MAX) & (s >= ORANGE_SAT_MIN)
    # White is low saturation + high brightness. Safe to trust here: we already know the
    # image has color, so this isn't IR.
    white_mask = (s < MIN_COLOR_SATURATION) & (v > 180)
    black_mask = v <= BLACK_MAX_V

    total = h.size
    light_fraction = float(np.count_nonzero(orange_mask | white_mask)) / total
    black_fraction = float(np.count_nonzero(black_mask)) / total

    confidence = abs(light_fraction - black_fraction)
    cat = "orange/white" if light_fraction >= black_fraction else "black"
    return cat, confidence, "color"


def event_zone(event):
    """The first bowl zone the event passed through, if any."""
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
    return center, center - timedelta(minutes=WINDOW_MINUTES), center + timedelta(minutes=WINDOW_MINUTES)


def classify_events(events):
    details = []
    for event in events:
        try:
            cat, confidence, mode = classify_cat(get_snapshot(event))
        except Exception as err:
            # One missing or corrupt snapshot shouldn't take down the whole report.
            cat, confidence, mode = None, 0.0, f"error: {err}"

        duration = float(event.get("end_time") or event["start_time"]) - float(event["start_time"])
        details.append({
            "event_id": event["id"],
            "zone": event_zone(event),
            "estimated_cat": cat,
            "confidence": round(confidence, 2),
            "mode": mode,
            "duration_s": round(max(duration, 0), 1),
            "score": event.get("top_score") or event.get("score"),
        })
    return details


def event_weight(detail):
    # Long, well-classified events count for more than a quick pass or an ambiguous image.
    return (detail["duration_s"] or 0.1) * max(detail["confidence"], 0.1)


def find_diners(details):
    """
    Every (cat, bowl) pair whose summed weight crosses MIN_DINER_WEIGHT, heaviest first.

    Aggregating per pair, rather than voting on cat and bowl separately, is what lets both
    cats be reported when they eat in the same window.
    """
    weights = {}
    for d in details:
        if d["estimated_cat"] and d["zone"]:
            key = (d["estimated_cat"], d["zone"])
            weights[key] = weights.get(key, 0) + event_weight(d)

    diners = [
        {"cat": cat, "bowl": bowl, "weight": round(weight, 1), "mismatch": EXPECTED_CAT.get(bowl) != cat}
        for (cat, bowl), weight in weights.items()
        if weight >= MIN_DINER_WEIGHT
    ]
    diners.sort(key=lambda entry: entry["weight"], reverse=True)
    return diners


def best_guess(details):
    """
    Fallback when no event had both a cat and a zone identified: vote on cat and bowl
    separately from whatever partial signal exists.
    """
    cat_weights, bowl_weights = {}, {}
    for d in details:
        weight = event_weight(d)
        if d["estimated_cat"]:
            cat_weights[d["estimated_cat"]] = cat_weights.get(d["estimated_cat"], 0) + weight
        if d["zone"]:
            bowl_weights[d["zone"]] = bowl_weights.get(d["zone"], 0) + weight
    cat = max(cat_weights, key=cat_weights.get) if cat_weights else None
    bowl = max(bowl_weights, key=bowl_weights.get) if bowl_weights else None
    mismatch = cat is not None and bowl is not None and EXPECTED_CAT.get(bowl) != cat
    return cat, bowl, mismatch


def summarize_meal(center, details):
    """
    Builds the history record for one meal slot from its classified events. `cat`/`bowl`/
    `mismatch` describe the top diner; `diners` has every cat that ate.
    """
    base = {"date": center.strftime("%Y-%m-%d"), "time": center.strftime("%H:%M"), "events": details}
    if not details:
        return {**base, "ate": False, "cat": None, "bowl": None, "mismatch": False, "diners": []}

    diners = find_diners(details)
    if diners:
        cat, bowl, mismatch = diners[0]["cat"], diners[0]["bowl"], diners[0]["mismatch"]
    else:
        cat, bowl, mismatch = best_guess(details)
    return {**base, "ate": True, "cat": cat, "bowl": bowl, "mismatch": mismatch, "diners": diners}


def format_bowl(zone):
    return {LEFT_BOWL: "left bowl", RIGHT_BOWL: "right bowl"}.get(zone, "unknown bowl")


def print_summary(result, covered):
    time_str = f"{result['date']} {result['time']}"
    if not result["ate"]:
        if covered:
            print(f"{time_str} — NOBODY ate")
        else:
            print(f"{time_str} — no camera coverage for this window, skipping")
        return

    n_events = len(result["events"])
    total_duration = sum(e["duration_s"] for e in result["events"])
    modes_str = "/".join(sorted({e["mode"] for e in result["events"]}))
    stats = f"({n_events} events, {total_duration:.0f}s, mode {modes_str})"

    if len(result["diners"]) > 1:
        parts = [f"{d['cat']} from the {format_bowl(d['bowl'])}" for d in result["diners"]]
        warning = "  ⚠ one of them broke the trained pattern" if any(d["mismatch"] for d in result["diners"]) else ""
        print(f"{time_str} — {' AND '.join(parts)} {stats}{warning}")
        return

    cat = result["cat"] or "unidentified cat"
    bowl = format_bowl(result["bowl"]) if result["bowl"] else "unidentified bowl"
    warning = "  ⚠ broke the trained pattern" if result["mismatch"] else ""
    print(f"{time_str} — {cat} ate from the {bowl} {stats}{warning}")


# ---------------------------------------------------------------------------
# JSON files
# ---------------------------------------------------------------------------

def write_json_atomic(path, data, indent=2):
    """
    Writes to a unique temp file in the same directory, then renames it into place, so
    readers (the Rails app) only ever see the old or the new content.
    """
    directory = os.path.dirname(path) or "."
    os.makedirs(directory, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=directory, prefix=f".{os.path.basename(path)}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=indent, sort_keys=True)
        os.chmod(tmp_path, 0o644)
        os.replace(tmp_path, path)
    except BaseException:
        os.unlink(tmp_path)
        raise


def load_history(path):
    """
    Unlike the other files, a corrupt history is fatal: carrying on would overwrite it
    with just this run's results.
    """
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}
    except ValueError as err:
        sys.exit(f"error: {path} is not valid JSON ({err}); refusing to overwrite it")


def load_optional_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default
    except ValueError as err:
        print(f"warning: ignoring unreadable {path}: {err}", file=sys.stderr)
        return default


# ---------------------------------------------------------------------------
# Schedule, manual overrides, missed-meal notifications
# ---------------------------------------------------------------------------

DEFAULT_SCHEDULE = [{"id": "morning", "time": "07:00"}, {"id": "evening", "time": "16:00"}]


def load_schedule(path):
    return load_optional_json(path, {}).get("meal_times", DEFAULT_SCHEDULE)


def effective_times_for(day, schedule):
    """
    Every distinct "HH:MM" that applies on `day`, sorted. An entry without "from"/"to"
    applies every day; one with both applies on that inclusive date range.

    Must match ScheduleRepository#effective_times_for in api/app/models/schedule_repository.rb.
    """
    day_str = day.strftime("%Y-%m-%d")
    times = set()
    for entry in schedule:
        start, end = entry.get("from"), entry.get("to")
        if start and end and not (start <= day_str <= end):
            continue
        times.add(entry["time"])
    return sorted(times)


def slots_to_check(day, schedule, include_late_previous_day):
    """
    (center, start, end) for every meal window to analyze. In the default "today" mode this
    also includes yesterday's windows that ran past midnight (e.g. a 23:30 meal), which would
    otherwise never be finalized.
    """
    slots = [meal_window(day, t) for t in effective_times_for(day, schedule)]
    if include_late_previous_day:
        previous = day - timedelta(days=1)
        late = [meal_window(previous, t) for t in effective_times_for(previous, schedule)]
        slots = [s for s in late if s[2] > day] + slots
    return slots


def apply_override(result, override):
    """
    Layers a manual correction (written by the app's meal detail page) over an auto-detected
    result. Keeps the detected events so their photos stay visible, but the verdict comes from
    the override. Re-applied on every run so the correction is never clobbered.
    """
    diners = override.get("diners") or []
    top = diners[0] if diners else None
    return {
        **result,
        "ate": bool(override.get("ate")),
        "cat": top["cat"] if top else None,
        "bowl": top["bowl"] if top else None,
        "mismatch": bool(top["mismatch"]) if top else False,
        "diners": diners,
        "manual_override": True,
    }


def notify_missed_meal(date_str, time_str):
    """
    Asks Rails to push a missed-meal notification. Returns whether it worked, so a failure is
    simply retried on the next run.
    """
    body = json.dumps({"date": date_str, "time": time_str}).encode("utf-8")
    req = urllib.request.Request(
        f"{API_URL}/api/internal/missed_meal",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return 200 <= resp.getcode() < 300
    except Exception as err:
        print(f"  (couldn't send missed-meal notification for {date_str} {time_str}: {err})")
        return False


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def acquire_lock(path):
    """
    Holds an exclusive lock for the rest of the process, so a slow run and the next cron tick
    can't both rewrite the history. Returns None if another run already holds it.
    """
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    handle = open(path, "w")
    try:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        handle.close()
        return None
    return handle


def analyze_slot(center, start, end, overrides, heartbeats):
    """Returns (result, covered), or None if Frigate couldn't be queried for this slot."""
    try:
        details = classify_events(get_events(start.timestamp(), end.timestamp()))
    except Exception as err:
        print(f"{center:%Y-%m-%d %H:%M} — couldn't fetch events from Frigate ({err}), skipping")
        return None

    result = summarize_meal(center, details)
    covered = bool(details) or has_camera_coverage(start, end, heartbeats)

    override = overrides.get(f"{result['date']} {result['time']}")
    if override is not None:
        result = apply_override(result, override)
        covered = True  # a human confirmed the outcome
    return result, covered


def record_result(history, result, covered, window_end, now):
    key = f"{result['date']} {result['time']}"
    if not covered:
        # Never watched this window: leave it absent (the app shows "no data") rather than
        # recording a confident "nobody ate".
        history.pop(key, None)
        return

    # Carry forward the notified flag so a missed meal is pushed at most once.
    existing = history.get(key) or {}
    result["missed_notified"] = bool(existing.get("missed_notified"))

    should_notify = (
        not result["ate"]
        and not result.get("manual_override")
        and not result["missed_notified"]
        and now >= window_end
    )
    if should_notify and notify_missed_meal(result["date"], result["time"]):
        result["missed_notified"] = True

    history[key] = result


def main():
    parser = argparse.ArgumentParser(description="Feeder meal report, based on Frigate events.")
    parser.add_argument("--day", default=None, help="Day to analyze (YYYY-MM-DD). Defaults to today.")
    parser.add_argument("--json", action="store_true", help="Also print the results as JSON.")
    parser.add_argument("--no-history", action="store_true", help="Don't update the history file.")
    args = parser.parse_args()

    lock = None
    if not args.no_history:
        lock = acquire_lock(f"{HISTORY_JSON}.lock")
        if lock is None:
            print("another meal_report.py run is in progress, exiting")
            return

    now = datetime.now()
    if args.day:
        day = datetime.strptime(args.day, "%Y-%m-%d")
    else:
        day = now.replace(hour=0, minute=0, second=0, microsecond=0)
        if not args.no_history:
            record_heartbeat(HEARTBEATS_JSON, now)

    schedule = load_schedule(SCHEDULE_JSON)
    overrides = load_optional_json(OVERRIDES_JSON, {})
    heartbeats = load_heartbeats(HEARTBEATS_JSON)
    history = None if args.no_history else load_history(HISTORY_JSON)

    results = []
    for center, start, end in slots_to_check(day, schedule, include_late_previous_day=not args.day):
        if start > now:
            continue  # hasn't started yet
        analyzed = analyze_slot(center, start, end, overrides, heartbeats)
        if analyzed is None:
            continue
        result, covered = analyzed
        print_summary(result, covered)
        results.append(result)
        if history is not None:
            record_result(history, result, covered, end, now)

    if history is not None:
        write_json_atomic(HISTORY_JSON, history)

    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

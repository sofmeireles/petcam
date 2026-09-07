#!/usr/bin/env python3
"""
calibrate.py — helps pick the thresholds used in meal_report.py (MIN_COLOR_SATURATION,
IR_BRIGHTNESS_THRESHOLD, etc.) from real "cat" events already recorded by Frigate.

Runs inside the container:

    docker exec frigate python3 /scripts/calibrate.py
    docker exec frigate python3 /scripts/calibrate.py --n 30 --save /data/calibration

For each of the last N cat events, prints:
  - the zone it was detected in (left/right bowl)
  - the crop's saturation signal (decides whether the classifier goes color or IR mode —
    see meal_report.saturation_signal())
  - average brightness (used in IR mode)
  - the fraction of "orange" hue pixels (used in color mode)
  - the classifier's current verdict (reuses meal_report.classify_cat)

Looking at these numbers next to the snapshot (use --save to keep them and open them on
the Mac) is the fastest way to tune the thresholds to your actual cats.
"""

import argparse
import os
import sys

import cv2
import numpy as np

# Reuses the config and functions already written in meal_report.py, so the two scripts
# never drift apart on thresholds by accident.
sys.path.insert(0, os.path.dirname(__file__))
from meal_report import (  # noqa: E402
    CAMERA,
    FRIGATE_URL,
    LABEL,
    MIN_COLOR_SATURATION,
    ORANGE_HUE_MAX,
    ORANGE_HUE_MIN,
    classify_cat,
    event_zone,
    fetch_json,
    get_snapshot,
    saturation_signal,
)


def get_recent_events(n):
    """Last N "cat" events on the feeder camera, most recent first."""
    url = f"{FRIGATE_URL}/api/events?limit={n * 3}"  # margin for the filter below
    events = fetch_json(url)
    filtered = [
        e for e in events
        if e.get("camera") == CAMERA and e.get("label") == LABEL and e.get("has_snapshot")
    ]
    return filtered[:n]


def main():
    parser = argparse.ArgumentParser(description="Inspect cat events to calibrate color detection.")
    parser.add_argument("--n", type=int, default=20, help="How many recent events to analyze (default: 20).")
    parser.add_argument("--save", default=None, help="Folder to save the crops (.jpg) for visual inspection.")
    args = parser.parse_args()

    if args.save:
        os.makedirs(args.save, exist_ok=True)

    events = get_recent_events(args.n)
    if not events:
        print("No 'cat' events yet — let Frigate detect a few first.")
        return

    print(f"{'event':<10} {'zone':<14} {'sat':>8} {'bright':>7} {'%orange':>8} {'verdict':<18} mode")
    print("-" * 88)

    for event in events:
        zone = event_zone(event) or "-"
        try:
            img = get_snapshot(event)
        except Exception as err:
            print(f"{event['id']:<10} {zone:<14} (failed to fetch snapshot: {err})")
            continue

        if img is None or img.size == 0:
            print(f"{event['id']:<10} {zone:<14} (empty/corrupt snapshot)")
            continue

        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        h, s, v = cv2.split(hsv)
        sat_signal = saturation_signal(s)
        avg_brightness = float(np.mean(v))
        orange_mask = (h >= ORANGE_HUE_MIN) & (h <= ORANGE_HUE_MAX)
        orange_fraction = float(np.count_nonzero(orange_mask)) / h.size

        cat, confidence, mode = classify_cat(img)
        verdict = f"{cat} ({confidence:.2f})" if cat else "?"

        ir_flag = " [IR]" if sat_signal < MIN_COLOR_SATURATION else ""
        print(
            f"{event['id']:<10} {zone:<14} {sat_signal:>8.1f} {avg_brightness:>7.1f} "
            f"{orange_fraction * 100:>7.1f}% {verdict:<18} {mode}{ir_flag}"
        )

        if args.save:
            # cat can be "orange/white" — the "/" would otherwise be read as a path separator
            # by cv2.imwrite, silently failing (returns False) because "orange/" doesn't exist
            # as a subfolder under args.save.
            safe_cat = (cat or "unknown").replace("/", "-")
            path = os.path.join(args.save, f"{event['id']}_{zone}_{safe_cat}.jpg")
            if not cv2.imwrite(path, img):
                print(f"  (failed to save crop to {path})")

    if args.save:
        print(f"\nCrops saved to: {args.save}")

    print(
        "\nTip: if many night events aren't flagged [IR] when they should be, lower "
        "MIN_COLOR_SATURATION in meal_report.py. If IR-mode verdicts consistently swap the two "
        "cats, adjust IR_BRIGHTNESS_THRESHOLD to sit between each cat's typical average brightness."
    )


if __name__ == "__main__":
    main()

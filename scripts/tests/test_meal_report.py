import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from unittest import mock

import cv2
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import meal_report as mr  # noqa: E402


def solid_bgr(h, s, v, size=40):
    hsv = np.full((size, size, 3), (h, s, v), dtype=np.uint8)
    return cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)


def detail(cat, zone, duration=10.0, confidence=0.8):
    return {
        "event_id": f"{cat}-{zone}",
        "zone": zone,
        "estimated_cat": cat,
        "confidence": confidence,
        "mode": "color",
        "duration_s": duration,
        "score": 0.9,
    }


class ClassifyCatTest(unittest.TestCase):
    def test_orange_in_color_mode(self):
        cat, confidence, mode = mr.classify_cat(solid_bgr(15, 200, 200))
        self.assertEqual((cat, mode), ("orange/white", "color"))
        self.assertGreater(confidence, 0.5)

    def test_black_in_color_mode(self):
        img = solid_bgr(15, 200, 200)
        img[:, : img.shape[1] * 3 // 4] = 0  # mostly black, with a patch of color
        cat, _, mode = mr.classify_cat(img)
        self.assertEqual((cat, mode), ("black", "color"))

    def test_ir_mode_uses_brightness(self):
        self.assertEqual(mr.classify_cat(solid_bgr(0, 0, 200))[::2], ("orange/white", "ir"))
        self.assertEqual(mr.classify_cat(solid_bgr(0, 0, 60))[::2], ("black", "ir"))

    def test_empty_image(self):
        self.assertEqual(mr.classify_cat(None), (None, 0.0, "unknown"))


class AggregationTest(unittest.TestCase):
    def test_both_cats_eating_at_once_are_both_diners(self):
        details = [detail("black", "right_bowl", 60), detail("orange/white", "left_bowl", 40)]
        diners = mr.find_diners(details)
        self.assertEqual([(d["cat"], d["bowl"]) for d in diners], [("black", "right_bowl"), ("orange/white", "left_bowl")])
        self.assertFalse(any(d["mismatch"] for d in diners))

    def test_brief_sighting_is_not_a_diner(self):
        self.assertEqual(mr.find_diners([detail("black", "left_bowl", 1, 0.3)]), [])

    def test_mismatch_flagged(self):
        [diner] = mr.find_diners([detail("black", "left_bowl", 30)])
        self.assertTrue(diner["mismatch"])

    def test_summary_falls_back_to_partial_signal(self):
        center = datetime(2026, 9, 3, 7, 0)
        result = mr.summarize_meal(center, [detail("black", None, 5), detail(None, "right_bowl", 5)])
        self.assertTrue(result["ate"])
        self.assertEqual((result["cat"], result["bowl"], result["diners"]), ("black", "right_bowl", []))

    def test_summary_without_events(self):
        result = mr.summarize_meal(datetime(2026, 9, 3, 7, 0), [])
        self.assertFalse(result["ate"])
        self.assertEqual((result["date"], result["time"]), ("2026-09-03", "07:00"))


class ScheduleTest(unittest.TestCase):
    SCHEDULE = [
        {"time": "07:00"},
        {"time": "16:00"},
        {"time": "23:30", "from": "2026-09-05", "to": "2026-09-05"},
    ]

    def test_dated_entries_only_apply_in_range(self):
        self.assertEqual(mr.effective_times_for(datetime(2026, 9, 4), self.SCHEDULE), ["07:00", "16:00"])
        self.assertEqual(mr.effective_times_for(datetime(2026, 9, 5), self.SCHEDULE), ["07:00", "16:00", "23:30"])

    def test_windows_crossing_midnight_are_checked_the_next_day(self):
        slots = mr.slots_to_check(datetime(2026, 9, 6), self.SCHEDULE, include_late_previous_day=True)
        centers = [center for center, _, _ in slots]
        self.assertEqual(centers, [datetime(2026, 9, 5, 23, 30), datetime(2026, 9, 6, 7, 0), datetime(2026, 9, 6, 16, 0)])

    def test_explicit_day_does_not_include_previous_day(self):
        slots = mr.slots_to_check(datetime(2026, 9, 6), self.SCHEDULE, include_late_previous_day=False)
        self.assertEqual(len(slots), 2)


class CoverageTest(unittest.TestCase):
    def setUp(self):
        self.start = datetime(2026, 9, 3, 6, 15)
        self.end = datetime(2026, 9, 3, 7, 45)

    @mock.patch.object(mr, "fetch_json", return_value=[])
    def test_heartbeat_in_window_counts(self, _):
        beat = (self.start + timedelta(minutes=30)).timestamp()
        self.assertTrue(mr.has_camera_coverage(self.start, self.end, [beat]))

    @mock.patch.object(mr, "fetch_json", return_value=[])
    def test_heartbeat_shortly_after_window_counts(self, _):
        beat = (self.end + timedelta(minutes=10)).timestamp()
        self.assertTrue(mr.has_camera_coverage(self.start, self.end, [beat]))

    @mock.patch.object(mr, "fetch_json", return_value=[])
    def test_no_heartbeat_and_no_recordings(self, _):
        beat = (self.start - timedelta(hours=3)).timestamp()
        self.assertFalse(mr.has_camera_coverage(self.start, self.end, [beat]))

    @mock.patch.object(mr, "fetch_json", return_value=[{"id": "segment"}])
    def test_recordings_still_count(self, _):
        self.assertTrue(mr.has_camera_coverage(self.start, self.end, []))


class RecordResultTest(unittest.TestCase):
    def setUp(self):
        self.end = datetime(2026, 9, 3, 7, 45)
        self.missed = mr.summarize_meal(datetime(2026, 9, 3, 7, 0), [])

    def test_uncovered_slot_is_removed(self):
        history = {"2026-09-03 07:00": {"ate": False}}
        mr.record_result(history, dict(self.missed), False, self.end, self.end)
        self.assertEqual(history, {})

    @mock.patch.object(mr, "notify_missed_meal", return_value=True)
    def test_missed_meal_notified_once_after_window_closes(self, notify):
        history = {}
        mr.record_result(history, dict(self.missed), True, self.end, self.end - timedelta(minutes=1))
        notify.assert_not_called()

        mr.record_result(history, dict(self.missed), True, self.end, self.end)
        mr.record_result(history, dict(self.missed), True, self.end, self.end + timedelta(minutes=15))
        notify.assert_called_once_with("2026-09-03", "07:00")
        self.assertTrue(history["2026-09-03 07:00"]["missed_notified"])

    @mock.patch.object(mr, "notify_missed_meal", return_value=True)
    def test_override_suppresses_notification(self, notify):
        result = mr.apply_override(self.missed, {"ate": False, "diners": []})
        mr.record_result({}, result, True, self.end, self.end)
        notify.assert_not_called()


class SettingsTest(unittest.TestCase):
    def write_config(self, d, text):
        with open(os.path.join(d, "petcam.yml"), "w") as f:
            f.write(text)

    def test_falls_back_to_the_example(self):
        settings = mr.load_settings(os.path.join(os.path.dirname(__file__), "..", "..", "config"))
        self.assertEqual({c["classifier"] for c in settings["cats"]}, {"black", "orange/white"})

    def test_reads_petcam_yml(self):
        with tempfile.TemporaryDirectory() as d:
            self.write_config(d, "cats:\n  - {classifier: black, bowl: left_bowl}\n  - {classifier: orange/white, bowl: right_bowl}\n")
            settings = mr.load_settings(d)
        self.assertEqual(settings["cats"][0]["bowl"], "left_bowl")

    def test_rejects_two_cats_on_one_bowl(self):
        with tempfile.TemporaryDirectory() as d:
            self.write_config(d, "cats:\n  - {classifier: black, bowl: left_bowl}\n  - {classifier: orange/white, bowl: left_bowl}\n")
            with self.assertRaises(SystemExit):
                mr.load_settings(d)


class FilesTest(unittest.TestCase):
    def test_corrupt_history_aborts(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            f.write("{not json")
        self.addCleanup(os.unlink, f.name)
        with self.assertRaises(SystemExit):
            mr.load_history(f.name)

    def test_write_json_atomic_round_trip(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "meals.json")
            mr.write_json_atomic(path, {"a": 1})
            with open(path) as f:
                self.assertEqual(json.load(f), {"a": 1})
            self.assertEqual(os.listdir(d), ["meals.json"])

    def test_lock_is_exclusive(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "meals.json.lock")
            first = mr.acquire_lock(path)
            self.addCleanup(first.close)
            self.assertIsNotNone(first)
            self.assertIsNone(mr.acquire_lock(path))


if __name__ == "__main__":
    unittest.main()

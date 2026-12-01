#!/usr/bin/env python3
"""Unit tests for scripts/fasting.py."""
import contextlib
import io
import json
import shutil
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import fasting


class TestFastingStatus(unittest.TestCase):
    def setUp(self):
        self.tmpdir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmpdir)
        self.days_dir = self.tmpdir / "days"
        self.days_dir.mkdir()
        self.config_path = self.tmpdir / "config.json"
        self._original = (fasting.DAYS_DIR, fasting.CONFIG)
        fasting.DAYS_DIR = self.days_dir
        fasting.CONFIG = self.config_path
        self.addCleanup(self._restore_paths)

    def _restore_paths(self):
        fasting.DAYS_DIR, fasting.CONFIG = self._original

    def _write_config(self, config):
        self.config_path.write_text(json.dumps(config), encoding="utf-8")

    def _write_day(self, filename, record):
        (self.days_dir / filename).write_text(json.dumps(record), encoding="utf-8")

    def _run_main(self, *args):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            fasting.main(list(args))
        return output.getvalue()

    def test_status_allows_eating_at_exact_16_hour_boundary(self):
        result = fasting.fasting_status(
            "2026-09-21T19:30:00+08:00",
            16,
            datetime.fromisoformat("2026-09-22T11:30:00+08:00"),
        )
        self.assertTrue(result["canEat"])
        self.assertEqual(result["nextEatAt"], "2026-09-22T11:30:00+08:00")
        self.assertEqual(result["elapsedMinutes"], 960)
        self.assertEqual(result["remainingMinutes"], 0)

    def test_status_reports_remaining_time_before_boundary(self):
        result = fasting.fasting_status(
            "2026-09-21T19:30:00+08:00",
            16,
            datetime.fromisoformat("2026-09-22T10:15:00+08:00"),
        )
        self.assertFalse(result["canEat"])
        self.assertEqual(result["elapsedMinutes"], 885)
        self.assertEqual(result["remainingMinutes"], 75)
        self.assertEqual(result["nextEatAt"], "2026-09-22T11:30:00+08:00")

    def test_latest_intake_uses_latest_timestamp_across_days(self):
        records = [
            {"date": "2026-09-20", "fasting": {"lastCaloricIntakeAt": "2026-09-20T21:00:00+08:00"}},
            {"date": "2026-09-21", "fasting": {"lastCaloricIntakeAt": "2026-09-21T19:30:00+08:00"}},
        ]
        self.assertEqual(fasting.latest_intake_at(records), "2026-09-21T19:30:00+08:00")

    def test_latest_intake_returns_none_when_history_has_no_timestamp(self):
        self.assertIsNone(fasting.latest_intake_at([{"date": "2026-09-21", "meals": {}}]))

    def test_main_prints_waiting_message(self):
        self._write_config({"fasting": {"hours": 16}})
        self._write_day(
            "2026-09-21.json",
            {"date": "2026-09-21", "fasting": {"lastCaloricIntakeAt": "2026-09-21T19:30:00+08:00"}},
        )
        output = self._run_main("--at", "2026-09-22T10:15:00+08:00")
        self.assertIn("还需 1 小时 15 分", output)
        self.assertIn("11:30 后可以进食", output)

    def test_main_rejects_non_positive_hours(self):
        self._write_config({"fasting": {"hours": 0}})
        with self.assertRaises(SystemExit):
            self._run_main("--at", "2026-09-22T10:15:00+08:00")

    def test_main_rejects_malformed_persisted_timestamp(self):
        self._write_config({"fasting": {"hours": 16}})
        self._write_day(
            "2026-09-21.json",
            {"date": "2026-09-21", "fasting": {"lastCaloricIntakeAt": "not-a-time"}},
        )
        with self.assertRaises(SystemExit):
            self._run_main("--at", "2026-09-22T10:15:00+08:00")


if __name__ == "__main__":
    unittest.main()

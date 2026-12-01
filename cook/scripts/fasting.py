#!/usr/bin/env python3
"""Read cook day records and report whether the fasting interval has elapsed."""
import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DAYS_DIR = ROOT / "data" / "days"
CONFIG = ROOT / "data" / "config.json"
CST = timezone(timedelta(hours=8))


def fail(message):
    print(f"ERROR: {message}", file=sys.stderr)
    raise SystemExit(1)


def parse_timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if parsed.tzinfo and parsed.utcoffset() is not None else None


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        fail(f"找不到文件：{path}")
    except json.JSONDecodeError as e:
        fail(f"{path} 不是合法 JSON：{e}")


def load_records():
    records = []
    for path in sorted(DAYS_DIR.glob("*.json")):
        record = read_json(path)
        if not isinstance(record, dict):
            fail(f"{path} 顶层应为对象。")
        raw = record.get("fasting", {}).get("lastCaloricIntakeAt") if isinstance(record.get("fasting"), dict) else None
        if raw is not None and parse_timestamp(raw) is None:
            fail(f"{path} 的 fasting.lastCaloricIntakeAt 不是带时区的合法 ISO 时间。")
        records.append(record)
    return records


def fasting_hours():
    cfg = read_json(CONFIG)
    fasting = cfg.get("fasting") if isinstance(cfg, dict) else None
    hours = fasting.get("hours") if isinstance(fasting, dict) else None
    if not isinstance(hours, (int, float)) or isinstance(hours, bool) or hours <= 0:
        fail("config.json 的 fasting.hours 应为大于 0 的数字。")
    return hours


def latest_intake_at(records):
    values = [
        record["fasting"]["lastCaloricIntakeAt"]
        for record in records
        if isinstance(record.get("fasting"), dict) and "lastCaloricIntakeAt" in record["fasting"]
    ]
    valid = [value for value in values if parse_timestamp(value)]
    return max(valid, key=lambda value: parse_timestamp(value)) if valid else None


def fasting_status(last_intake_at, hours, now):
    start = parse_timestamp(last_intake_at)
    if start is None:
        raise ValueError("lastCaloricIntakeAt must be an offset-aware ISO timestamp")
    next_eat = start + timedelta(hours=hours)
    elapsed = max(0, int((now - start).total_seconds() // 60))
    remaining = max(0, int((next_eat - now).total_seconds() // 60))
    return {
        "lastIntakeAt": start.isoformat(timespec="seconds"),
        "nextEatAt": next_eat.isoformat(timespec="seconds"),
        "canEat": now >= next_eat,
        "elapsedMinutes": elapsed,
        "remainingMinutes": remaining,
    }


def format_time(value):
    return parse_timestamp(value).strftime("%Y-%m-%d %H:%M")


def format_remaining(minutes):
    return f"{minutes // 60} 小时 {minutes % 60} 分"


def main(argv=None):
    parser = argparse.ArgumentParser(description="查询 16+8 禁食是否结束。")
    parser.add_argument("--at", help="用带时区的 ISO 时间代替当前时间，供测试或回查。")
    args = parser.parse_args(argv)

    now = datetime.now(CST)
    if args.at:
        now = parse_timestamp(args.at)
        if now is None:
            fail("--at 必须是带时区的合法 ISO 时间。")

    hours = fasting_hours()
    start = latest_intake_at(load_records())
    if start is None:
        print("尚未记录上一次进食时间，无法判断是否结束禁食。")
        return

    status = fasting_status(start, hours, now)
    if status["canEat"]:
        print(
            f"可以进食：已禁食 {format_remaining(status['elapsedMinutes'])}"
            f"（上次进食 {format_time(status['lastIntakeAt'])}，"
            f"下一次可进食 {format_time(status['nextEatAt'])}）。"
        )
        return
    print(
        f"暂时建议继续禁食：已禁食 {format_remaining(status['elapsedMinutes'])}，"
        f"还需 {format_remaining(status['remainingMinutes'])}，"
        f"{format_time(status['nextEatAt'])} 后可以进食。"
    )


if __name__ == "__main__":
    main()

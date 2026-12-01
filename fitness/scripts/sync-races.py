#!/usr/bin/env python3
"""Sync race expenses from the ledger project into data/races.json.

Reads the ledger repo's data/days/*.json, groups every record tagged
`赛事:<比赛名>` by race name, and writes a fee registry consumed by the web
dashboard (total cost + itemized breakdown). The ledger repo remains the single
source of truth for money; this file is only a read-only sync cache.

Ledger repo path is configurable via LEDGER_HOME (default ~/Documents/dev/github/ledger).

Usage:
    python3 scripts/sync-races.py           # sync and write data/races.json
    python3 scripts/sync-races.py --dry-run # print what would be written
"""
import argparse
import glob
import json
import os
import sys
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RACES = os.path.join(ROOT, "data", "races.json")
# ledger 与本项目同属一个 agent 仓库目录：默认取相对路径（../ledger），
# 不写死用户主目录；需要覆盖时用 LEDGER_HOME 环境变量。
LEDGER_DEFAULT = os.path.normpath(os.path.join(ROOT, "..", "ledger"))
LEDGER = os.environ.get("LEDGER_HOME") or LEDGER_DEFAULT
TAG_PREFIX = "赛事:"


def warn(msg):
    print(f"WARN: {msg}", file=sys.stderr)


def ledger_days_dir():
    return os.path.join(LEDGER, "data", "days")


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def collect_race_records():
    """Return {race_name: [ledger records...]} grouped by `赛事:` tag."""
    days_dir = ledger_days_dir()
    if not os.path.isdir(days_dir):
        warn(f"ledger 仓库不存在或没有 data/days/：{days_dir}（跳过同步，保留原 races.json）。")
        return None

    races = {}
    files = sorted(glob.glob(os.path.join(days_dir, "*.json")))
    for path in files:
        try:
            day = read_json(path)
        except (json.JSONDecodeError, OSError) as e:
            warn(f"跳过无法解析的 ledger 文件 {path}：{e}")
            continue
        for rec in day.get("records", []):
            for tag in rec.get("tags", []):
                if isinstance(tag, str) and tag.startswith(TAG_PREFIX):
                    name = tag[len(TAG_PREFIX):].strip()
                    if not name:
                        continue
                    races.setdefault(name, []).append(rec)
                    break  # 一条记录只归一场比赛（首个赛事标签）
    return races


def build_registry(races):
    """Convert grouped records into the registry shape, netting refunds."""
    out = {}
    for name, recs in sorted(races.items()):
        total = 0
        items = []
        for rec in recs:
            rtype = rec.get("type", "expense")
            amount = rec.get("amount_cents", 0)
            if not isinstance(amount, int):
                continue
            signed = amount if rtype != "refund" else -amount
            total += signed
            items.append({
                "date": rec.get("date", ""),
                "category": rec.get("category", []),
                "type": rtype,
                "amountCents": signed,
                "note": rec.get("note", ""),
            })
        items.sort(key=lambda x: x["date"])
        out[name] = {"totalCents": total, "items": items}
    return out


def main():
    parser = argparse.ArgumentParser(description="从 ledger 同步赛事费用到 data/races.json。")
    parser.add_argument("--dry-run", action="store_true", help="只打印，不写文件。")
    args = parser.parse_args()

    grouped = collect_race_records()
    if grouped is None:
        return 0
    registry = build_registry(grouped)
    payload = {
        "syncedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "races": registry,
    }
    content = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"

    if args.dry_run:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    with open(RACES, "w", encoding="utf-8") as f:
        f.write(content)
    total = sum(r["totalCents"] for r in registry.values())
    print(f"OK: 已同步 {len(registry)} 场比赛（净支出合计 {total} 分 = ¥{total / 100:.2f}）-> {RACES}")


if __name__ == "__main__":
    sys.exit(main())

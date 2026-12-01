#!/usr/bin/env python3
"""训记 → 本地 训练数据定时同步脚本（自动化，无 LLM）。

每天早上拉取前一天（或指定日期）的训记完整训练数据（--full），
复用 scripts/train.py 的鉴权/限频/缓存逻辑，写入 data/cache/train/YYYY-MM-DD.full.json。

用法:
  python3 scripts/sync-train-daily.py                    # 同步昨天（已缓存则跳过）
  python3 scripts/sync-train-daily.py --date 2026-11-28  # 同步指定日期
  python3 scripts/sync-train-daily.py --refresh          # 忽略已有缓存强制重新拉取
"""
import argparse
import datetime
import json
import os
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
TRAIN_PY = os.path.join(SCRIPT_DIR, "train.py")
CACHE_DIR = os.path.join(PROJECT_ROOT, "data", "cache", "train")


def yesterday_str():
    return (datetime.datetime.now().astimezone().date() - datetime.timedelta(days=1)).isoformat()


def load_cached_full(date_str):
    path = os.path.join(CACHE_DIR, f"{date_str}.full.json")
    if not os.path.isfile(path):
        return None
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def summarize_trains(trains):
    if not trains:
        return "无训练记录"
    parts = []
    for t in trains:
        title = (t.get("title") or "").strip() or "未命名训练"
        start, end = t.get("start"), t.get("end")
        dur = f"{int((end - start) / 60000)}m" if start and end and end >= start else ""
        moves = t.get("movements") or []
        done_sets = sum(
            1
            for m in moves
            for s in (m.get("sets") or [])
            if s.get("done")
        )
        detail = " / ".join(x for x in (dur, f"{len(moves)}动作{done_sets}组" if moves else "") if x)
        parts.append(f"{title}({detail})" if detail else title)
    return "；".join(parts)


def cmd_sync(date_str=None, refresh=False, run_build=False):
    date_str = date_str or yesterday_str()

    if not refresh:
        cached = load_cached_full(date_str)
        if cached is not None:
            at = (cached.get("fetched_at_iso") or "")[:16].replace("T", " ")
            trains = (cached.get("payload") or {}).get("trains") or []
            print(
                f"SKIP {date_str}: 本地已有完整训练缓存"
                + (f"（{at}）" if at else "")
                + f"，共 {len(trains)} 条：{summarize_trains(trains)}"
            )
            return 0

    cmd = [sys.executable, TRAIN_PY, "query", "--date", date_str, "--full"]
    if refresh:
        cmd.append("--refresh")

    try:
        r = subprocess.run(
            cmd, cwd=PROJECT_ROOT, capture_output=True, text=True, timeout=55
        )
    except subprocess.TimeoutExpired:
        print(f"SYNC_ERR {date_str}: train.py 调用超时（>55s）")
        return 1

    if r.returncode != 0:
        err = (r.stderr or r.stdout or "").strip()
        print(f"SYNC_ERR {date_str}: train.py 失败: {err}")
        return 1

    cached = load_cached_full(date_str)
    trains = (cached.get("payload") or {}).get("trains") or [] if cached else []
    print(f"SYNC_OK {date_str}: 已同步完整训练数据（{len(trains)} 条）：{summarize_trains(trains)}")

    if run_build:
        build_py = os.path.join(SCRIPT_DIR, "build.py")
        br = subprocess.run([sys.executable, build_py], cwd=PROJECT_ROOT)
        if br.returncode != 0:
            print(f"WARN {date_str}: build.py 返回非零退出码 {br.returncode}")
    return 0


def main():
    p = argparse.ArgumentParser(description="训记 → 本地 每日训练数据同步")
    p.add_argument("--date", help="指定日期 YYYY-MM-DD（默认昨天）")
    p.add_argument("--refresh", action="store_true", help="忽略本地缓存强制重新拉取")
    p.add_argument("--build", action="store_true", help="同步成功后自动执行 build.py 刷新看板")
    args = p.parse_args()
    return cmd_sync(date_str=args.date, refresh=args.refresh, run_build=args.build)


if __name__ == "__main__":
    sys.exit(main())

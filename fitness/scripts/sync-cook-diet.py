#!/usr/bin/env python3
"""cook → 训记 饮食同步脚本（自动化，无 LLM）。

把 cook 项目当天（或指定日期）的饮食记录转成训记 foods 格式并写回，
复用既有幂等标记 data/sync/cook-diet-sync.json，避免重复同步同一天。

用法:
  python3 scripts/sync-cook-diet.py                      # 同步今天（已同步则跳过）
  python3 scripts/sync-cook-diet.py --date 2026-10-21    # 同步指定日期
  python3 scripts/sync-cook-diet.py --force              # 忽略幂等标记强制重算
  python3 scripts/sync-cook-diet.py --build-map          # 扫描全部 cook 历史，预建自定义食物映射

设计要点:
  - 只调用 scripts/diet.py（官方脚本），不直接拼 HTTP，复用其鉴权/限频逻辑。
  - 食物统一建为训记「自定义食物」，按 cook 菜名 -> uniquekey 缓存到
    data/sync/cook-xunji-food-map.json；首次出现才建，之后复用，确定性且准确。
  - ntr 取每 100g：优先 cook foods.json（per=100），否则按整份营养 / amount * 100 折算。
  - 餐次映射: 早餐->breakfast 午餐->lunch 晚餐->dinner 加餐/零碎饮食->snack。
  - 单次运行内新食物创建上限 MAX_INLINE_CREATE，避免触发 botler 60s 超时。
  - 日常同步直达 --confirm（AGENTS.md 约定：定时任务可免聊天确认直接写）。
"""
import argparse
import datetime
import glob
import json
import os
import re
import subprocess
import sys
import time

# 训记限制：同一 key 同一 endpoint 15 秒一次。建自定义食物是同一 endpoint 连续调用，
# 主动间隔 16 秒，避免触发 too-frequent 重试（每次重试会白白拉长运行时间）。
_last_custom_ts = 0.0


def pace_custom():
    global _last_custom_ts
    now = time.monotonic()
    wait = 16.0 - (now - _last_custom_ts)
    if _last_custom_ts and wait > 0:
        time.sleep(wait)
    _last_custom_ts = time.monotonic()

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)            # .../agent/fitness
DIET_PY = os.path.join(SCRIPT_DIR, "diet.py")
COOK_HOME = os.environ.get(
    "COOK_HOME", os.path.normpath(os.path.join(PROJECT_ROOT, "..", "cook"))
)
SYNC_DIR = os.path.join(PROJECT_ROOT, "data", "sync")
MAP_FILE = os.path.join(SYNC_DIR, "cook-xunji-food-map.json")
MARKER_FILE = os.path.join(SYNC_DIR, "cook-diet-sync.json")

MAX_INLINE_CREATE = 2  # 单次运行最多新建几个自定义食物（保 60s 预算）

MEAL_MAP = {
    "早餐": "breakfast",
    "午餐": "lunch",
    "晚餐": "dinner",
    "加餐": "snack",
    "零碎饮食": "snack",
}


# ---------- 基础 IO ----------
def load_json(path, default=None):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default if default is not None else {}


def save_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)


def today_str():
    return datetime.datetime.now().astimezone().strftime("%Y-%m-%d")


def now_iso():
    return datetime.datetime.now().astimezone().isoformat()


def parse_amount(v):
    """cook 的 amount 可能是数字 250 / 字符串 '180g' / '50g（6个）'，统一解析为克数。"""
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    m = re.search(r"-?\d+\.?\d*", str(v))
    return float(m.group()) if m else None


def meal_type_of(cook_meal):
    return MEAL_MAP.get(cook_meal, "snack")


def fmt_num(v, nd=1):
    """把数值格式化为 nd 位小数，去掉多余的 .0；非数值原样返回。"""
    if v is None or v == "?":
        return v
    try:
        f = round(float(v), nd)
        s = f"{f:.{nd}f}".rstrip("0").rstrip(".")
        return s
    except (TypeError, ValueError):
        return v


# ---------- cook 数据 ----------
def load_cook_day(date):
    p = os.path.join(COOK_HOME, "data", "days", f"{date}.json")
    return load_json(p, None)


def load_cook_lib():
    p = os.path.join(COOK_HOME, "data", "foods.json")
    d = load_json(p, {})
    return d.get("foods", {}) if isinstance(d, dict) else {}


def ntr_for(food, lib):
    """返回每 100g 的 ntr {cal,protein,fat,carb}，或 None。"""
    name = food.get("name")
    amt = parse_amount(food.get("amount"))
    if name and name in lib:
        f = lib[name]
        if f.get("per") == 100:
            return {
                "cal": f["kcal"],
                "protein": f["protein"],
                "fat": f["fat"],
                "carb": f["carb"],
            }
    if amt and amt > 0 and food.get("calories") is not None:
        cal = float(food["calories"])
        p = float(food.get("protein") or 0)
        fa = float(food.get("fat") or 0)
        c = float(food.get("carb") or 0)
        return {
            "cal": round(cal / amt * 100, 2),
            "protein": round(p / amt * 100, 2),
            "fat": round(fa / amt * 100, 2),
            "carb": round(c / amt * 100, 2),
        }
    return None


# ---------- 训记调用 ----------
def run_diet(args):
    cmd = [sys.executable, DIET_PY] + args
    try:
        r = subprocess.run(
            cmd, cwd=PROJECT_ROOT, capture_output=True, text=True, timeout=50
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError("diet.py 调用超时（>50s）")
    if r.returncode != 0:
        raise RuntimeError(
            f"diet.py 失败: {r.stderr.strip() or r.stdout.strip()}"
        )
    try:
        data = json.loads(r.stdout)
    except json.JSONDecodeError:
        raise RuntimeError(f"diet.py 输出非 JSON: {r.stdout[:500]}")
    if isinstance(data, dict) and data.get("success") is False:
        raise RuntimeError(f"训记接口返回失败: {data.get('res')}")
    # --raw 输出带 {"success":..., "res":{...}} 外壳，统一剥掉，调用方直接读 food / day
    if isinstance(data, dict) and isinstance(data.get("res"), dict):
        return data["res"]
    return data


def ensure_uniquekey(name, ntr, fmap, allow_create, counter):
    """返回 uniquekey；缺失且允许创建时新建自定义食物并缓存。"""
    if name in fmap:
        return fmap[name]
    if not allow_create or counter["n"] >= MAX_INLINE_CREATE:
        return None
    payload = json.dumps({"name": name, "ntr": ntr}, ensure_ascii=False)
    pace_custom()
    res = run_diet(["custom", payload, "--confirm", "--raw"])
    uk = (res.get("food") or {}).get("uniquekey")
    if uk:
        fmap[name] = uk
        save_json(MAP_FILE, fmap)
        counter["n"] += 1
        return uk
    return None


def build_entries(cook_day, lib, fmap, allow_create):
    entries = []
    missing = []
    counter = {"n": 0}
    date = cook_day.get("date")
    for meal, mdata in (cook_day.get("meals") or {}).items():
        mt = meal_type_of(meal)
        for food in (mdata.get("foods") or []):
            name = food.get("name")
            amt = parse_amount(food.get("amount"))
            if not name or amt is None or amt <= 0:
                missing.append(f"{meal}/{name or '?'}:amount 无效")
                continue
            ntr = ntr_for(food, lib)
            if not ntr:
                missing.append(f"{meal}/{name}:无营养数据")
                continue
            uk = ensure_uniquekey(name, ntr, fmap, allow_create, counter)
            if not uk:
                missing.append(f"{meal}/{name}:无 uniquekey（需 --build-map）")
                continue
            entries.append(
                {
                    "date": date,
                    "meal_type": mt,
                    "name": name,
                    "amount": amt,
                    "unit": "g",
                    "uniquekey": uk,
                    "ntr": ntr,
                }
            )
    return entries, missing


# ---------- 命令 ----------
def cmd_sync(date=None, force=False):
    date = date or today_str()
    marker = load_json(MARKER_FILE, {})
    if not force and marker.get("lastSyncedDate") == date and marker.get("status") == "ok":
        at = (marker.get("syncedAt") or "")[:16].replace("T", " ")
        print(f"今日饮食已于 {at} 同步完成，本次跳过。" if at else f"{date} 已同步，本次跳过。")
        return 0

    cook_day = load_cook_day(date)
    if not cook_day:
        print(f"NO_DATA {date}: cook 无当日饮食记录，跳过（不更新标记）。")
        return 0

    lib = load_cook_lib()
    fmap = load_json(MAP_FILE, {})
    entries, missing = build_entries(cook_day, lib, fmap, allow_create=True)

    if not entries:
        print(f"NO_ENTRIES {date}: 无可用条目。缺失: {missing}")
        return 0

    # 直达 --confirm（AGENTS.md：定时任务可免聊天确认直接写）
    res = run_diet(["upsert", json.dumps(entries, ensure_ascii=False), "--confirm", "--raw"])
    day = res.get("day") or (res.get("res") or {}).get("day") or {}
    totals = day.get("totals") or {}

    marker = {
        "lastSyncedDate": date,
        "status": "ok",
        "syncedAt": now_iso(),
    }
    save_json(MARKER_FILE, marker)

    print(f"SYNC_OK {date}: 写入 {len(entries)} 条饮食记录。")
    print(
        f"  总热量 {fmt_num(totals.get('totalCal', '?'))} kcal | "
        f"蛋白 {fmt_num(totals.get('totalProtein', '?'))}g | "
        f"脂肪 {fmt_num(totals.get('totalFat', '?'))}g | "
        f"碳水 {fmt_num(totals.get('totalCarb', '?'))}g"
    )
    if missing:
        print(f"  跳过 {len(missing)} 条（未建映射，建议跑 --build-map）: {missing[:10]}")
    return 0


def cmd_build_map(since_days=None):
    lib = load_cook_lib()
    fmap = load_json(MAP_FILE, {})
    samples = {}
    files = sorted(glob.glob(os.path.join(COOK_HOME, "data", "days", "*.json")))
    if since_days:
        lim = datetime.datetime.now().astimezone() - datetime.timedelta(days=since_days)
        kept = []
        for fn in files:
            m = re.search(r"(\d{4}-\d{2}-\d{2})", fn)
            if not m:
                continue
            try:
                d = datetime.datetime.strptime(m.group(1), "%Y-%m-%d").astimezone()
            except ValueError:
                continue
            if d >= lim:
                kept.append(fn)
        files = kept
    for fn in files:
        d = load_json(fn, {})
        for meal, mdata in (d.get("meals") or {}).items():
            for food in (mdata.get("foods") or []):
                n = food.get("name")
                if n and n not in samples:
                    samples[n] = food
    need = [n for n in sorted(samples) if n not in fmap]
    print(
        f"cook 历史去重菜名 {len(samples)} 个，已映射 {len(fmap)} 个，待创建 {len(need)} 个。"
    )
    ok = 0
    fail = []
    for n in need:
        ntr = ntr_for(samples[n], lib)
        if not ntr:
            fail.append(f"{n}:无营养数据")
            continue
        try:
            payload = json.dumps({"name": n, "ntr": ntr}, ensure_ascii=False)
            pace_custom()
            res = run_diet(["custom", payload, "--confirm", "--raw"])
            uk = (res.get("food") or {}).get("uniquekey")
            if uk:
                fmap[n] = uk
                save_json(MAP_FILE, fmap)
                ok += 1
                print(f"  + {n} -> {uk}")
            else:
                fail.append(f"{n}:无 uniquekey 返回")
        except RuntimeError as e:
            fail.append(f"{n}:{e}")
    print(f"BUILD_MAP 完成: 新创建 {ok} 个，失败 {len(fail)} 个。")
    if fail:
        print("  失败明细: " + "; ".join(fail[:20]))
    return 0


def main():
    p = argparse.ArgumentParser(description="cook → 训记 饮食同步")
    p.add_argument("--date", help="指定日期 YYYY-MM-DD（默认今天）")
    p.add_argument("--force", action="store_true", help="忽略幂等标记强制重算")
    p.add_argument("--build-map", action="store_true", help="预建菜名→uniquekey 映射")
    p.add_argument("--since", type=int, default=None,
                   help="--build-map 时只扫描最近 N 天的 cook 记录")
    args = p.parse_args()
    if args.build_map:
        return cmd_build_map(since_days=args.since)
    return cmd_sync(date=args.date, force=args.force)


if __name__ == "__main__":
    sys.exit(main())

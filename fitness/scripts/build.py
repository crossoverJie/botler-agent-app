#!/usr/bin/env python3
"""Build the running, Xunji training, and body aggregations for the web dashboard.

- Reads data/days/*.json (single source of truth for running) -> data/running.json.
- Reads data/cache/train/*.{full,light}.json (preferring full over light per date)
  -> data/training.json (compact normalized sessions for strength & cardio).
- Reads data/cache/body_records/*.json -> data/body.json (daily weight / bodyfat).
- Validates each run record's shape (surface / mode / distance / duration,
  race name required for race runs).
- Best-effort rebuilds the web dashboard (cd web && npm run build) and deploys
  to the public index showcase repo and private botler-home repo.

Usage:
    python3 scripts/build.py           # normal run, writes files (+ web build)
    python3 scripts/build.py --dry-run # validate only, no writes
    python3 scripts/build.py --no-web  # skip the web dashboard build
"""
import argparse
import glob
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DAYS_DIR = os.path.join(ROOT, "data", "days")
TRAIN_CACHE_DIR = os.path.join(ROOT, "data", "cache", "train")
BODY_CACHE_DIR = os.path.join(ROOT, "data", "cache", "body_records")
RUNNING = os.path.join(ROOT, "data", "running.json")
TRAINING = os.path.join(ROOT, "data", "training.json")
BODY = os.path.join(ROOT, "data", "body.json")
WEB_DIR = os.path.join(ROOT, "web")

SURFACES = ("road", "trail")
MODES = ("training", "race")

CARDIO_MOVEMENT_NAMES = {
    "AppleHealthWorkout",
    "Walking",
    "Running",
    "Cycling",
    "Elliptical",
    "Swimming",
    "Hiking",
    "TraditionalStrengthTraining",
    "FunctionalStrengthTraining",
    "CoreTraining",
}


def fail(msg):
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def warn(msg):
    print(f"WARN: {msg}", file=sys.stderr)


def read_json(path):
    if not os.path.exists(path):
        fail(f"找不到文件：{path}")
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        fail(f"{path} 不是合法 JSON：{e}")


def merge_days():
    """读取 data/days/*.json，合并为按日期排序的 list（只读，不落盘）。"""
    files = sorted(glob.glob(os.path.join(DAYS_DIR, "*.json")))
    if not files:
        # 新项目允许空数据：生成空聚合，web 渲染空态；不硬失败。
        warn("data/days/ 为空，生成空聚合（跑步记录尚未录入）。")
        return []
    data = []
    for path in files:
        d = read_json(path)
        if not isinstance(d, dict):
            fail(f"{path} 顶层应为对象，实际为 {type(d).__name__}。")
        if os.path.basename(path) != f"{d.get('date')}.json":
            fail(f"{path} 的文件名与其内部 date 字段（{d.get('date')}）不一致。")
        data.append(d)
    data.sort(key=lambda x: x["date"])
    return data


def validate_day(d, idx):
    date = d.get("date")
    runs = d.get("runs")
    if not isinstance(runs, list):
        fail(f"{date}：缺少 runs 数组。")
    seen_ids = set()
    for j, r in enumerate(runs):
        if not isinstance(r, dict):
            fail(f"{date}：runs 第 {j} 条应为对象。")
        surface = r.get("surface")
        if surface not in SURFACES:
            fail(f"{date} / runs[{j}]：surface 必须是 {SURFACES}，实际为 {surface!r}。")
        mode = r.get("mode")
        if mode not in MODES:
            fail(f"{date} / runs[{j}]：mode 必须是 {MODES}，实际为 {mode!r}。")
        for key in ("distanceKm", "durationS"):
            v = r.get(key)
            if not isinstance(v, (int, float)) or isinstance(v, bool) or v < 0:
                fail(f"{date} / runs[{j}]：{key} 应为非负数字，实际为 {v!r}。")
        if mode == "race" and not (isinstance(r.get("name"), str) and r["name"].strip()):
            fail(f"{date} / runs[{j}]：mode=race 时必须提供非空 name（比赛名）。")
        rid = r.get("id")
        if not isinstance(rid, str) or not rid.strip():
            fail(f"{date} / runs[{j}]：缺少字符串 id。")
        if rid in seen_ids:
            fail(f"{date}：run id 重复：{rid}。")
        seen_ids.add(rid)


def write_json_idempotent(path, data, dry_run=False, indent=2):
    """把聚合结果幂等写入 JSON（语义一致则跳过）。"""
    content = json.dumps(data, ensure_ascii=False, indent=indent) + "\n"
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as f:
                if json.load(f) == data:
                    return
        except json.JSONDecodeError:
            pass
    if dry_run:
        print(f"[dry-run] 将写入 {path}")
        return
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)


def _num(v):
    if v is None or v == "" or isinstance(v, bool):
        return None
    try:
        n = float(v)
        return n if n == n else None  # NaN guard
    except (TypeError, ValueError):
        return None


def _int_num(v):
    n = _num(v)
    return int(round(n)) if n is not None else None


def _parse_calorie_note(note):
    if not isinstance(note, str) or not note.strip():
        return None
    m = re.search(r"calorie\s*:\s*([0-9]+(?:\.[0-9]+)?)", note, re.IGNORECASE)
    return int(round(float(m.group(1)))) if m else None


def _infer_split(title, move_names):
    """根据标题或动作名归类力量分化：push | pull | legs | shoulder | core | other。"""
    t = (title or "").strip()
    if any(k in t for k in ("臀", "腿", "深蹲")):
        return "legs"
    if any(k in t for k in ("胸", "推", "Day 1")):
        return "push"
    if any(k in t for k in ("背", "引体", "拉", "Day 2")):
        return "pull"
    if "肩" in t:
        return "shoulder"
    if "核心" in t or "腹" in t:
        return "core"
    joined = " ".join(move_names)
    if any(k in joined for k in ("深蹲", "保加利亚", "倒蹬", "髋", "硬拉", "提踵")):
        return "legs"
    if any(k in joined for k in ("卧推", "推胸", "飞鸟", "臂屈伸")):
        return "push"
    if any(k in joined for k in ("引体", "划船", "下拉", "弯举")):
        return "pull"
    if any(k in joined for k in ("侧平举", "推肩", "推举", "面拉")):
        return "shoulder"
    if any(k in joined for k in ("抬腿", "死虫", "卷腹", "平板")):
        return "core"
    return "other"


def _normalize_train_session(t):
    title = (t.get("title") or "").strip()
    raw_moves = t.get("movements") or []
    start_ms = _int_num(t.get("start") or t.get("started_at"))
    end_ms = _int_num(t.get("end") or t.get("ended_at"))
    duration_s = 0
    if start_ms is not None and end_ms is not None and end_ms >= start_ms:
        duration_s = int(round((end_ms - start_ms) / 1000.0))

    # 判断是否为有氧/Apple Health 单条目记录
    is_single_ah = (
        len(raw_moves) > 0
        and all(
            (m.get("exetype") == "cardio") or (m.get("name") in CARDIO_MOVEMENT_NAMES)
            for m in raw_moves
        )
    )

    if is_single_ah:
        m0 = raw_moves[0]
        m0_name = m0.get("name") or ""
        s0 = (m0.get("sets") or [{}])[0] if m0.get("sets") else {}
        metrics = s0.get("metrics") or {}

        wt = _num(metrics.get("workoutTime") or s0.get("workoutTime") or s0.get("time"))
        if wt and wt > 0:
            duration_s = int(round(wt))

        cal = _int_num(metrics.get("calories") or s0.get("calories")) or _parse_calorie_note(t.get("note"))
        dist = _num(metrics.get("distance") or s0.get("distance"))
        if dist is not None and dist <= 0:
            dist = None
        else:
            dist = round(dist, 2) if dist is not None else None

        hr_obj = s0.get("heartRate") or t.get("heartRate") or {}
        avg_hr = _int_num(metrics.get("avgHeartRate") or s0.get("avgHeartRate") or hr_obj.get("avg"))
        max_hr = _int_num(metrics.get("maxHeartRate") or s0.get("maxHeartRate") or hr_obj.get("max"))

        if m0_name == "Running" or title == "跑步":
            kind = "xunji_run"
        elif m0_name in ("TraditionalStrengthTraining", "FunctionalStrengthTraining", "CoreTraining") or title in ("功能性力量训练", "核心训练"):
            kind = "strength"
        else:
            kind = "cardio"

        session = {
            "id": str(t.get("localid") or ""),
            "kind": kind,
            "title": title or m0_name or "有氧训练",
            "activity": m0_name or title,
            "durationS": duration_s,
        }
        if kind == "strength":
            session["split"] = _infer_split(title, [m0_name])
            session["volumeKg"] = 0
            session["doneSets"] = 0
            session["totalSets"] = 0
            session["movements"] = []
        if start_ms is not None:
            session["startMs"] = start_ms
        if cal is not None:
            session["calories"] = cal
        if dist is not None:
            session["distanceKm"] = dist
        if avg_hr is not None:
            session["avgHr"] = avg_hr
        if max_hr is not None:
            session["maxHr"] = max_hr
        return session

    # 力量训练：解析动作与组次
    movements = []
    total_vol = 0.0
    done_sets = 0
    total_sets = 0
    move_names = []

    for m in raw_moves:
        m_name = (m.get("name") or "").strip()
        if not m_name:
            continue
        move_names.append(m_name)
        single_side = bool(m.get("singleSide"))
        exetype = (m.get("exetype") or "").strip()
        out_sets = []
        for s in m.get("sets") or []:
            done = bool(s.get("done"))
            w = _num(s.get("weight") if s.get("weight") != "" else s.get("weight_kg"))
            r = _int_num(s.get("reps"))
            tm = _int_num(s.get("time") or s.get("duration_s"))
            rpe = str(s.get("rpe") or "").strip()
            stype = str(s.get("setType") or "").strip()
            total_sets += 1
            if done:
                done_sets += 1
                if w is not None and w > 0 and r is not None and r > 0 and stype != "热":
                    # singleSide 按单边记录，容量 ×2
                    mult = 2 if single_side else 1
                    total_vol += w * r * mult
            entry = {"done": done}
            if w is not None:
                entry["w"] = round(w, 2) if w % 1 else int(w)
            if r is not None:
                entry["r"] = r
            if tm is not None and tm > 0:
                entry["t"] = tm
            if rpe:
                entry["rpe"] = rpe
            if stype:
                entry["type"] = stype
            out_sets.append(entry)

            # 递减组（dropSets）也纳入组次与容量，标记 type="减"
            for ds in s.get("dropSets") or []:
                dw = _num(ds.get("weight"))
                dr = _int_num(ds.get("reps"))
                ddone = bool(ds.get("done", done))
                total_sets += 1
                if ddone:
                    done_sets += 1
                    if dw is not None and dw > 0 and dr is not None and dr > 0:
                        mult = 2 if single_side else 1
                        total_vol += dw * dr * mult
                de = {"done": ddone, "type": "减"}
                if dw is not None:
                    de["w"] = round(dw, 2) if dw % 1 else int(dw)
                if dr is not None:
                    de["r"] = dr
                out_sets.append(de)

        mv_obj = {"name": m_name, "sets": out_sets}
        if exetype:
            mv_obj["exetype"] = exetype
        if single_side:
            mv_obj["singleSide"] = True
        movements.append(mv_obj)

    cal = _parse_calorie_note(t.get("note"))
    hr_obj = t.get("heartRate") or {}
    avg_hr = _int_num(hr_obj.get("avg"))
    max_hr = _int_num(hr_obj.get("max"))
    split = _infer_split(title, move_names)

    session = {
        "id": str(t.get("localid") or ""),
        "kind": "strength",
        "title": title or (move_names[0] if move_names else "力量训练"),
        "split": split,
        "durationS": duration_s,
        "volumeKg": int(round(total_vol)),
        "doneSets": done_sets,
        "totalSets": total_sets,
        "movements": movements,
    }
    if start_ms is not None:
        session["startMs"] = start_ms
    if cal is not None:
        session["calories"] = cal
    if avg_hr is not None:
        session["avgHr"] = avg_hr
    if max_hr is not None:
        session["maxHr"] = max_hr
    return session


def merge_training():
    """扫描 data/cache/train/*.{full,light}.json，优先取 full，生成紧凑聚合。"""
    if not os.path.isdir(TRAIN_CACHE_DIR):
        return []
    dates = set()
    for path in glob.glob(os.path.join(TRAIN_CACHE_DIR, "*.json")):
        base = os.path.basename(path)
        m = re.match(r"^(\d{4}-\d{2}-\d{2})\.(full|light)\.json$", base)
        if m:
            dates.add(m.group(1))

    out = []
    for ds in sorted(dates):
        full_p = os.path.join(TRAIN_CACHE_DIR, f"{ds}.full.json")
        light_p = os.path.join(TRAIN_CACHE_DIR, f"{ds}.light.json")
        if os.path.isfile(full_p):
            source = "full"
            raw = read_json(full_p)
        else:
            source = "light"
            raw = read_json(light_p)
        trains = (raw.get("payload") or {}).get("trains") or []
        if not trains:
            continue
        sessions = [_normalize_train_session(t) for t in trains]
        sessions.sort(key=lambda s: s.get("startMs") or 0)
        out.append({"date": ds, "source": source, "sessions": sessions})
    return out


def merge_body():
    """扫描 data/cache/body_records/*.json，聚合每日身体指标（体重/体脂等）。"""
    if not os.path.isdir(BODY_CACHE_DIR):
        return []
    by_date = {}
    # 优先读取 .all.json，再补充其他类型缓存
    files = sorted(glob.glob(os.path.join(BODY_CACHE_DIR, "*.json")))
    for path in files:
        try:
            with open(path, encoding="utf-8") as f:
                raw = json.load(f)
        except (OSError, json.JSONDecodeError):
            continue
        records = (raw.get("payload") or {}).get("records") or []
        for r in records:
            ds = r.get("datestr")
            tp = r.get("type")
            val = _num(r.get("value"))
            if not ds or not tp or val is None:
                continue
            by_date.setdefault(ds, {})[tp] = round(val, 2)

    out = []
    for ds in sorted(by_date):
        entry = {"date": ds}
        entry.update(by_date[ds])
        out.append(entry)
    return out


def write_running(data, dry_run=False):
    write_json_idempotent(RUNNING, data, dry_run=dry_run, indent=2)


def write_training(data, dry_run=False):
    write_json_idempotent(TRAINING, data, dry_run=dry_run, indent=None)


def write_body(data, dry_run=False):
    write_json_idempotent(BODY, data, dry_run=dry_run, indent=2)


def build_web(dry_run=False, skip=False):
    """刷新跑步仪表盘，返回「dist 是否确实跟着最新数据刷新了」。

    只有真正跑通构建才返回 True；--no-web / 缺 web/ / 缺工具链 / 构建失败一律 False，
    main() 据此决定要不要部署。非阻断，跳过原因只告警。
    """
    if skip:
        warn("--no-web：跳过 web 构建，同时跳过部署（web/dist/index.html 保持原样）。")
        return False
    if not os.path.isdir(WEB_DIR):
        warn("未找到 web/ 目录，跳过仪表盘构建。")
        return False
    npm = shutil.which("npm")
    node = shutil.which("node")
    vite = os.path.join(WEB_DIR, "node_modules", ".bin", "vite")
    if npm is None and not (node is not None and os.path.isfile(vite)):
        warn("未检测到 npm，且 web/node_modules/.bin/vite 不可用，跳过 web 仪表盘构建；可手动 cd web && npm run build。")
        return False
    if dry_run:
        print("[dry-run] 将执行：cd web && npm run build")
        return False
    print("=> 构建 web 跑步仪表盘 (cd web && npm run build) ...")
    try:
        if npm is not None:
            subprocess.run([npm, "run", "build"], cwd=WEB_DIR, check=True)
        else:
            warn("未检测到 npm，回退为直接调用 web/node_modules/.bin/vite build。")
            subprocess.run([node, vite, "build"], cwd=WEB_DIR, check=True)
    except (subprocess.CalledProcessError, OSError) as e:
        warn(f"web 仪表盘构建失败（{e}），已跳过；可手动 cd web && npm run build 排查。")
        return False
    print("OK: web/dist/index.html 已随最新数据刷新。")
    return True


def deploy(dry_run=False):
    """尽力而为地把 web/dist/index.html 部署到公开的 index 展示仓库。

    调用 scripts/deploy.py（复制 + git push + 打印 DEPLOY_OK / DEPLOY_SKIP / DEPLOY_FAIL），非阻断。
    只应在 build_web() 返回 True 之后调用——dist 没刷新时部署只会把旧产物推上线。
    """
    script = os.path.join(ROOT, "scripts", "deploy.py")
    if not os.path.isfile(script):
        return
    cmd = [sys.executable, script]
    if dry_run:
        cmd.append("--dry-run")
    subprocess.run(cmd)


def deploy_home(dry_run=False):
    script = os.path.join(ROOT, "scripts", "deploy-home.py")
    if not os.path.isfile(script):
        return
    cmd = [sys.executable, script]
    if dry_run:
        cmd.append("--dry-run")
    subprocess.run(cmd)


def main():
    parser = argparse.ArgumentParser(description="生成跑步、训记训练、身体数据聚合与 web 仪表盘。")
    parser.add_argument("--dry-run", action="store_true", help="仅校验，不写入文件。")
    parser.add_argument("--no-web", action="store_true", help="跳过 web 仪表盘构建。")
    args = parser.parse_args()

    data = merge_days()
    for i, d in enumerate(data):
        validate_day(d, i)
    training_data = merge_training()
    body_data = merge_body()

    write_running(data, dry_run=args.dry_run)
    write_training(training_data, dry_run=args.dry_run)
    write_body(body_data, dry_run=args.dry_run)

    web_ok = build_web(dry_run=args.dry_run, skip=args.no_web)
    if args.dry_run:
        deploy(dry_run=True)
        deploy_home(dry_run=True)
    elif web_ok:
        deploy()
        deploy_home()
    elif not args.no_web:
        print("DEPLOY_FAIL: web 产物未刷新（见上面的 WARN），已跳过 index / botler-home 部署，看板不会更新。")
    n_runs = sum(len(d.get("runs", [])) for d in data)
    n_sessions = sum(len(d.get("sessions", [])) for d in training_data)
    verb = "将" if args.dry_run else "已"
    print(f"OK: {len(data)} 天 / {n_runs} 次跑步，{len(training_data)} 天 / {n_sessions} 条训记训练，{len(body_data)} 天体测{verb}聚合。")


if __name__ == "__main__":
    main()

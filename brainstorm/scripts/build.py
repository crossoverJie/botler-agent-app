#!/usr/bin/env python3
"""规范化并校验 data/brainstorm.json，刷新 web 仪表盘。

botler-agent 写数据时可能出现形态漂移：null 写成字符串 "null"、数字写成字符串、
status / category 超出枚举、数组字段折叠等。本脚本是数据落盘后的统一收口：读入 ->
规整成规范 schema（补 id、校正枚举、时间戳规整）-> 幂等写回 -> 尽力刷新
web/dist/index.html（保证 web 永远内联的是最新、正确的数据）。

Usage:
    python3 scripts/build.py           # 规范化 + 写回 + 刷新 web + 部署到 botler-home
    python3 scripts/build.py --dry-run # 仅校验/预览，不写文件、不跑 web
    python3 scripts/build.py --no-web  # 跳过 web 仪表盘构建（仍会部署，若已有 dist）
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_FILE = os.path.join(ROOT, "data", "brainstorm.json")
WEB_DIR = os.path.join(ROOT, "web")

CATEGORIES = {"product", "tech", "life", "writing", "other"}
STATUSES = {"pending", "hold", "done", "abandoned"}
DEFAULT_STATUS = "pending"
UNRECORDED = "other"

_warn_count = 0


def fail(msg):
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def warn(msg):
    global _warn_count
    _warn_count += 1
    print(f"WARN: [brainstorm] {msg}", file=sys.stderr)


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        fail(f"{path} 不是合法 JSON：{e}")


def parse_dt(s):
    if not isinstance(s, str):
        return None
    t = s.strip()
    if t.endswith("Z"):
        t = t[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(t)
        return dt
    except ValueError:
        return None


def norm_null(v):
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, str):
        t = v.strip()
        return None if (t == "" or t.lower() == "null") else t
    return v


def norm_str(v):
    if v is None:
        return ""
    if isinstance(v, str):
        return v
    return str(v)


def norm_str_array(v):
    if not isinstance(v, list):
        return []
    return [norm_str(x) for x in v if norm_str(x) != ""]


def flatten(node):
    if isinstance(node, list):
        return [x for y in node for x in flatten(y)]
    if isinstance(node, dict):
        if isinstance(node.get("createdAt"), str):
            return [node]
        return [x for y in node.values() for x in flatten(y)]
    return []


def make_id(date_str, seq):
    ds = date_str[:10].replace("-", "")
    return f"bs-{ds}-{seq:03d}"


def normalize(raw, idx, dt_sorted_for_id):
    if not isinstance(raw, dict):
        warn(f"records[{idx}] 不是对象，已跳过。")
        return None

    created_at = norm_str(raw.get("createdAt"))
    if not created_at or parse_dt(created_at) is None:
        warn(f"records[{idx}] createdAt 非法（{raw.get('createdAt')!r}），已跳过。")
        return None

    cat_raw = norm_null(raw.get("category"))
    if cat_raw is not None and cat_raw not in CATEGORIES:
        warn(f"records[{idx}] category 非法（{raw.get('category')!r}），置为 {UNRECORDED}。")
        cat_raw = UNRECORDED

    status_raw = norm_null(raw.get("status")) or DEFAULT_STATUS
    if status_raw not in STATUSES:
        warn(f"records[{idx}] status 非法（{raw.get('status')!r}），置为 {DEFAULT_STATUS}。")
        status_raw = DEFAULT_STATUS

    updated_raw = norm_null(raw.get("updatedAt")) or created_at
    if parse_dt(updated_raw) is None:
        updated_raw = created_at

    return {
        "id": norm_str(raw.get("id")),
        "createdAt": created_at,
        "text": norm_str(raw.get("text")),
        "category": cat_raw,
        "tags": norm_str_array(raw.get("tags")),
        "status": status_raw,
        "note": norm_str(raw.get("note")),
        "updatedAt": updated_raw,
    }


def assign_ids(records):
    """按 createdAt 升序，对同日期的记录补 bs-YYYYMMDD-NNN 形式的稳定 id。"""
    seq_by_date = {}
    for r in records:
        if not r.get("id"):
            d = r["createdAt"][:10]
            seq_by_date[d] = seq_by_date.get(d, 0) + 1
            r["id"] = make_id(d, seq_by_date[d])
    return records


def write_data(data, dry_run=False):
    content = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if os.path.exists(DATA_FILE):
        try:
            with open(DATA_FILE, encoding="utf-8") as f:
                if json.load(f) == data:
                    return False
        except json.JSONDecodeError:
            pass
    if not dry_run:
        with open(DATA_FILE, "w", encoding="utf-8") as f:
            f.write(content)
    return True


def build_web(dry_run=False, skip=False):
    """刷新 web 仪表盘，返回「dist 是否确实跟着最新数据刷新了」。

    只有真正跑通构建才返回 True；--no-web / 缺 web/ / 缺工具链 / 构建失败一律 False，
    main() 据此决定要不要部署：把过期产物推上线比不部署更糟。非阻断，跳过原因只告警。
    """
    if skip:
        warn("--no-web：跳过 web 构建，同时跳过部署（web/dist/index.html 保持原样）。")
        return False
    if not os.path.isdir(WEB_DIR):
        warn("未找到 web/ 目录，跳过 web 仪表盘构建。")
        return False
    npm = shutil.which("npm")
    node = shutil.which("node")
    vite = os.path.join(WEB_DIR, "node_modules", ".bin", "vite")
    if npm is None and not (node is not None and os.path.isfile(vite)):
        warn("未检测到 npm，且 web/node_modules/.bin/vite 不可用，跳过 web 构建；可手动 cd web && npm run build。")
        return False
    if dry_run:
        print("[dry-run] 将执行 web 构建 (npm run build)。")
        return False
    if npm is not None and not os.path.isdir(os.path.join(WEB_DIR, "node_modules")):
        print("=> 首次构建，安装 web 依赖 (npm install) ...")
        try:
            subprocess.run([npm, "install"], cwd=WEB_DIR, check=True)
        except subprocess.CalledProcessError as e:
            warn(f"npm install 失败（退出码 {e.returncode}），跳过 web 构建。")
            return False
    print("=> 构建 web 仪表盘 (npm run build) ...")
    try:
        if npm is not None:
            subprocess.run([npm, "run", "build"], cwd=WEB_DIR, check=True)
        else:
            warn("未检测到 npm，回退为直接调用 web/node_modules/.bin/vite build。")
            subprocess.run([node, vite, "build"], cwd=WEB_DIR, check=True)
    except (subprocess.CalledProcessError, OSError) as e:
        warn(f"web 构建失败（{e}），跳过；可手动 cd web && npm run build 排查。")
        return False
    print("OK: web/dist/index.html 已随最新数据刷新。")
    return True


def deploy_home(dry_run=False):
    script = os.path.join(ROOT, "scripts", "deploy-home.py")
    if not os.path.isfile(script):
        return
    cmd = [sys.executable, script]
    if dry_run:
        cmd.append("--dry-run")
    subprocess.run(cmd)


def main():
    parser = argparse.ArgumentParser(description="规范化 data/brainstorm.json 并刷新 web 仪表盘。")
    parser.add_argument("--dry-run", action="store_true", help="仅校验/预览，不写文件、不跑 web 构建。")
    parser.add_argument("--no-web", action="store_true", help="跳过 web 仪表盘构建。")
    args = parser.parse_args()

    if not os.path.isfile(DATA_FILE):
        fail(f"未找到 {DATA_FILE}。")

    raw = read_json(DATA_FILE)
    if not isinstance(raw, dict):
        fail("顶层应为对象 {records:[...]}。")

    recs_raw = raw.get("records")
    if recs_raw is None:
        recs_raw = []
    if not isinstance(recs_raw, (list, dict)):
        fail(f"records 应为数组，实际为 {type(recs_raw).__name__}。")

    flat = flatten(recs_raw)
    norm = []
    for i, r in enumerate(flat):
        d = normalize(r, i, None)
        if d is not None:
            norm.append(d)
    # 按时间升序后补 id，保证 bs-YYYYMMDD-NNN 稳定
    norm.sort(key=lambda r: r["createdAt"])
    assign_ids(norm)
    norm.sort(key=lambda r: r["createdAt"], reverse=True)  # 最新在前

    data = {"records": norm}
    changed = write_data(data, dry_run=args.dry_run)

    if args.dry_run:
        print(f"[dry-run] brainstorm.json {'将' if changed else '不'}规范化（{len(norm)} 条）。")
    else:
        print(f"OK: brainstorm.json {'已' if changed else '无需'}改动（{len(norm)} 条灵感）。")

    web_ok = build_web(dry_run=args.dry_run, skip=args.no_web)
    if args.dry_run or web_ok:
        deploy_home(dry_run=args.dry_run)
    elif not args.no_web:
        print("DEPLOY_FAIL: web 产物未刷新（见上面的 WARN），已跳过 botler-home 部署，看板不会更新。")

    if _warn_count:
        print(f"（共 {_warn_count} 条告警，详见上方 WARN [brainstorm]。）")


if __name__ == "__main__":
    main()

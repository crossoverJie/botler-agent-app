#!/usr/bin/env python3
"""Deploy web/dist/index.html to the private botler-home repo (best-effort).

Copies the single-file build output into <BOTLER_HOME>/<project>/index.html, then
git add/commit/push the botler-home repo. Never fails the build: missing dist /
missing botler-home repo / git errors are all warnings, and the process exits 0
so the caller (build.py) is not interrupted.

Status lines on stdout: DEPLOY_HOME_OK (pushed) / DEPLOY_HOME_SKIP (content
unchanged, nothing pushed) / DEPLOY_FAIL: <why>.

Config (environment variables, all optional):
    BOTLER_HOME   local path of the botler-home repo
                  (default ~/Documents/dev/github/botler-home)

Usage:
    python3 scripts/deploy-home.py            # copy + push
    python3 scripts/deploy-home.py --dry-run  # print what would happen, no writes
"""
import argparse
import os
import shutil
import subprocess
import sys
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJECT = os.path.basename(ROOT)
DIST = os.path.join(ROOT, "web", "dist", "index.html")


def warn(msg):
    print(f"WARN: {msg}", file=sys.stderr)


def home_repo_path():
    return os.path.expanduser(os.environ.get("BOTLER_HOME", "~/Documents/dev/github/botler-home"))


def git_run(home_dir, args):
    return subprocess.run(["git", *args], cwd=home_dir, capture_output=True, text=True)


def main():
    parser = argparse.ArgumentParser(description="部署 web/dist/index.html 到私有 botler-home 仓库。")
    parser.add_argument("--dry-run", action="store_true", help="只打印动作与结果，不写文件、不 git 操作。")
    args = parser.parse_args()

    if not os.path.isfile(DIST):
        warn(f"未找到 {DIST}，跳过部署（先构建 web）。")
        return 0

    home_dir = home_repo_path()
    if not os.path.isdir(os.path.join(home_dir, ".git")):
        warn(f"botler-home 仓库不存在：{home_dir}（跳过部署）。")
        return 0

    target = os.path.join(home_dir, PROJECT, "index.html")
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")

    if args.dry_run:
        print(f"[dry-run] 将复制 {DIST} -> {target}")
        print(f"[dry-run] 将在 {home_dir} git pull --rebase --autostash 后 add/commit/push")
        print("DEPLOY_HOME_OK (dry-run)")
        return 0

    os.makedirs(os.path.dirname(target), exist_ok=True)
    shutil.copyfile(DIST, target)
    print(f"OK: 已复制 -> {target}")

    stash_before = git_run(home_dir, ["rev-parse", "-q", "--verify", "refs/stash"])
    stash_before = stash_before.stdout.strip() if stash_before.returncode == 0 else ""

    # botler-home 由多个项目共享写入，任何一台机器/网页改动都可能导致本地落后；
    # 先 rebase 再 push，--autostash 保护刚复制的文件。
    pull = git_run(home_dir, ["pull", "--rebase", "--autostash"])
    if pull.returncode != 0:
        warn(f"git pull --rebase 失败：{pull.stderr.strip()}")
        git_run(home_dir, ["rebase", "--abort"])
        # 只恢复本次 pull 自己创建的 autostash（新栈顶）。历史遗留的 stash 往往是
        # 几个月前的部署中间态，盲弹会把过期产物合并进来，造成 unmerged 冲突并
        # 卡死后续所有部署。
        stash_after = git_run(home_dir, ["rev-parse", "-q", "--verify", "refs/stash"])
        stash_after = stash_after.stdout.strip() if stash_after.returncode == 0 else ""
        if stash_after and stash_after != stash_before:
            popped = git_run(home_dir, ["stash", "pop"])
            if popped.returncode != 0:
                warn(f"恢复本次 autostash 失败：{popped.stderr.strip()}，请手动检查 git stash list")
        print(f"DEPLOY_FAIL: 与远端合并失败（冲突或网络），请手动处理 {home_dir}")
        return 0

    # dist 是纯构建产物，不含子项目间的导航；在 git add 之前重建 botler-home
    # 的首页与内联导航，让本次提交一并带上。失败只告警，不阻断部署。
    nav_build = os.path.join(home_dir, "tools", "build.py")
    if os.path.isfile(nav_build):
        nav = subprocess.run(
            [sys.executable, nav_build, "--print-changed"],
            cwd=home_dir, capture_output=True, text=True,
        )
        if nav.returncode != 0:
            warn(f"botler-home 导航重建失败（不阻断部署）：{nav.stderr.strip()}")
        elif nav.stdout.strip():
            print(f"OK: 已重建 botler-home 导航（{len(nav.stdout.strip().splitlines())} 个文件）")
    else:
        warn("botler-home 缺少 tools/build.py，跳过导航重建（请在该仓库执行 setup.sh）")

    add = git_run(home_dir, ["add", "-A"])
    if add.returncode != 0:
        warn(f"git add 失败：{add.stderr.strip()}")
        print("DEPLOY_FAIL: git add 失败")
        return 0

    commit = git_run(home_dir, ["commit", "-m", f"deploy {PROJECT} {stamp}"])
    if commit.returncode != 0 and "nothing to commit" not in commit.stdout and "nothing to commit" not in commit.stderr:
        warn(f"git commit 失败：{commit.stderr.strip() or commit.stdout.strip()}")
        print("DEPLOY_FAIL: git commit 失败")
        return 0

    if "nothing to commit" in commit.stdout or "nothing to commit" in commit.stderr:
        # 内容没变化 = 线上已经是这个版本，但本轮没有推送，不能报 DEPLOY_HOME_OK
        # （agent 会据此告诉用户「看板已更新」）。
        print("DEPLOY_SKIP: 内容无变化。")
        print("DEPLOY_HOME_SKIP")
        return 0

    push = git_run(home_dir, ["push"])
    if push.returncode != 0:
        warn(f"git push 失败：{push.stderr.strip()}")
        print(f"DEPLOY_FAIL: git push 被拒绝（{push.stderr.strip()}）")
        return 0
    print("OK: botler-home 已推送。")
    print("DEPLOY_HOME_OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())

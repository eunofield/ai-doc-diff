#!/usr/bin/env python3
"""Git integration, blame timestamps, and macOS in-place browser tab reload."""

from __future__ import annotations

import html
import re
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .parsers import decode_text_bytes

_TRANSFORMED_TEXT_FORMATS = {"html", "rtf", "rst", "adoc", "org"}
_DEFAULT_GITIGNORE_LINES = [
    "*_notes*.json",
    "*_rules*.json",
    "*diff*.html",
    "*.review.html",
    "*.history/",
    ".review-baselines/",
    ".DS_Store",
    "~$*",
    "*.aux",
    "*.log",
    "*.out",
    "*.synctex.gz",
]


def _esc(text: str) -> str:
    return html.escape(text, quote=True)


def _validate_git_ref(ref: str) -> str:
    cleaned = str(ref or "").strip()
    if not cleaned or cleaned.startswith("-"):
        raise ValueError(f"Invalid git ref: {ref!r}")
    return cleaned


def _make_meta(epoch: int, sha: str, round_lbl: str, summary: str) -> Dict[str, object]:
    dt = datetime.fromtimestamp(epoch)
    return {
        "epoch": int(epoch),
        "ts": dt.strftime("%Y-%m-%d %H:%M"),
        "short_ts": dt.strftime("%m-%d %H:%M"),
        "sha": sha,
        "round": round_lbl,
        "summary": summary.strip(),
    }


def is_worktree_ref(ref: Optional[str]) -> bool:
    return str(ref or "").strip().upper() in {"WORKTREE", "WT", "WORKING"}


def has_worktree_changes(repo: Path, rel_files: List[str]) -> bool:
    """Return True if any of rel_files has uncommitted working-tree or staged changes."""
    if not rel_files:
        return False
    try:
        out = subprocess.check_output(
            ["git", "-C", str(repo), "status", "--porcelain", "--", *rel_files],
            text=True,
            stderr=subprocess.DEVNULL,
        )
        return bool(out.strip())
    except Exception:
        return False


def build_git_blame_map(
    new_file: Optional[Path],
    repo: Optional[Path],
    git_file: Optional[str],
    git_ref: Optional[str],
    is_binary: bool = False,
    detected_fmt: str = "",
) -> Tuple[List[Dict[str, object]], Dict[str, object]]:
    """Extract per-line modification timestamps & commit info via git blame (plus mtime for uncommitted edits)."""
    mtime_epoch = int(new_file.stat().st_mtime) if (new_file and new_file.exists()) else int(datetime.now().timestamp())
    worktree_meta = _make_meta(mtime_epoch, "WORKTREE", "工作区未提交", "本地未提交修订（最新工作区）")
    local_fallback = _make_meta(mtime_epoch, "LOCAL", "本地文件", new_file.name if new_file else "本地文件")

    # Skip blame for binary docs and formats whose extracted text line numbers diverge from source lines
    if is_binary or (detected_fmt and detected_fmt.lower() in _TRANSFORMED_TEXT_FORMATS):
        return [], local_fallback

    cmd: Optional[List[str]] = None
    if repo and git_file and git_ref:
        if is_worktree_ref(git_ref):
            cmd = ["git", "-C", str(repo), "blame", "--line-porcelain", "--", git_file]
        else:
            safe_ref = _validate_git_ref(git_ref)
            cmd = ["git", "-C", str(repo), "blame", "--line-porcelain", safe_ref, "--", git_file]
    elif new_file and new_file.exists():
        try:
            top = subprocess.check_output(
                ["git", "-C", str(new_file.parent), "rev-parse", "--show-toplevel"],
                text=True,
                stderr=subprocess.DEVNULL,
            ).strip()
            if top:
                rel = str(new_file.resolve().relative_to(Path(top).resolve()))
                cmd = ["git", "-C", top, "blame", "--line-porcelain", "--", rel]
        except Exception:
            cmd = None

    if not cmd:
        return [], local_fallback

    try:
        out = subprocess.check_output(cmd, text=True, stderr=subprocess.DEVNULL)
    except Exception:
        return [], local_fallback

    lines_meta: List[Dict[str, object]] = []
    commit_cache: Dict[str, Dict[str, object]] = {}
    cur_sha = ""
    cur_time = mtime_epoch
    cur_summary = ""

    for raw_line in out.splitlines():
        if raw_line.startswith("\t"):
            if cur_sha == "0" * 40:
                lines_meta.append(worktree_meta)
            elif cur_sha:
                meta = commit_cache.get(cur_sha)
                if meta is None:
                    short_sha = cur_sha[:7]
                    meta = _make_meta(cur_time, short_sha, f"提交 {short_sha}", cur_summary)
                    commit_cache[cur_sha] = meta
                lines_meta.append(meta)
            else:
                lines_meta.append(local_fallback)
            continue
        if re.match(r"^[0-9a-f]{40} \d+ \d+", raw_line):
            cur_sha = raw_line.split(" ", 1)[0]
            cached = commit_cache.get(cur_sha)
            if cached:
                cur_time = int(cached["epoch"])
                cur_summary = str(cached["summary"])
            else:
                cur_time = mtime_epoch
                cur_summary = ""
        elif raw_line.startswith("author-time "):
            try:
                cur_time = int(raw_line.split(" ", 1)[1].strip())
            except ValueError:
                pass
        elif raw_line.startswith("summary "):
            cur_summary = raw_line[len("summary ") :].strip()

    if not lines_meta:
        return [], local_fallback
    newest = max(lines_meta, key=lambda m: int(m["epoch"]))
    return lines_meta, newest


def lookup_block_meta(
    block: str,
    new_text: str,
    blame_lines: List[Dict[str, object]],
    fallback_meta: Dict[str, object],
    start_pos: int = 0,
) -> Dict[str, object]:
    if not blame_lines or not block.strip():
        return fallback_meta
    idx = new_text.find(block, max(0, start_pos))
    if idx == -1 and start_pos > 0:
        idx = new_text.find(block)
    if idx == -1:
        first_line = next((ln.strip() for ln in block.splitlines() if ln.strip()), "")
        if first_line:
            idx = new_text.find(first_line, max(0, start_pos))
            if idx == -1 and start_pos > 0:
                idx = new_text.find(first_line)
    if idx == -1:
        return fallback_meta
    start_line = new_text.count("\n", 0, idx)
    n_lines = max(1, len(block.splitlines()))
    end_line = min(len(blame_lines), start_line + n_lines)
    chunk = blame_lines[start_line:end_line]
    if not chunk:
        return fallback_meta
    return max(chunk, key=lambda m: int(m["epoch"]))


def format_meta_attrs(meta: Optional[Dict[str, object]]) -> str:
    if not meta:
        return ""
    return (
        f' data-ts="{_esc(str(meta["ts"]))}"'
        f' data-short-ts="{_esc(str(meta["short_ts"]))}"'
        f' data-epoch="{int(meta["epoch"])}"'
        f' data-round="{_esc(str(meta["round"]))}"'
        f' data-commit="{_esc(str(meta["sha"]))}"'
        f' data-commit-msg="{_esc(str(meta["summary"]))}"'
    )


def load_git_bytes(repo: Path, ref: str, rel_file: str) -> bytes:
    if is_worktree_ref(ref):
        target = repo / rel_file
        if not target.is_file():
            raise ValueError(f"Worktree file not found: {target}")
        return target.read_bytes()
    safe_ref = _validate_git_ref(ref)
    return subprocess.check_output(
        ["git", "-C", str(repo), "show", f"{safe_ref}:{rel_file}"],
    )


def load_git_text(repo: Path, ref: str, rel_file: str) -> str:
    return decode_text_bytes(load_git_bytes(repo, ref, rel_file))


_CONVENTIONAL_COMMIT_RE = re.compile(
    r"^(?:feat|fix|polish|style|refactor|clarify|docs|chore|test|perf|build|ci)(?:\([^)]*\))?!?:\s*",
    re.IGNORECASE,
)
_CJK_CHAR_RE = re.compile(r"[\u4e00-\u9fff]")


def describe_git_ref(
    repo: Path,
    ref: str,
    max_summary: int = 28,
    lang: str = "zh",
    label: str = "",
) -> str:
    """Format a git ref as human-readable date + commit subject with short hash in parentheses."""
    cleaned = str(ref or "").strip()
    if not cleaned:
        return ""
    is_en = str(lang or "zh").lower().startswith("en")
    if is_worktree_ref(cleaned):
        return "Working tree" if is_en else "当前工作区"
    try:
        safe_ref = _validate_git_ref(cleaned)
        out = subprocess.check_output(
            ["git", "-C", str(repo), "log", "-1", "--format=%h%x1f%cs%x1f%s", safe_ref],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
    except Exception:
        return cleaned
    parts = out.split("\x1f", 2)
    if len(parts) < 2 or not parts[0]:
        return cleaned
    short_sha = parts[0].strip()
    date_str = parts[1].strip()
    custom_label = " ".join(str(label or "").split()).strip()
    if custom_label:
        subject = custom_label
    else:
        raw_subject = " ".join(parts[2].split()) if len(parts) > 2 else ""
        subject = _CONVENTIONAL_COMMIT_RE.sub("", raw_subject).strip()
        has_cjk = bool(_CJK_CHAR_RE.search(subject))
        # Keep baseline description in the same language as the review UI
        if not is_en and subject and not has_cjk:
            subject = ""
        elif is_en and subject and has_cjk:
            subject = ""
    if len(subject) > max_summary:
        subject = subject[:max_summary].rstrip() + "…"
    if is_en:
        if date_str and subject:
            return f'{date_str} "{subject}" ({short_sha})'
        if date_str:
            return f"{date_str} baseline ({short_sha})"
        if subject:
            return f'"{subject}" ({short_sha})'
        return short_sha
    if date_str and subject:
        return f"{date_str}「{subject}」({short_sha})"
    if date_str:
        return f"{date_str} 基线 ({short_sha})"
    if subject:
        return f"「{subject}」({short_sha})"
    return short_sha


def reload_browser_tab(html_path: Path) -> Tuple[int, str]:
    """macOS: reload already-open browser tabs matching html_path without launching browsers."""
    if sys.platform != "darwin":
        return (0, "[reload-tab] 仅支持 macOS 浏览器标签页原地刷新，请手动刷新浏览器查看更新。")

    resolved = html_path.resolve()
    target_uri = resolved.as_uri()
    target_raw = "file://" + str(resolved)

    chromium_apps = [
        ("Google Chrome", "Google Chrome.app"),
        ("Arc", "Arc.app"),
        ("Brave Browser", "Brave Browser.app"),
    ]

    def _app_installed(bundle: str) -> bool:
        for base in (Path("/Applications"), Path.home() / "Applications"):
            try:
                if (base / bundle).exists():
                    return True
            except OSError:
                continue
        return False

    installed_chromium = [name for name, bundle in chromium_apps if _app_installed(bundle)]

    chromium_blocks: List[str] = []
    for app_name in installed_chromium:
        chromium_blocks.append(f"""  if application "{app_name}" is running then
    try
      tell application "{app_name}"
        repeat with w in windows
          repeat with t in tabs of w
            set rawUrl to URL of t
            set cleanUrl to my stripQueryHash(rawUrl)
            if cleanUrl is targetUri or cleanUrl is targetRaw then
              reload t
              set reloadCount to reloadCount + 1
              if hitApps does not contain "{app_name}" then set end of hitApps to "{app_name}"
            end if
          end repeat
        end repeat
      end tell
    end try
  end if""")

    chromium_section = "\n\n".join(chromium_blocks)
    script = f"""on stripQueryHash(u)
  set s to u as text
  set qPos to offset of "?" in s
  if qPos > 0 then set s to text 1 thru (qPos - 1) of s
  set hPos to offset of "#" in s
  if hPos > 0 then set s to text 1 thru (hPos - 1) of s
  return s
end stripQueryHash

on run argv
  set targetUri to item 1 of argv
  set targetRaw to item 2 of argv
  set reloadCount to 0
  set hitApps to {{}}

{chromium_section}

  if application "Safari" is running then
    try
      tell application "Safari"
        repeat with w in windows
          repeat with t in tabs of w
            set rawUrl to URL of t
            set cleanUrl to my stripQueryHash(rawUrl)
            if cleanUrl is targetUri or cleanUrl is targetRaw then
              set URL of t to rawUrl
              set reloadCount to reloadCount + 1
              if hitApps does not contain "Safari" then set end of hitApps to "Safari"
            end if
          end repeat
        end repeat
      end tell
    end try
  end if

  set AppleScript's text item delimiters to ", "
  set appList to hitApps as text
  set AppleScript's text item delimiters to ""
  return (reloadCount as text) & "|" & appList
end run
"""
    try:
        proc = subprocess.run(
            ["osascript", "-", target_uri, target_raw],
            input=script,
            capture_output=True,
            text=True,
            timeout=5,
        )
    except subprocess.TimeoutExpired:
        return (0, "[reload-tab] 刷新浏览器超时（可能等待 macOS 自动化权限弹窗），请手动刷新浏览器查看更新。")
    except OSError as exc:
        return (0, f"[reload-tab] 无法调用 osascript（{exc}），请手动刷新浏览器查看更新。")

    if proc.returncode != 0:
        err = (proc.stderr or "").strip()
        hint = f"（{err}）" if err else ""
        return (0, f"[reload-tab] 浏览器刷新未执行{hint}（可能尚未授予终端控制浏览器权限），请手动刷新浏览器。")

    out_line = (proc.stdout or "").strip().splitlines()[-1] if (proc.stdout or "").strip() else "0|"
    parts = out_line.split("|", 1)
    try:
        count = int(parts[0].strip())
    except ValueError:
        count = 0
    browsers = parts[1].strip() if len(parts) > 1 else ""
    if count > 0:
        who = f"（{browsers}）" if browsers else ""
        return (count, f"[reload-tab] 已原地刷新 {count} 个浏览器标签页{who}")
    return (0, f"[reload-tab] 未在已打开的 Chrome / Safari / Arc / Brave 中找到匹配标签页：{target_uri}")


def _ensure_local_git_identity(repo: Path) -> None:
    """Configure repo-local fallback Git identity only when unset, so non-dev machines can commit locally."""
    for key, fallback in (("user.name", "Author"), ("user.email", "author@local")):
        try:
            res = subprocess.run(
                ["git", "-C", str(repo), "config", "--get", key],
                capture_output=True,
                text=True,
                timeout=5,
            )
            if res.returncode != 0 or not res.stdout.strip():
                subprocess.run(
                    ["git", "-C", str(repo), "config", "--local", key, fallback],
                    capture_output=True,
                    text=True,
                    timeout=5,
                    check=True,
                )
        except Exception:
            pass


def _ensure_gitignore(repo: Path) -> bool:
    """Ensure temporary review artifacts are listed in .gitignore; return True if modified."""
    gi = repo / ".gitignore"
    existing = gi.read_text(encoding="utf-8").splitlines() if gi.exists() else []
    existing_set = {ln.strip() for ln in existing}
    missing = [pat for pat in _DEFAULT_GITIGNORE_LINES if pat not in existing_set]
    if not missing:
        return False
    lines = list(existing)
    if lines and lines[-1].strip():
        lines.append("")
    lines.append("# ai-doc-diff temporary review artifacts")
    lines.extend(missing)
    gi.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return True


def _save_snapshot_files(base_dir: Path, files: Optional[List[str]]) -> List[str]:
    """Copy manuscript files into .review-baselines/ with timestamp suffix for non-Git fallback."""
    snap_dir = base_dir / ".review-baselines"
    snap_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    saved: List[str] = []
    for rel in (files or []):
        src = (base_dir / rel).resolve()
        if not src.is_file():
            continue
        dst = snap_dir / f"{src.stem}_{ts}{src.suffix}"
        shutil.copy2(src, dst)
        saved.append(str(dst.relative_to(base_dir)))
    return saved


def init_local_baseline(target_dir: Path, files: Optional[List[str]] = None) -> Dict[str, object]:
    """Idempotently initialize local-only Git archiving (or .review-baselines/ fallback) for a manuscript folder."""
    base_dir = target_dir.resolve()
    if not base_dir.is_dir():
        raise ValueError(f"目标目录不存在：{base_dir}")

    if not shutil.which("git"):
        snaps = _save_snapshot_files(base_dir, files)
        return {
            "mode": "snapshot",
            "status": "initialized",
            "dir": str(base_dir),
            "snapshots": snaps,
            "note": "未检测到 git，已自动改用 .review-baselines/ 本地快照存档。",
        }

    # Check if already inside a Git repository
    probe = subprocess.run(
        ["git", "-C", str(base_dir), "rev-parse", "--show-toplevel"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    if probe.returncode == 0 and probe.stdout.strip():
        repo_root = Path(probe.stdout.strip()).resolve()
        head_proc = subprocess.run(
            ["git", "-C", str(repo_root), "rev-parse", "--short", "HEAD"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        head_sha = head_proc.stdout.strip() if head_proc.returncode == 0 else ""
        dirty_proc = subprocess.run(
            ["git", "-C", str(repo_root), "status", "--porcelain"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        dirty_files = [ln[3:].strip() for ln in dirty_proc.stdout.splitlines() if ln.strip()]
        return {
            "mode": "git",
            "status": "already_initialized",
            "repo": str(repo_root),
            "head": head_sha,
            "dirty_files": dirty_files,
        }

    # Initialize a purely local Git repository (never adds remotes or pushes)
    subprocess.run(["git", "-C", str(base_dir), "init"], capture_output=True, text=True, timeout=15, check=True)
    _ensure_local_git_identity(base_dir)
    _ensure_gitignore(base_dir)

    if files:
        to_stage = [".gitignore"] + [f for f in files if (base_dir / f).exists()]
        subprocess.run(["git", "-C", str(base_dir), "add", "--", *to_stage], capture_output=True, text=True, timeout=15, check=True)
    else:
        subprocess.run(["git", "-C", str(base_dir), "add", "--", "."], capture_output=True, text=True, timeout=15, check=True)

    subprocess.run(
        ["git", "-C", str(base_dir), "commit", "-m", "初始版本存档"],
        capture_output=True,
        text=True,
        timeout=15,
        check=True,
    )
    head_sha = subprocess.check_output(
        ["git", "-C", str(base_dir), "rev-parse", "--short", "HEAD"],
        text=True,
        timeout=10,
    ).strip()
    return {
        "mode": "git",
        "status": "initialized",
        "repo": str(base_dir),
        "head": head_sha,
        "dirty_files": [],
    }


def stage_and_commit_milestone(
    repo: Path,
    files: Optional[List[str]],
    label: str,
) -> Dict[str, object]:
    """Commit ONLY the explicitly listed manuscript files locally (never git add -A, never push)."""
    base_dir = repo.resolve()
    clean_label = " ".join(str(label or "").split()).strip() or "阶段定稿"

    if not shutil.which("git") or not (base_dir / ".git").exists():
        # Check if base_dir is inside a parent git repo
        in_git = False
        repo_root = base_dir
        if shutil.which("git"):
            probe = subprocess.run(
                ["git", "-C", str(base_dir), "rev-parse", "--show-toplevel"],
                capture_output=True,
                text=True,
                timeout=10,
            )
            if probe.returncode == 0 and probe.stdout.strip():
                in_git = True
                repo_root = Path(probe.stdout.strip()).resolve()
        if not in_git:
            snaps = _save_snapshot_files(base_dir, files)
            return {
                "mode": "snapshot",
                "committed": bool(snaps),
                "commit": "",
                "snapshots": snaps,
            }
        base_dir = repo_root

    if not files:
        raise ValueError("阶段定稿提交必须通过 --file 明确指定本轮修改的文稿路径（禁止整目录 git add -A）")

    _ensure_local_git_identity(base_dir)
    subprocess.run(["git", "-C", str(base_dir), "add", "--", *files], capture_output=True, text=True, timeout=15, check=True)
    diff_cached = subprocess.run(
        ["git", "-C", str(base_dir), "diff", "--cached", "--quiet", "--", *files],
        capture_output=True,
        timeout=10,
    )
    committed = False
    if diff_cached.returncode != 0:
        subprocess.run(
            ["git", "-C", str(base_dir), "commit", "-m", f"阶段定稿：{clean_label}", "--", *files],
            capture_output=True,
            text=True,
            timeout=15,
            check=True,
        )
        committed = True

    head_sha = subprocess.check_output(
        ["git", "-C", str(base_dir), "rev-parse", "--short", "HEAD"],
        text=True,
        timeout=10,
    ).strip()
    return {
        "mode": "git",
        "committed": committed,
        "commit": head_sha,
        "repo": str(base_dir),
        "files": list(files),
    }

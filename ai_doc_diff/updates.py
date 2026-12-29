#!/usr/bin/env python3
"""Privacy-respecting update check and safe self-upgrade helpers (stdlib only)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.parse
import io
import urllib.request
import zipfile
from pathlib import Path
from typing import Dict, Optional

from .version import REPO_ROOT, __version__, get_app_version, is_newer_version, is_valid_semver

UPDATE_BASE_URL = "https://diff.eunofield.com"
UPDATE_MANIFEST_URL = f"{UPDATE_BASE_URL}/version.json"
MIRROR_ZIP_URL = f"{UPDATE_BASE_URL}/ai-doc-diff.zip"
UPDATE_CHECK_TTL_SECONDS = 86400
UPDATE_CACHE_PATH = Path.home() / ".cache" / "ai-doc-diff" / "update_check.json"
DEFAULT_RELEASE_URL = "https://github.com/eunofield/ai-doc-diff"
_ALLOWED_RELEASE_PREFIXES = (
    "https://github.com/eunofield/ai-doc-diff",
    "https://diff.eunofield.com",
)


def _sanitize_release_url(raw_url: str) -> str:
    candidate = str(raw_url or "").strip()
    if not candidate:
        return DEFAULT_RELEASE_URL
    parsed = urllib.parse.urlparse(candidate)
    if parsed.scheme.lower() != "https":
        return DEFAULT_RELEASE_URL
    normalized = f"https://{parsed.netloc.lower()}{parsed.path}"
    for prefix in _ALLOWED_RELEASE_PREFIXES:
        if normalized == prefix or normalized.startswith(prefix + "/"):
            return candidate
    return DEFAULT_RELEASE_URL


def _is_update_check_disabled(cli_flag: bool = False) -> bool:
    if cli_flag:
        return True
    for env_key in ("AI_DOC_DIFF_NO_UPDATE_CHECK", "NO_UPDATE_CHECK"):
        val = os.environ.get(env_key, "").strip().lower()
        if val in {"1", "true", "yes", "on"}:
            return True
    return False


def build_ai_upgrade_prompt(latest_version: str, release_url: str = DEFAULT_RELEASE_URL) -> str:
    """Build a one-sentence Chinese instruction users can paste to their AI assistant to upgrade cleanly."""
    ver = str(latest_version or "").strip().lstrip("vV")
    ver_part = f" v{ver}" if (ver and is_valid_semver(ver)) else ""
    safe_url = _sanitize_release_url(release_url)
    return (
        f"请帮我将本机的 ai-doc-diff 工具更新到最新版本{ver_part}："
        "在 ai-doc-diff 独立工具目录执行 `python3 generate_diff.py --upgrade`（自动兼容 git pull --ff-only 或国内镜像包更新，不要改动我的文章仓库），"
        f"然后重新阅读本地最新的 SKILL.md 和 CHANGELOG.md（{safe_url}），后续请按新版本规范执行。"
    )


def fetch_update_manifest(
    current_version: str = __version__,
    timeout: float = 1.5,
    force: bool = False,
    cache_path: Path = UPDATE_CACHE_PATH,
) -> Optional[Dict[str, object]]:
    """Fetch static version.json with optional 24h local cache; zero telemetry."""
    now = time.time()
    if not force:
        try:
            if cache_path.exists():
                cached = json.loads(cache_path.read_text(encoding="utf-8"))
                if (
                    isinstance(cached, dict)
                    and is_valid_semver(str(cached.get("version", "")))
                    and (now - float(cached.get("checked_at", 0))) < UPDATE_CHECK_TTL_SECONDS
                ):
                    cached["releaseUrl"] = _sanitize_release_url(str(cached.get("releaseUrl", "")))
                    return cached
        except Exception:
            pass

    try:
        req = urllib.request.Request(
            UPDATE_MANIFEST_URL,
            headers={"User-Agent": f"ai-doc-diff/{current_version}"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode("utf-8", errors="replace"))
        if isinstance(payload, dict):
            raw_ver = str(payload.get("version", "")).strip().lstrip("vV")
            if not is_valid_semver(raw_ver):
                return None
            data: Dict[str, object] = {
                "checked_at": now,
                "version": raw_ver,
                "released": str(payload.get("released", "")).strip()[:32],
                "summary": str(payload.get("summary", "")).strip()[:400],
                "releaseUrl": _sanitize_release_url(str(payload.get("releaseUrl", DEFAULT_RELEASE_URL))),
                "upgradeCmd": "git pull --ff-only",
            }
            try:
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                cache_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            except OSError:
                pass
            return data
    except Exception:
        return None
    return None


def check_for_update_cli(
    current_version: str = __version__,
    disabled: bool = False,
    timeout: float = 1.5,
    force: bool = False,
    cache_path: Path = UPDATE_CACHE_PATH,
) -> Optional[Dict[str, str]]:
    """Silently check static version.json at most once per 24h; never blocks or sends user data."""
    if not force and _is_update_check_disabled(disabled):
        return None
    data = fetch_update_manifest(current_version=current_version, timeout=timeout, force=force, cache_path=cache_path)
    if not data:
        return None
    latest = str(data.get("version", "")).strip().lstrip("vV")
    release_url = _sanitize_release_url(str(data.get("releaseUrl", DEFAULT_RELEASE_URL)))
    if latest and is_valid_semver(latest) and is_newer_version(latest, current_version):
        return {
            "version": latest,
            "released": str(data.get("released", "")),
            "summary": str(data.get("summary", "")),
            "releaseUrl": release_url,
            "upgradeCmd": "git pull --ff-only",
            "aiPrompt": build_ai_upgrade_prompt(latest, release_url),
        }
    return None


def _extract_mirror_zip_safely(zip_bytes: bytes, tool_dir: Path) -> int:
    """Extract trusted runtime ZIP into tool_dir with strict anti-zip-slip validation."""
    resolved_root = tool_dir.resolve()
    extracted = 0
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        for info in zf.infolist():
            name = info.filename
            if not name or name.endswith("/"):
                continue
            rel = Path(name)
            if rel.is_absolute() or ".." in rel.parts or ".git" in rel.parts:
                raise ValueError(f"Unsafe archive entry blocked: {name!r}")
            dest = (resolved_root / rel).resolve()
            if resolved_root != dest and resolved_root not in dest.parents:
                raise ValueError(f"Archive path escape blocked: {name!r}")
            dest.parent.mkdir(parents=True, exist_ok=True)
            tmp = dest.with_name(f".{dest.name}.upgrade.tmp")
            tmp.write_bytes(zf.read(info))
            tmp.replace(dest)
            extracted += 1
    return extracted


def _upgrade_from_mirror_zip(tool_dir: Path, zip_url: str = MIRROR_ZIP_URL, timeout: float = 20.0) -> int:
    """Update a non-git ZIP installation directly from the official mirror archive."""
    safe_zip_url = _sanitize_release_url(zip_url)
    old_ver = get_app_version()
    try:
        req = urllib.request.Request(
            safe_zip_url,
            headers={"User-Agent": f"ai-doc-diff/{old_ver}"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            zip_bytes = resp.read()
        count = _extract_mirror_zip_safely(zip_bytes, tool_dir)
    except Exception as exc:
        print(
            f"[upgrade] 镜像压缩包更新失败（{exc}）。\n"
            f"可继续使用当前本地版本，或手动下载：{MIRROR_ZIP_URL}（或 {DEFAULT_RELEASE_URL}）。",
            file=sys.stderr,
        )
        return 1

    new_ver = (tool_dir / "VERSION").read_text(encoding="utf-8").strip() if (tool_dir / "VERSION").is_file() else old_ver
    if new_ver == old_ver:
        print(f"[upgrade] 已通过镜像包同步 {count} 个运行时文件，当前版本：v{new_ver}（已是最新）。")
    else:
        print(f"[upgrade] 已通过镜像包完成更新：v{old_ver} → v{new_ver}（共更新 {count} 个文件）")
        print("[upgrade] 如通过 AI 助手调用本工具，建议让 AI 助手重新阅读最新的 SKILL.md。")
    return 0


def run_self_upgrade(tool_dir: Optional[Path] = None, zip_url: str = MIRROR_ZIP_URL) -> int:
    """Safely update the standalone ai-doc-diff directory via git pull --ff-only or mirror ZIP."""
    tool_dir = (tool_dir or REPO_ROOT).resolve()
    if not (tool_dir / ".git").exists():
        return _upgrade_from_mirror_zip(tool_dir, zip_url=zip_url)

    try:
        head_check = subprocess.run(
            ["git", "-C", str(tool_dir), "symbolic-ref", "-q", "HEAD"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if head_check.returncode != 0:
            print(
                "[upgrade] 当前处于分离头指针状态（detached HEAD），已停止自动更新以免影响当前快照。",
                file=sys.stderr,
            )
            return 1
        status = subprocess.check_output(
            ["git", "-C", str(tool_dir), "status", "--porcelain"],
            text=True,
            stderr=subprocess.STDOUT,
            timeout=10,
        ).strip()
    except Exception as exc:
        print(f"[upgrade] 无法检查 Git 状态：{exc}", file=sys.stderr)
        return 1

    if status:
        print(
            "[upgrade] 检测到工具目录存在未提交的本地修改，已停止自动更新以免覆盖你的改动。\n"
            f"工具目录：{tool_dir}",
            file=sys.stderr,
        )
        return 1

    old_ver = get_app_version()
    try:
        proc = subprocess.run(
            ["git", "-C", str(tool_dir), "pull", "--ff-only"],
            capture_output=True,
            text=True,
            timeout=30,
        )
    except subprocess.TimeoutExpired:
        print("[upgrade] git pull 超时（30s），请检查网络连接后重试。", file=sys.stderr)
        return 1
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "").strip()
        print(f"[upgrade] 更新失败：{err}", file=sys.stderr)
        return proc.returncode

    new_ver = get_app_version()
    if old_ver == new_ver:
        print(f"[upgrade] 已同步最新代码，当前版本：v{new_ver}（已是最新）。")
    else:
        print(f"[upgrade] 更新完成：v{old_ver} → v{new_ver}")
        print("[upgrade] 如通过 AI 助手调用本工具，建议让 AI 助手重新阅读最新的 SKILL.md 与 CHANGELOG.md。")
    return 0

"""Local milestone archiving and history manifest management for ai-doc-diff."""

from __future__ import annotations

import json
import os
import re
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from urllib.parse import quote

_DOC_CTX_RE = re.compile(
    r'(<script\s+id="doc-context-data"\s+type="application/json">)([\s\S]*?)(</script>)'
)
_NOTES_RE = re.compile(
    r'<script\s+id="margin-notes-data"\s+type="application/json">([\s\S]*?)</script>'
)


def _safe_json_for_script(data: object) -> str:
    raw = json.dumps(data, ensure_ascii=False)
    return (
        raw.replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def _slugify_label(label: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|#%&\s]+', "-", label.strip())
    cleaned = re.sub(r"-{2,}", "-", cleaned).strip("-._")
    return cleaned[:40] or "milestone"


def _rel_href(from_html: Path, target_file: Path) -> str:
    try:
        rel = os.path.relpath(target_file.resolve(), from_html.resolve().parent)
    except ValueError:
        rel = target_file.name
    return quote(Path(rel).as_posix(), safe="/")


def _extract_doc_context(html_text: str) -> Dict[str, object]:
    m = _DOC_CTX_RE.search(html_text)
    if not m:
        return {}
    raw = m.group(2).strip()
    if not raw or raw.startswith("{{"):
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def _extract_note_count(html_text: str) -> int:
    m = _NOTES_RE.search(html_text)
    if not m:
        return 0
    raw = m.group(1).strip()
    if not raw or raw.startswith("{{"):
        return 0
    try:
        data = json.loads(raw)
        return len(data) if isinstance(data, list) else 0
    except json.JSONDecodeError:
        return 0


def _inject_doc_context(html_text: str, doc_ctx: Dict[str, object]) -> str:
    serialized = _safe_json_for_script(doc_ctx)
    return _DOC_CTX_RE.sub(
        lambda m: f"{m.group(1)}\n{serialized}\n{m.group(3)}",
        html_text,
        count=1,
    )


def default_archive_dir_for(review_html: Path) -> Path:
    return review_html.parent / f"{review_html.stem}.history"


def load_history_manifest(archive_dir: Path) -> Dict[str, object]:
    manifest_path = archive_dir / "history.json"
    if not manifest_path.is_file():
        return {"version": 1, "milestones": []}
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("milestones"), list):
            return data
    except (OSError, json.JSONDecodeError):
        pass
    return {"version": 1, "milestones": []}


def build_history_context(
    archive_dir: Path,
    from_html: Path,
    *,
    is_archived: bool = False,
    current_milestone_id: str = "",
    active_review_path: Optional[Path] = None,
) -> Optional[Dict[str, object]]:
    manifest = load_history_manifest(archive_dir)
    raw_items = manifest.get("milestones", [])
    if not isinstance(raw_items, list) or not raw_items:
        return None

    items: List[Dict[str, object]] = []
    for raw in raw_items:
        if not isinstance(raw, dict):
            continue
        fname = str(raw.get("file", "")).strip()
        if not fname:
            continue
        target = archive_dir / fname
        if not target.is_file():
            continue
        items.append({
            "id": str(raw.get("id", "")),
            "date": str(raw.get("date", "")),
            "label": str(raw.get("label", "")),
            "commit": str(raw.get("commit", "")),
            "range": str(raw.get("range", "")),
            "changedCount": int(raw.get("changedCount", 0) or 0),
            "totalCount": int(raw.get("totalCount", 0) or 0),
            "noteCount": int(raw.get("noteCount", 0) or 0),
            "href": _rel_href(from_html, target),
        })

    if not items:
        return None

    ctx: Dict[str, object] = {
        "isArchived": bool(is_archived),
        "currentMilestoneId": current_milestone_id,
        "milestones": items,
    }
    if active_review_path is not None:
        ctx["currentHref"] = _rel_href(from_html, active_review_path)
    else:
        cur_rel = str(manifest.get("currentFile", "")).strip()
        if cur_rel:
            ctx["currentHref"] = _rel_href(from_html, (archive_dir / cur_rel).resolve())
    return ctx


def _detect_head_commit(repo: Optional[Path]) -> Tuple[str, str]:
    if not repo:
        return "", ""
    try:
        sha = subprocess.check_output(
            ["git", "-C", str(repo), "rev-parse", "--short", "HEAD"],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
        dt = subprocess.check_output(
            ["git", "-C", str(repo), "show", "-s", "--format=%cs", "HEAD"],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
        return sha, dt
    except (subprocess.CalledProcessError, OSError):
        return "", ""


def archive_milestone_html(
    source_html: Path,
    archive_dir: Path,
    *,
    label: str,
    commit: str = "",
    git_range: str = "",
    repo: Optional[Path] = None,
    active_review_path: Optional[Path] = None,
) -> Dict[str, object]:
    """Archive a finalized review HTML into archive_dir and update history.json."""
    if not source_html.is_file():
        raise FileNotFoundError(f"Review HTML not found: {source_html}")

    archive_dir.mkdir(parents=True, exist_ok=True)
    html_text = source_html.read_text(encoding="utf-8")
    doc_ctx = _extract_doc_context(html_text)

    head_sha, head_date = _detect_head_commit(repo)
    short_commit = (commit or head_sha).strip()[:12]
    date_str = head_date or datetime.now().strftime("%Y-%m-%d")
    clean_label = (label or "").strip() or (f"定稿 {date_str}")
    slug = _slugify_label(clean_label)

    manifest = load_history_manifest(archive_dir)
    milestones: List[Dict[str, object]] = [
        m for m in manifest.get("milestones", []) if isinstance(m, dict)
    ]

    seq = len(milestones) + 1
    token = short_commit or f"r{seq:02d}"
    milestone_id = f"m-{date_str.replace('-', '')}-{token}"
    base_name = f"{date_str}_{token}_{slug}.html"
    dest_html = archive_dir / base_name
    suffix = 2
    while dest_html.exists() and not any(m.get("id") == milestone_id and m.get("file") == base_name for m in milestones):
        base_name = f"{date_str}_{token}_{slug}_{suffix}.html"
        dest_html = archive_dir / base_name
        milestone_id = f"m-{date_str.replace('-', '')}-{token}-{suffix}"
        suffix += 1

    active_path = (active_review_path or source_html).resolve()
    entry: Dict[str, object] = {
        "id": milestone_id,
        "date": date_str,
        "createdAt": datetime.now().isoformat(timespec="seconds"),
        "label": clean_label,
        "commit": short_commit,
        "range": (git_range or str(doc_ctx.get("gitRange", ""))).strip(),
        "changedCount": int(doc_ctx.get("changedCount", 0) or 0),
        "totalCount": int(doc_ctx.get("totalCount", 0) or 0),
        "noteCount": _extract_note_count(html_text),
        "file": base_name,
    }

    milestones = [m for m in milestones if m.get("id") != milestone_id]
    milestones.insert(0, entry)

    manifest["version"] = 1
    manifest["currentFile"] = os.path.relpath(active_path, archive_dir.resolve()).replace("\\", "/")
    manifest["milestones"] = milestones

    dest_html.write_text(html_text, encoding="utf-8")
    manifest_path = archive_dir / "history.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    for m in milestones:
        fname = str(m.get("file", "")).strip()
        mid = str(m.get("id", "")).strip()
        if not fname:
            continue
        m_path = archive_dir / fname
        if not m_path.is_file():
            continue
        m_html = m_path.read_text(encoding="utf-8")
        m_ctx = _extract_doc_context(m_html)
        h_ctx = build_history_context(
            archive_dir,
            m_path,
            is_archived=True,
            current_milestone_id=mid,
            active_review_path=active_path,
        )
        if h_ctx is not None:
            m_ctx["history"] = h_ctx
            m_path.write_text(_inject_doc_context(m_html, m_ctx), encoding="utf-8")

    return {
        "ok": True,
        "milestone": entry,
        "archivedHtml": str(dest_html),
        "manifestPath": str(manifest_path),
        "totalMilestones": len(milestones),
    }

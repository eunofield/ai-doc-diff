#!/usr/bin/env python3
"""Read, extract, and summarize embedded review state from saved HTML/JSON files."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Dict, List, Optional

DEFAULT_REVIEW_STATE: Dict[str, object] = {
    "version": 1,
    "updatedAt": "",
    "notes": {},
    "sections": {},
    "customNotes": [],
}


def empty_review_state() -> Dict[str, object]:
    """Return a fresh empty review state dict without sharing mutable containers."""
    return {
        "version": 1,
        "updatedAt": "",
        "notes": {},
        "sections": {},
        "customNotes": [],
    }


_empty_review_state = empty_review_state


def _extract_script_json_payload(raw_html: str, script_id: str) -> Optional[str]:
    """Find <script ... id="..."> JSON payload regardless of attribute order."""
    pat = rf'<script\b[^>]*\bid="{re.escape(script_id)}"[^>]*>([\s\S]*?)</script>'
    m = re.search(pat, raw_html, flags=re.IGNORECASE)
    if not m:
        return None
    return m.group(1).strip()


def extract_review_state(path: Path) -> Dict[str, object]:
    """从已保存的 HTML 审阅文件（#review-state）或 JSON 文件中读取审阅状态。"""
    raw = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        data = json.loads(raw)
    else:
        payload = _extract_script_json_payload(raw, "review-state")
        if not payload or payload == "{{REVIEW_STATE_JSON}}":
            return _empty_review_state()
        data = json.loads(payload)
    if not isinstance(data, dict):
        return _empty_review_state()
    raw_custom = data.get("customNotes")
    custom_notes = [item for item in raw_custom if isinstance(item, dict)] if isinstance(raw_custom, list) else []
    return {
        "version": int(data.get("version", 1) or 1),
        "updatedAt": str(data.get("updatedAt", "") or ""),
        "notes": data.get("notes") if isinstance(data.get("notes"), dict) else {},
        "sections": data.get("sections") if isinstance(data.get("sections"), dict) else {},
        "customNotes": custom_notes,
    }


def extract_storage_key(path: Optional[Path]) -> Optional[str]:
    """从已有 HTML 审阅文件中提取原有 localStorage KEY，避免重生成改标题后丢失浏览器本地审阅状态。"""
    if path is None or not path.exists() or path.suffix.lower() == ".json":
        return None
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError:
        return None
    m = re.search(r'const\s+KEY\s*=\s*("[^"]+");', raw)
    if not m:
        return None
    try:
        val = json.loads(m.group(1))
    except json.JSONDecodeError:
        return None
    if isinstance(val, str) and val and val != "{{STORAGE_KEY_JSON}}":
        return val
    return None


def extract_embedded_json_list(path: Optional[Path], script_id: str, placeholder: str) -> List[Dict[str, object]]:
    """从已有 HTML 审阅文件中提取内嵌的 JSON 列表（如 #margin-notes-data / #reusable-rules-data）。"""
    if not path or not path.exists() or path.suffix.lower() not in {".html", ".htm"}:
        return []
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError:
        return []
    payload = _extract_script_json_payload(raw, script_id)
    if not payload or payload == placeholder:
        return []
    try:
        data = json.loads(payload)
    except json.JSONDecodeError:
        return []
    return [item for item in data if isinstance(item, dict)] if isinstance(data, list) else []


def find_sidecar_notes_path(out_path: Path) -> Optional[Path]:
    """探测输出 HTML 同路径的侧车批注文件（<name>.notes.json）。"""
    sidecar = out_path.with_suffix(".notes.json")
    return sidecar if sidecar.exists() and sidecar.is_file() else None


def format_review_summary(state: Dict[str, object]) -> Dict[str, object]:
    """整理供 AI Agent 直接读取的审阅摘要（已接受锁定项 + 需修改意见 + 已审阅章节）。"""
    notes = state.get("notes") if isinstance(state.get("notes"), dict) else {}
    sections = state.get("sections") if isinstance(state.get("sections"), dict) else {}
    approved = []
    revise = []
    rejected = []
    for key, rec in notes.items():
        if not isinstance(rec, dict):
            continue
        status = str(rec.get("status", "") or "")
        item = {
            "id": key,
            "title": str(rec.get("title", "") or ""),
            "section": str(rec.get("section", "") or ""),
            "comment": str(rec.get("comment", "") or ""),
            "batchGroup": str(rec.get("batchGroup", "") or ""),
            "scopeType": str(rec.get("scopeType", "") or ""),
            "scopeLabel": str(rec.get("scopeLabel", "") or ""),
            "updatedAt": str(rec.get("updatedAt", "") or ""),
        }
        if status == "approved":
            approved.append(item)
        elif status == "rejected":
            rejected.append(item)
        elif status == "revise" or item["comment"].strip():
            revise.append(item)
    grouped_revise: Dict[str, List[Dict[str, str]]] = {}
    for item in revise:
        bg = item.get("batchGroup", "").strip()
        comment_clean = item.get("comment", "").strip()
        if bg:
            gkey = f"group:{bg}"
        elif comment_clean:
            gkey = f"comment:{comment_clean}"
        else:
            continue
        grouped_revise.setdefault(gkey, []).append(item)
    batch_revise_groups = []
    for gkey, members in grouped_revise.items():
        first = members[0]
        is_module_scope = bool(first.get("scopeType", "").strip())
        if len(members) < 2 and not is_module_scope:
            continue
        batch_revise_groups.append({
            "batchGroup": first.get("batchGroup", "") if gkey.startswith("group:") else "",
            "scopeType": first.get("scopeType", ""),
            "scopeLabel": first.get("scopeLabel", ""),
            "comment": first.get("comment", ""),
            "note_ids": [m["id"] for m in members],
            "count": len(members),
        })
    checked_sections = sorted(k for k, v in sections.items() if v)
    raw_custom = state.get("customNotes") if isinstance(state.get("customNotes"), list) else []
    custom_notes = []
    for rec in raw_custom:
        if not isinstance(rec, dict):
            continue
        replacement = str(rec.get("replacement", "") or "")
        comment = str(rec.get("comment", "") or "")
        is_del_ref = bool(rec.get("isDeletedRef", False))
        is_del_prop = (not is_del_ref) and bool(rec.get("isDeleteProposal", False))
        kind = (
            "deleted_ref"
            if is_del_ref
            else ("delete_proposal" if is_del_prop else ("replace" if replacement.strip() else "comment"))
        )
        custom_notes.append({
            "id": str(rec.get("id", "") or ""),
            "kind": kind,
            "isDeletedRef": is_del_ref,
            "isDeleteProposal": is_del_prop,
            "section": str(rec.get("section", "") or ""),
            "secTitle": str(rec.get("secTitle", "") or ""),
            "quote": str(rec.get("quote", "") or ""),
            "prefix": str(rec.get("prefix", "") or ""),
            "suffix": str(rec.get("suffix", "") or ""),
            "replacement": replacement,
            "comment": comment,
            "createdAt": str(rec.get("createdAt", "") or ""),
            "updatedAt": str(rec.get("updatedAt", "") or ""),
        })
    return {
        "version": state.get("version", 1),
        "updatedAt": state.get("updatedAt", ""),
        "counts": {
            "approved": len(approved),
            "revise": len(revise),
            "rejected": len(rejected),
            "custom_notes": len(custom_notes),
            "checked_sections": len(checked_sections),
        },
        "approved": approved,
        "revise": revise,
        "rejected": rejected,
        "custom_notes": custom_notes,
        "batch_revise_groups": batch_revise_groups,
        "checked_sections": checked_sections,
    }

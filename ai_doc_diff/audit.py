#!/usr/bin/env python3
"""Schema and review-quality audit for margin notes and reusable rules."""

from __future__ import annotations

import difflib
import json
from typing import Dict, List


def audit_notes_and_rules(
    notes: List[Dict[str, object]],
    rules: List[Dict[str, object]],
    valid_section_ids: set[str],
) -> List[str]:
    """Validate margin notes and reusable rules against review-quality & schema standards."""
    warnings: List[str] = []
    note_by_id: Dict[str, Dict[str, object]] = {}
    seen_reasons: Dict[str, str] = {}
    valid_kinds = {"style", "mod", "del", "ins", "move", "method", "data"}

    for idx, note in enumerate(notes):
        if not isinstance(note, dict):
            warnings.append(f"旁注 #{idx + 1} 必须是 JSON 对象")
            continue
        nid = str(note.get("id", "")).strip() or f"note#{idx + 1}"
        if nid in note_by_id:
            warnings.append(f"重复旁注 ID: {nid}")
        note_by_id[nid] = note

        sec = str(note.get("section", "")).strip()
        if sec and valid_section_ids and sec not in valid_section_ids:
            suggestions = difflib.get_close_matches(sec, sorted(valid_section_ids), n=2, cutoff=0.35)
            hint = f"（建议改用：{', '.join(suggestions)}）" if suggestions else f"（可用章节：{', '.join(sorted(valid_section_ids)[:6])}）"
            warnings.append(f"旁注 {nid} 指向未知章节 section='{sec}'{hint}")

        # Schema completeness checks (prevent silent blank cards)
        if "type" in note and not str(note.get("kind", "")).strip():
            warnings.append(f"旁注 {nid} 使用了无效字段 'type'，请改用 'kind'（如 style/mod/del/ins/move/method/data）")
        if "match" in note and not note.get("anchors") and not note.get("diffAnchors"):
            warnings.append(f"旁注 {nid} 使用了无效字段 'match'，请改用字符串数组 'anchors'（或 'diffAnchors'）")

        for req_key, req_label in (("title", "标题"), ("round", "类别标签"), ("kind", "修改类型"), ("action", "改动说明")):
            if not str(note.get(req_key, "")).strip():
                warnings.append(f"旁注 {nid} 缺少必填字段 {req_key}（{req_label}），会导致卡片内容空白")

        kind = str(note.get("kind", "")).strip().lower()
        if kind and kind not in valid_kinds:
            warnings.append(f"旁注 {nid} 的 kind='{kind}' 不在支持列表 {sorted(valid_kinds)} 内")

        anchors = note.get("anchors")
        diff_anchors = note.get("diffAnchors")
        has_anchor = (
            (isinstance(anchors, list) and any(isinstance(a, str) and a.strip() for a in anchors))
            or (isinstance(diff_anchors, list) and any(isinstance(a, str) and a.strip() for a in diff_anchors))
        )
        if not has_anchor:
            warnings.append(f"旁注 {nid} 缺少非空字符串数组 anchors（或 diffAnchors），前端无法绑定到正文段落")

        reason = str(note.get("reason", "")).strip()
        if not reason:
            warnings.append(f"旁注 {nid} 缺少修改理由 (reason)")
        elif reason in seen_reasons:
            warnings.append(f"旁注 {nid} 与 {seen_reasons[reason]} 的 reason 文案完全重复")
        else:
            seen_reasons[reason] = nid

        raw_prov = note.get("provenance")
        if raw_prov is not None and not isinstance(raw_prov, str):
            warnings.append(f"旁注 {nid} 的 provenance 必须为字符串，不能传对象或数组")
        prov = raw_prov.strip() if isinstance(raw_prov, str) else ""
        if kind in {"del", "ins", "move"} and not prov:
            warnings.append(
                f"旁注 {nid} (kind='{kind}') 未填写 provenance（建议明确标注整段删除、全新撰写或移入/移出来源）"
            )

    for nid, note in note_by_id.items():
        def _extract_targets(n_obj: Dict[str, object]) -> List[str]:
            t_ids: List[str] = []
            raw_list = n_obj.get("jumpToNotes")
            if isinstance(raw_list, list):
                for entry in raw_list:
                    if isinstance(entry, str) and entry.strip():
                        t_ids.append(entry.strip())
                    elif isinstance(entry, dict) and str(entry.get("noteId", "")).strip():
                        t_ids.append(str(entry["noteId"]).strip())
            single = str(n_obj.get("jumpToNote", "")).strip()
            if single and single not in t_ids:
                t_ids.append(single)
            return t_ids

        for target in _extract_targets(note):
            if target not in note_by_id:
                suggestions = difflib.get_close_matches(target, sorted(note_by_id.keys()), n=2, cutoff=0.45)
                hint = f"（是否指：{', '.join(suggestions)}？）" if suggestions else ""
                warnings.append(f"旁注 {nid} 的跳转目标 '{target}' 不存在{hint}")
            else:
                back_targets = _extract_targets(note_by_id[target])
                if nid not in back_targets:
                    snippet = json.dumps(
                        {"noteId": nid, "label": f"返回关联处：{nid} ↗"},
                        ensure_ascii=False,
                    )
                    warnings.append(
                        f"旁注 {nid} -> {target} 仅为单向跳转（请在 {target} 的 jumpToNotes 中补齐：{snippet}）"
                    )

    for ridx, rule in enumerate(rules):
        if not isinstance(rule, dict):
            warnings.append(f"规则 #{ridx + 1} 必须是 JSON 对象")
            continue
        rid = str(rule.get("ruleId", "")).strip()
        if not rid:
            hint = "（检测到旧键 'id'，请改用 'ruleId'）" if "id" in rule else ""
            warnings.append(f"规则 #{ridx + 1} 缺少必填字段 ruleId{hint}")
        elif rid == "rule-general-edit":
            warnings.append("检测到兜底规则 rule-general-edit，请替换为具名规则或具体旁注")
        elif not rid.startswith("rule-"):
            warnings.append(f"规则 '{rid}' 的 ruleId 建议以 'rule-' 开头")

        rlabel = rid or f"rule#{ridx + 1}"
        if "label" in rule and not str(rule.get("title", "")).strip():
            warnings.append(f"规则 {rlabel} 使用了无效字段 'label'，请改用 'title'")
        if "description" in rule and not str(rule.get("reason", "")).strip():
            warnings.append(f"规则 {rlabel} 使用了无效字段 'description'，请改用 'action' 与 'reason'")
        for req_key, req_label in (("title", "标题"), ("action", "改动说明"), ("reason", "修改理由")):
            if not str(rule.get(req_key, "")).strip():
                warnings.append(f"规则 {rlabel} 缺少必填字段 {req_key}（{req_label}）")

        has_pat = any(
            isinstance(rule.get(pk), list) and any(isinstance(p, str) and p.strip() for p in rule.get(pk))  # type: ignore[union-attr]
            for pk in ("strictDiffPatterns", "delPatterns", "insPatterns", "patterns")
        )
        if not has_pat:
            warnings.append(
                f"规则 {rlabel} 缺少匹配模式（需至少提供 patterns / delPatterns / insPatterns / strictDiffPatterns 之一）"
            )

    return warnings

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
    thread_labels: Dict[str, Dict[str, str]] = {}  # tid -> {label: first_nid}
    thread_members: Dict[str, List[str]] = {}
    thread_summaries: set[str] = set()
    valid_kinds = {"style", "mod", "del", "ins", "move", "method", "data"}
    boilerplate_phrases = {
        "局部措辞与衔接微调",
        "局部微调",
        "微调措辞",
        "措辞微调",
        "优化表达",
        "润色表达",
        "调整表述",
        "略",
        "待补充",
        "[待补充]",
        "tbd",
        "todo",
        "...",
        "…",
        "minor edits",
        "minor wording adjustment",
    }

    for idx, note in enumerate(notes):
        if not isinstance(note, dict):
            warnings.append(f"旁注 #{idx + 1} 必须是 JSON 对象")
            continue
        raw_nid = str(note.get("id", "")).strip()
        nid = raw_nid or f"note#{idx + 1}"
        if not raw_nid:
            warnings.append(f"旁注 #{idx + 1} 缺少必填字段 id（跨轮继承审阅状态需要稳定唯一的 id）")
        elif raw_nid.startswith("rule-"):
            warnings.append(f"旁注 {nid} 的 id 不应以 'rule-' 开头（'rule-' 前缀保留给全局规则，否则会破坏跨轮审阅状态继承）")
        if nid in note_by_id:
            warnings.append(f"重复旁注 ID: {nid}")
        note_by_id[nid] = note

        sec = str(note.get("section", "")).strip()
        if not sec:
            warnings.append(f"旁注 {nid} 缺少必填字段 section（省略 section 会导致旁注广播匹配到全篇所有章节）")
        elif valid_section_ids and sec not in valid_section_ids:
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

        action_txt = str(note.get("action", "")).strip()
        if action_txt and action_txt.lower() in boilerplate_phrases:
            warnings.append(f"旁注 {nid} 的 action='{action_txt}' 属于空泛模板话术，请写明具体「原表达 → 改后表达」")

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
        elif reason.lower() in boilerplate_phrases:
            warnings.append(f"旁注 {nid} 的 reason='{reason}' 属于空泛模板话术，请写明本处改动的具体论证或行文理由")
        elif reason in seen_reasons:
            warnings.append(f"旁注 {nid} 与 {seen_reasons[reason]} 的 reason 文案完全重复")
        else:
            seen_reasons[reason] = nid

        tid = str(note.get("thread", "")).strip()
        tlabel = str(note.get("threadLabel", "")).strip()
        tsummary = str(note.get("threadSummary", "")).strip()
        if (tlabel or tsummary) and not tid:
            warnings.append(f"旁注 {nid} 填写了 threadLabel/threadSummary 但未填写 thread，前端无法归入脉络")
        if tid:
            thread_members.setdefault(tid, []).append(nid)
            if tlabel:
                thread_labels.setdefault(tid, {}).setdefault(tlabel, nid)
            if tsummary:
                thread_summaries.add(tid)

        raw_prov = note.get("provenance")
        if raw_prov is not None and not isinstance(raw_prov, str):
            warnings.append(f"旁注 {nid} 的 provenance 必须为字符串，不能传对象或数组")
        prov = raw_prov.strip() if isinstance(raw_prov, str) else ""
        if kind in {"del", "ins", "move"} and not prov:
            warnings.append(
                f"旁注 {nid} (kind='{kind}') 未填写 provenance（建议明确标注整段删除、全新撰写或移入/移出来源）"
            )

    for tid, members in thread_members.items():
        labels_map = thread_labels.get(tid, {})
        if not labels_map:
            warnings.append(f"修改脉络 '{tid}'（涉及 {members[0]} 等 {len(members)} 条旁注）未提供可读的 threadLabel，界面将直接暴露内部 ID")
        elif len(labels_map) > 1:
            pairs = " vs ".join(f"「{lbl}」({first_id})" for lbl, first_id in labels_map.items())
            warnings.append(f"修改脉络 '{tid}' 的 threadLabel 在不同旁注中不一致：{pairs}")
        if len(members) >= 2 and tid not in thread_summaries:
            warnings.append(f"修改脉络 '{tid}'（共 {len(members)} 条旁注）缺少 threadSummary 跨节整合说明")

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

        extracted_targets = _extract_targets(note)
        if str(note.get("kind", "")).strip().lower() == "move" and not extracted_targets and not str(note.get("jumpTo", "")).strip():
            warnings.append(f"旁注 {nid} (kind='move') 未设置 jumpToNotes/jumpToNote 双向跳转链接")

        for target in extracted_targets:
            if target == nid:
                warnings.append(f"旁注 {nid} 的跳转目标指向了自身，请修正为关联条目 ID")
                continue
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


def audit_note_coverage(
    cards_html: str,
    notes: List[Dict[str, object]],
    rules: List[Dict[str, object]],
) -> List[str]:
    """Verify every curated note matches at least one diff block and zero diff blocks fall back to generic cards."""
    from html.parser import HTMLParser
    import re

    _VOID_TAGS = frozenset({
        "area", "base", "br", "col", "embed", "hr", "img", "input",
        "link", "meta", "param", "source", "track", "wbr",
    })

    class _DiffBlockExtractor(HTMLParser):
        def __init__(self) -> None:
            super().__init__(convert_charrefs=True)
            self.blocks: List[Dict[str, str]] = []
            self._cur_sec = ""
            self._sec_depth = 0
            self._in_mp_uni = False
            self._mp_uni_depth = 0
            self._in_block = False
            self._block_depth = 0
            self._del_depth = 0
            self._ins_depth = 0
            self._full: List[str] = []
            self._old: List[str] = []
            self._new: List[str] = []
            self._diff: List[str] = []
            self._del_txt: List[str] = []
            self._ins_txt: List[str] = []

        def handle_starttag(self, tag: str, attrs: List[tuple[str, str | None]]) -> None:
            t = tag.lower()
            is_void = t in _VOID_TAGS
            attr_map = {k: (v or "") for k, v in attrs}
            cls_set = set(attr_map.get("class", "").split())
            if t == "details" and "file-card" in cls_set and attr_map.get("id"):
                self._cur_sec = attr_map["id"]
                self._sec_depth = 1
                return
            if is_void:
                return
            if self._sec_depth > 0:
                self._sec_depth += 1
            if self._cur_sec and not self._in_mp_uni and "mp-unified" in cls_set:
                self._in_mp_uni = True
                self._mp_uni_depth = 1
                return
            if self._in_mp_uni:
                self._mp_uni_depth += 1
                if not self._in_block and self._mp_uni_depth == 2 and "mp-block" in cls_set and "mp-block-move-exact" not in cls_set:
                    self._in_block = True
                    self._block_depth = 1
                    self._del_depth = 0
                    self._ins_depth = 0
                    self._full, self._old, self._new, self._diff = [], [], [], []
                    self._del_txt, self._ins_txt = [], []
                    return
            if self._in_block:
                self._block_depth += 1
                if t == "del":
                    self._del_depth += 1
                elif t == "ins":
                    self._ins_depth += 1

        def handle_startendtag(self, tag: str, attrs: List[tuple[str, str | None]]) -> None:
            return

        def handle_endtag(self, tag: str) -> None:
            t = tag.lower()
            if t in _VOID_TAGS:
                return
            if self._in_block:
                if t == "del" and self._del_depth > 0:
                    self._del_depth -= 1
                elif t == "ins" and self._ins_depth > 0:
                    self._ins_depth -= 1
                self._block_depth -= 1
                if self._block_depth <= 0:
                    self.blocks.append({
                        "section": self._cur_sec,
                        "full": "".join(self._full),
                        "old": "".join(self._old),
                        "new": "".join(self._new),
                        "diff": " ".join(self._diff),
                        "del": " ".join(self._del_txt),
                        "ins": " ".join(self._ins_txt),
                    })
                    self._in_block = False
            if self._in_mp_uni:
                self._mp_uni_depth -= 1
                if self._mp_uni_depth <= 0:
                    self._in_mp_uni = False
            if self._sec_depth > 0:
                self._sec_depth -= 1
                if self._sec_depth <= 0:
                    self._cur_sec = ""

        def handle_data(self, data: str) -> None:
            if not self._in_block or not data:
                return
            self._full.append(data)
            if self._ins_depth == 0:
                self._old.append(data)
            if self._del_depth == 0:
                self._new.append(data)
            if self._del_depth > 0 or self._ins_depth > 0:
                self._diff.append(data)
                if self._del_depth > 0:
                    self._del_txt.append(data)
                if self._ins_depth > 0:
                    self._ins_txt.append(data)

    parser = _DiffBlockExtractor()
    parser.feed(cards_html)
    blocks = parser.blocks
    if not blocks:
        return []

    warnings: List[str] = []
    used_note_ids: set[str] = set()
    uncovered_by_sec: Dict[str, List[str]] = {}

    for blk in blocks:
        sec = blk["section"]
        full_t, old_t, new_t, diff_t = blk["full"], blk["old"], blk["new"], blk["diff"]
        del_t, ins_t = blk["del"], blk["ins"]
        matched = False
        for cn in notes:
            if not isinstance(cn, dict):
                continue
            cn_sec = str(cn.get("section", "")).strip()
            if cn_sec and cn_sec != sec:
                continue
            anchors = cn.get("anchors") if isinstance(cn.get("anchors"), list) else ([cn["anchor"]] if cn.get("anchor") else [])
            diff_anchors = cn.get("diffAnchors") if isinstance(cn.get("diffAnchors"), list) else []
            if not anchors and not diff_anchors:
                continue
            hit_para = any(isinstance(a, str) and a and (a in full_t or a in new_t or a in old_t) for a in anchors) if anchors else True
            hit_diff = any(isinstance(a, str) and a and (a in diff_t or a in full_t) for a in diff_anchors) if diff_anchors else True
            if hit_para and hit_diff:
                matched = True
                nid = str(cn.get("id", "")).strip()
                if nid:
                    used_note_ids.add(nid)
        if not matched and rules:
            for r in rules:
                if not isinstance(r, dict):
                    continue
                if str(r.get("ruleId", "")).strip() == "rule-general-edit":
                    continue
                strict_p = r.get("strictDiffPatterns") if isinstance(r.get("strictDiffPatterns"), list) else []
                del_p = r.get("delPatterns") if isinstance(r.get("delPatterns"), list) else []
                ins_p = r.get("insPatterns") if isinstance(r.get("insPatterns"), list) else []
                pats = r.get("patterns") if isinstance(r.get("patterns"), list) else []
                if strict_p and any(isinstance(p, str) and p and p in diff_t for p in strict_p):
                    matched = True
                    break
                if (del_p or ins_p):
                    ok_d = (not del_p) or any(isinstance(p, str) and p and p in del_t for p in del_p)
                    ok_i = (not ins_p) or any(isinstance(p, str) and p and p in ins_t for p in ins_p)
                    if ok_d and ok_i:
                        matched = True
                        break
                if pats and any(isinstance(p, str) and p and (p in diff_t or p in full_t) for p in pats):
                    matched = True
                    break
        if not matched:
            snip = re.sub(r"\s+", " ", (ins_t or del_t or new_t or full_t)).strip()[:48]
            uncovered_by_sec.setdefault(sec, []).append(snip)

    for cn in notes:
        if not isinstance(cn, dict):
            continue
        nid = str(cn.get("id", "")).strip()
        if nid and nid not in used_note_ids:
            warnings.append(f"旁注 {nid} 的 anchors 未匹配到任何改动块（锚点可能已失效或 section 不匹配）")

    for sec, snips in uncovered_by_sec.items():
        sample = "；".join(f"「{s}」" for s in snips[:2])
        more = f" 等共 {len(snips)} 处" if len(snips) > 2 else f"（共 {len(snips)} 处）"
        warnings.append(
            f"章节 {sec} 存在未匹配具名旁注/规则的改动块{more}，将回退为兜底卡片：{sample}"
        )

    return warnings


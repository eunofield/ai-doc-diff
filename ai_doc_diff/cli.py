#!/usr/bin/env python3
"""CLI entrypoint and safe single-pass HTML template renderer for ai-doc-diff."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import platform
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .audit import audit_note_coverage, audit_notes_and_rules
from .bibtex_ops import build_cite_display_map, build_tex_bibliography_section, extract_bib_files
from .diff_engine import build_card, esc
from .feedback import (
    DEFAULT_FEEDBACK_ENDPOINT,
    FEEDBACK_WEB_URL,
    build_feedback_payload,
    format_feedback_preview,
    load_feedback_draft,
    submit_feedback,
)
from .figures import _init_fig_render_ctx
from .history import (
    archive_milestone_html,
    build_history_context,
    default_archive_dir_for,
)
from .git_ops import (
    build_git_blame_map,
    describe_git_ref,
    has_worktree_changes,
    init_local_baseline,
    is_worktree_ref,
    load_git_bytes,
    reload_browser_tab,
    stage_and_commit_milestone,
)
from .parsers import (
    BINARY_FORMATS,
    align_sections,
    decode_text_bytes,
    extract_md_section_levels,
    extract_md_unnumbered_sections,
    load_document,
    number_hierarchical_sections,
    number_quarto_sections,
    resolve_quarto_chapter_number,
    sort_multifile_by_book_order,
    split_sections,
)
from .render_tex import build_tex_ref_map
from .review_state import (
    empty_review_state,
    extract_embedded_json_list,
    extract_review_state,
    extract_storage_key,
    find_sidecar_notes_path,
    format_review_summary,
)
from .updates import (
    UPDATE_CHECK_TTL_SECONDS,
    UPDATE_MANIFEST_URL,
    _is_update_check_disabled,
    build_ai_upgrade_prompt,
    check_for_update_cli,
    fetch_update_manifest,
    run_self_upgrade,
)
from .version import REPO_ROOT, __version__, is_newer_version

MATHJAX_CDN_URL = "https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-mml-chtml.js"
MATHJAX_CDN_SRI = "sha384-Wuix6BuhrWbjDBs24bXrjf4ZQ5aFeFWBuKkFekO2t8xFU0iNaLQfp2K6/1Nxveei"

_MATH_DETECT_RE = re.compile(
    r"(\$\$[\s\S]+?\$\$|(?<!\\)\$[^$\n\\]{1,200}(?<!\\)\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\\begin\{(?:equation|align|gather|multline)\*?\}|class=\"mp-math\")"
)


def safe_json_for_script(data: object, indent: Optional[int] = None) -> str:
    """Serialize JSON safely for embedding inside <script type="application/json"> tags."""
    raw = json.dumps(data, ensure_ascii=False, indent=indent)
    return (
        raw.replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def render_template(tpl: str, replacements: Dict[str, str]) -> str:
    """Single-pass {{PLACEHOLDER}} substitution so substituted content is never re-interpreted."""
    return re.sub(
        r"\{\{[A-Z0-9_]+\}\}",
        lambda m: replacements.get(m.group(0), m.group(0)),
        tpl,
    )


def has_math_content(
    file_entries: List[Dict[str, object]],
    notes: List[Dict[str, object]],
    cards_html: str,
) -> bool:
    """Return True if any document is TeX or contains LaTeX math delimiters."""
    for entry in file_entries:
        if str(entry.get("fmt", "")) == "tex":
            return True
        for key in ("old_text", "new_text"):
            if _MATH_DETECT_RE.search(str(entry.get(key, ""))):
                return True
    if 'class="mp-math"' in cards_html:
        return True
    for n in notes:
        if isinstance(n, dict):
            blob = " ".join(str(n.get(k, "")) for k in ("title", "action", "reason", "provenance"))
            if _MATH_DETECT_RE.search(blob):
                return True
    return False


def build_mathjax_scripts_html(enabled: bool) -> str:
    if not enabled:
        return ""
    return (
        "<script>\n"
        "window.MathJax = {\n"
        "  tex: {\n"
        "    inlineMath: [['$', '$'], ['\\\\(', '\\\\)']],\n"
        "    displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']],\n"
        "    processEscapes: true\n"
        "  },\n"
        "  options: {\n"
        "    ignoreHtmlClass: 'tex2jax_ignore',\n"
        "    processHtmlClass: 'math-preview|mn-card'\n"
        "  }\n"
        "};\n"
        "</script>\n"
        f'<script defer src="{MATHJAX_CDN_URL}" integrity="{MATHJAX_CDN_SRI}" crossorigin="anonymous"></script>'
    )


def _load_local_bib_texts(
    tex_text: str,
    tex_path: Optional[Path],
    explicit_bibs: Optional[List[Path]] = None,
) -> List[str]:
    texts: List[str] = []
    if explicit_bibs:
        for bp in explicit_bibs:
            if bp and bp.is_file():
                texts.append(decode_text_bytes(bp.read_bytes()))
        return texts
    if not tex_path:
        return texts
    base_dir = tex_path.resolve().parent
    for bib_name in extract_bib_files(tex_text):
        cand = base_dir / bib_name
        if cand.is_file():
            texts.append(decode_text_bytes(cand.read_bytes()))
    return texts


def _load_git_bib_texts(tex_text: str, repo: Path, git_ref: str, rel_file: str) -> List[str]:
    texts: List[str] = []
    parent = Path(rel_file).parent
    for bib_name in extract_bib_files(tex_text):
        bib_rel = (parent / bib_name).as_posix() if str(parent) not in {"", "."} else bib_name
        try:
            raw = load_git_bytes(repo, git_ref, bib_rel)
            texts.append(decode_text_bytes(raw))
        except (subprocess.CalledProcessError, ValueError):
            continue
    return texts


def main() -> None:
    parser = argparse.ArgumentParser(
        description="AI Doc Diff（由 Eunofield · 晴旷之野 制作）— 生成支持旁批核验与干净排版渲染的单文件 HTML 审校面板",
        epilog="官网：https://diff.eunofield.com | 制作：Eunofield · 晴旷之野（https://eunofield.com）| 许可：PolyForm Noncommercial 1.0.0（个人及非商业使用免费，商业使用欢迎联系）",
    )
    parser.add_argument("-V", "--version", action="version", version=f"ai-doc-diff {__version__}")
    parser.add_argument(
        "--check-env",
        action="store_true",
        help="检测本机运行环境（Python 版本及可选的 PDF/旧版 Word/插图渲染工具），以 JSON 输出供 AI 助手自动提醒与配置",
    )
    parser.add_argument(
        "--check-update",
        action="store_true",
        help="立即手动检查线上最新版本（忽略 24 小时缓存）并显示当前版本与最新版本对比",
    )
    parser.add_argument(
        "--upgrade",
        action="store_true",
        help="在 ai-doc-diff 独立工具目录中安全执行 git pull --ff-only 更新（不触碰文章目录）",
    )
    parser.add_argument(
        "--no-update-check",
        action="store_true",
        help="关闭本次运行的 CLI 与生成 HTML 中的静默更新检查（也可设置环境变量 AI_DOC_DIFF_NO_UPDATE_CHECK=1）",
    )
    parser.add_argument(
        "--feedback-draft",
        action="store_true",
        help="生成并预览脱敏后的工具问题反馈 JSON 草稿（绝不联网），输出确认哈希供审阅",
    )
    parser.add_argument(
        "--feedback-submit",
        action="store_true",
        help="提交已向用户完整展示并确认的脱敏反馈（必须配合 --feedback-confirm <哈希>）",
    )
    parser.add_argument("--feedback-file", type=Path, help="读取已保存的反馈草稿 JSON 文件")
    parser.add_argument("--feedback-out", type=Path, help="将 --feedback-draft 生成的草稿 JSON 写入指定路径")
    parser.add_argument("--feedback-confirm", default="", help="预览输出中的 12 位确认哈希（提交必填）")
    parser.add_argument(
        "--feedback-category",
        default="",
        help="反馈分类：bug / layout / parser / template / ux / feature",
    )
    parser.add_argument("--feedback-title", default="", help="反馈简短标题（≤ 160 字，勿含原稿标题）")
    parser.add_argument("--feedback-summary", default="", help="脱敏问题描述（≤ 2000 字，勿含原稿句段）")
    parser.add_argument("--feedback-repro", default="", help="可选：最小合成复现步骤或匿名样例")
    parser.add_argument("--feedback-expected", default="", help="可选：期望表现")
    parser.add_argument("--feedback-doc-format", default="", help="可选：相关文档格式枚举，如 md / tex / docx")
    parser.add_argument("--feedback-url", default="", help=f"可选：覆盖反馈接收端点（默认 {DEFAULT_FEEDBACK_ENDPOINT}）")
    parser.add_argument(
        "--no-feedback",
        action="store_true",
        help="禁用反馈联网提交并回退为本地脱敏草稿（也可设置环境变量 AI_DOC_DIFF_NO_FEEDBACK=1）",
    )
    parser.add_argument(
        "--no-render-figures",
        action="store_true",
        help="关闭插图与矢量图（LaTeX TikZ / 本地图片 / PDF 插图）自动渲染内嵌，仅显示文字占位",
    )
    parser.add_argument(
        "--allow-external-images",
        action="store_true",
        help="允许内嵌文稿所在目录之外的绝对路径或上级目录图片（默认阻止以防隐私泄露）",
    )
    parser.add_argument(
        "--include-local-path",
        action="store_true",
        help="在生成的 HTML 中写入本机绝对审阅路径（默认省略，避免外发文件泄露用户名与目录结构）",
    )
    parser.add_argument(
        "--always-mathjax",
        action="store_true",
        help="即使未检测到数学公式，也强制加载 MathJax 渲染脚本",
    )
    parser.add_argument("--old", type=Path, help="修改前文件路径（支持 .docx / .doc / .odt / .rtf / .html / .epub / .md / .qmd / .tex / .rst / .adoc / .org / .txt / .pdf）")
    parser.add_argument("--new", type=Path, help="修改后文件路径")
    parser.add_argument("--old-bib", type=Path, action="append", help="可选：修改前对应的 .bib 文献库文件（默认自动按 \\bibliography{...} 从同目录探测）")
    parser.add_argument("--new-bib", type=Path, action="append", help="可选：修改后对应的 .bib 文献库文件（默认自动按 \\bibliography{...} 从同目录探测）")
    parser.add_argument("--repo", type=Path, help="Git 仓库路径（与 --git-range 和 --file 搭配使用）")
    parser.add_argument("--git-range", help="Git 对比区间，如 HEAD~1..HEAD 或 old_sha..new_sha")
    parser.add_argument("--file", action="append", dest="git_files", help="Git 仓库内相对文件路径（可重复传入多个 --file 合并至同一审阅面板）")
    parser.add_argument(
        "--format",
        choices=["auto", "md", "tex", "txt", "docx", "doc", "odt", "rtf", "html", "epub", "rst", "adoc", "org", "pdf"],
        default="auto",
        help="文档格式（默认按后缀自动识别）",
    )
    parser.add_argument("--notes", type=Path, help="可选：自定义修改旁批 JSON 文件（省略时自动探测同路径 <out>.notes.json 或继承旧审阅 HTML 中的批注与脉络）")
    parser.add_argument("--rules", type=Path, help="可选：全局可复用批注规则 JSON 文件（省略时自动继承旧审阅 HTML 中的规则）")
    parser.add_argument("--clear-notes", action="store_true", help="显式清空旧审阅 HTML 中已有的精选批注、修改脉络与规则")
    parser.add_argument("--prev-review", type=Path, help="可选：继承上一轮已保存 HTML（或 JSON）中的审阅状态（接受/需修改与批注）")
    parser.add_argument("--clear-custom-notes", action="store_true", help="与 --prev-review 搭配：清空已全部落实到源文件的作者划词批注与手改建议（并刷新时间戳以防浏览器缓存回滚）")
    parser.add_argument("--resolve-custom-note", action="append", dest="resolve_custom_notes", default=[], help="与 --prev-review 搭配：按 ID 移除已落实的特定作者划词批注/手改建议（可重复传入）")
    parser.add_argument("--read-review", type=Path, help="仅读取已保存 HTML 中的审阅状态并输出供 AI 读取的 JSON 摘要，不生成新 HTML")
    parser.add_argument("--init-baseline", type=Path, help="为文稿目录一键初始化纯本地版本存档（自动 git init、写 .gitignore 并存下初始底稿，绝不推送远端；无 Git 时自动改用 .review-baselines/）")
    parser.add_argument("--checkpoint", type=Path, help="阶段定稿一键命令：校验审阅全部通过后，仅暂存 --file 指定的文稿做本地 commit（非 Git 则存快照）并同步归档该审阅 HTML 至历史目录")
    parser.add_argument("--archive-milestone", type=Path, help="将已定稿的审阅 HTML 归档至历史目录（默认 <stem>.history/）并更新 history.json，不生成新 HTML")
    parser.add_argument("--archive-dir", type=Path, help="可选：指定历史定稿归档目录（默认与输出 HTML 同级 <stem>.history/）")
    parser.add_argument("--milestone-label", default="", help="与 --archive-milestone 搭配：本次阶段定稿的简短命名（4–8 字）")
    parser.add_argument("--milestone-commit", default="", help="与 --archive-milestone 搭配：关联的 Git commit 短哈希（省略时如传 --repo 自动读取 HEAD）")
    parser.add_argument("--milestone-range", default="", help="与 --archive-milestone 搭配：覆盖记录的 Git 对比区间")
    parser.add_argument("--force-archive", action="store_true", help="与 --archive-milestone 搭配：即使存在未处理的需修改/拒绝/人工批注也强制归档")
    parser.add_argument("--strict", action="store_true", help="开启严格旁注质检（存在缺项、重复、断链或批注/脉络意外清空时退出报错）")
    parser.add_argument("--list-sections", action="store_true", help="仅以 JSON 输出对齐后的章节编号与标题（供生成 notes.json 前定位 section），不生成 HTML")
    parser.add_argument(
        "--reload-tab",
        action="store_true",
        help="可选（macOS）：生成后原地刷新 Chrome / Safari / Arc / Brave 中已打开的同路径标签页（不影响其他标签页，非 macOS 自动跳过）",
    )
    parser.add_argument("--lang", choices=["auto", "zh", "en"], default="auto", help="审校界面语言：auto（按文稿与旁注自动判断）/ zh / en")
    parser.add_argument("--baseline-label", default="", help="可选：基线版本的简短自然语言记忆锚点（4–8 字，与界面语言一致，如「精简冗余与摘要」）")
    parser.add_argument("--title", default="", help="页面标题")
    parser.add_argument("--subtitle", default="", help="页面副标题")
    parser.add_argument("--template", type=Path, default=REPO_ROOT / "template.html", help="HTML 模板路径")
    parser.add_argument("-o", "--out", type=Path, help="输出 HTML 文件路径（未使用 --list-sections 时必填）")
    args = parser.parse_args()

    if args.check_env:
        py_ver = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
        py_ok = sys.version_info >= (3, 9)
        os_name = platform.system()
        git_bin = shutil.which("git")
        pdftotext_bin = shutil.which("pdftotext")
        doc_bin = shutil.which("textutil") or shutil.which("soffice") or shutil.which("libreoffice") or shutil.which("antiword")
        fig_bin = shutil.which("pdftoppm") or shutil.which("gs") or (shutil.which("sips") if os_name == "Darwin" else None)
        pdf_hint = "brew install poppler" if os_name == "Darwin" else ("winget install oschwartz10612.Poppler" if os_name == "Windows" else "sudo apt install poppler-utils")
        env_report = {
            "ok": py_ok,
            "version": __version__,
            "platform": os_name,
            "required": {
                "python": {"ok": py_ok, "version": py_ver, "min_version": "3.9"},
            },
            "optional": {
                "git": {"ok": bool(git_bin), "purpose": "本地阶段存档与 --upgrade 一键升级"},
                "pdftotext": {"ok": bool(pdftotext_bin), "purpose": "文字型 .pdf 对比（按需安装，无需提前折腾）", "install_hint": pdf_hint},
                "legacy_doc": {"ok": bool(doc_bin), "purpose": "旧版二进制 .doc 文档转换"},
                "figure_pdf_render": {"ok": bool(fig_bin), "purpose": "LaTeX/PDF 插图视觉对照渲染"},
            },
        }
        print(json.dumps(env_report, ensure_ascii=False, indent=2))
        sys.exit(0 if py_ok else 1)

    if args.check_update:
        manifest = fetch_update_manifest(current_version=__version__, timeout=4.0, force=True)
        if not manifest:
            print(f"当前版本：v{__version__}\n暂无法连接版本服务器（{UPDATE_MANIFEST_URL}），请检查网络后重试。", file=sys.stderr)
            sys.exit(1)
        latest = str(manifest.get("version", "")).strip().lstrip("vV")
        release_url = str(manifest.get("releaseUrl", "https://github.com/eunofield/ai-doc-diff"))
        if is_newer_version(latest, __version__):
            summary = str(manifest.get("summary", "")).strip()
            print(f"当前版本：v{__version__}")
            print(f"最新版本：v{latest}（有可用更新）")
            if summary:
                print(f"更新说明：{summary}")
            print(f"详情页面：{release_url}")
            print(f"\n可直接复制发给你的 AI 助手完成更新：\n{build_ai_upgrade_prompt(latest, release_url)}")
        else:
            print(f"当前版本：v{__version__}")
            print(f"最新版本：v{latest}（已是最新版本）")
        return

    if args.upgrade:
        sys.exit(run_self_upgrade())

    if args.feedback_draft and args.feedback_submit:
        parser.error("请勿同时使用 --feedback-draft 与 --feedback-submit；应先生成预览确认后再提交")

    if args.feedback_draft:
        if args.feedback_file:
            if not args.feedback_file.exists():
                sys.exit(f"Error: 找不到反馈草稿文件 {args.feedback_file}")
            payload, issues, confirm_hash = load_feedback_draft(args.feedback_file)
        else:
            payload, issues, confirm_hash = build_feedback_payload(
                category=args.feedback_category,
                title=args.feedback_title,
                summary=args.feedback_summary,
                repro=args.feedback_repro,
                expected=args.feedback_expected,
                doc_format=args.feedback_doc_format,
                version=__version__,
            )
        if issues:
            print("反馈草稿未通过校验 / 脱敏扫描（已阻止生成可提交草稿）：", file=sys.stderr)
            for item in issues:
                print(f"  - {item}", file=sys.stderr)
            sys.exit(2)
        if args.feedback_out:
            args.feedback_out.parent.mkdir(parents=True, exist_ok=True)
            args.feedback_out.write_text(
                json.dumps({"confirm_hash": confirm_hash, "payload": payload}, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            print(f"[draft] 已写入脱敏草稿：{args.feedback_out}", file=sys.stderr)
        print(format_feedback_preview(payload, confirm_hash, args.feedback_url or DEFAULT_FEEDBACK_ENDPOINT))
        return

    if args.feedback_submit:
        if args.feedback_file:
            if not args.feedback_file.exists():
                sys.exit(f"Error: 找不到反馈草稿文件 {args.feedback_file}")
            payload, issues, _ = load_feedback_draft(args.feedback_file)
        else:
            payload, issues, _ = build_feedback_payload(
                category=args.feedback_category,
                title=args.feedback_title,
                summary=args.feedback_summary,
                repro=args.feedback_repro,
                expected=args.feedback_expected,
                doc_format=args.feedback_doc_format,
                version=__version__,
            )
        if issues:
            print("脱敏校验未通过，已阻止联网发送：", file=sys.stderr)
            for item in issues:
                print(f"  - {item}", file=sys.stderr)
            sys.exit(2)
        result = submit_feedback(
            payload,
            confirm_hash=args.feedback_confirm,
            endpoint=args.feedback_url or None,
            disabled=args.no_feedback,
        )
        print(json.dumps(result, ensure_ascii=False, indent=2))
        if not result.get("ok"):
            if result.get("offline_fallback"):
                print(
                    f"[fallback] 未完成线上提交，可保留上方脱敏草稿文本或改用网页表单：{FEEDBACK_WEB_URL}",
                    file=sys.stderr,
                )
            sys.exit(1)
        return

    if args.read_review:
        if not args.read_review.exists():
            sys.exit(f"Error: 找不到审阅文件 {args.read_review}")
        state = extract_review_state(args.read_review)
        print(json.dumps(format_review_summary(state), ensure_ascii=False, indent=2))
        return

    if args.init_baseline:
        try:
            init_res = init_local_baseline(args.init_baseline, files=args.git_files)
        except Exception as exc:
            sys.exit(f"Error: 本地版本存档初始化失败：{exc}")
        print(json.dumps(init_res, ensure_ascii=False, indent=2))
        return

    def _assert_review_cleared_for_archive(review_html: Path) -> None:
        arch_state = extract_review_state(review_html)
        arch_sum = format_review_summary(arch_state)
        arch_counts = arch_sum.get("counts", {}) if isinstance(arch_sum, dict) else {}
        rev_n = int(arch_counts.get("revise", 0) or 0)
        rej_n = int(arch_counts.get("rejected", 0) or 0)
        cust_n = int(arch_counts.get("custom_notes", 0) or 0)
        arch_notes = extract_embedded_json_list(review_html, "margin-notes-data", "{{MARGIN_NOTES_JSON}}")
        curated_ids = [
            str(n.get("id", "")).strip()
            for n in arch_notes
            if isinstance(n, dict) and str(n.get("id", "")).strip()
        ]
        state_notes_map = arch_state.get("notes") if isinstance(arch_state.get("notes"), dict) else {}
        pending_n = sum(
            1 for cid in curated_ids
            if not isinstance(state_notes_map.get(cid), dict) or str((state_notes_map.get(cid) or {}).get("status", "")) == ""
        )
        if rev_n > 0 or rej_n > 0 or cust_n > 0 or pending_n > 0:
            sys.exit(
                f"Error: 待归档审阅文件仍存在未结清项（未审 {pending_n} 项、需修改 {rev_n} 项、已拒绝 {rej_n} 项、人工批注与待定修改 {cust_n} 项），"
                "按审阅规范禁止提前归档并推进基线（如确需强制归档，请显式加 --force-archive）"
            )

    if args.checkpoint:
        if not args.checkpoint.exists():
            sys.exit(f"Error: 找不到待定稿归档的审阅文件 {args.checkpoint}")
        if not args.force_archive:
            _assert_review_cleared_for_archive(args.checkpoint)
        commit_res = None
        commit_sha = args.milestone_commit
        if args.repo:
            try:
                commit_res = stage_and_commit_milestone(args.repo, args.git_files, args.milestone_label)
            except Exception as exc:
                sys.exit(f"Error: 阶段定稿本地存档失败：{exc}")
            if not commit_sha and commit_res.get("commit"):
                commit_sha = str(commit_res["commit"])
        hist_dir = args.archive_dir or default_archive_dir_for(args.checkpoint)
        arch_res = archive_milestone_html(
            args.checkpoint,
            hist_dir,
            label=args.milestone_label,
            commit=commit_sha,
            git_range=args.milestone_range,
            repo=args.repo,
            active_review_path=args.out or args.checkpoint,
        )
        print(json.dumps({"checkpoint": commit_res, "archive": arch_res}, ensure_ascii=False, indent=2))
        return

    if args.archive_milestone:
        if not args.archive_milestone.exists():
            sys.exit(f"Error: 找不到待归档的审阅文件 {args.archive_milestone}")
        if not args.force_archive:
            arch_state = extract_review_state(args.archive_milestone)
            arch_sum = format_review_summary(arch_state)
            arch_counts = arch_sum.get("counts", {}) if isinstance(arch_sum, dict) else {}
            rev_n = int(arch_counts.get("revise", 0) or 0)
            rej_n = int(arch_counts.get("rejected", 0) or 0)
            cust_n = int(arch_counts.get("custom_notes", 0) or 0)
            arch_notes = extract_embedded_json_list(args.archive_milestone, "margin-notes-data", "{{MARGIN_NOTES_JSON}}")
            curated_ids = [
                str(n.get("id", "")).strip()
                for n in arch_notes
                if isinstance(n, dict) and str(n.get("id", "")).strip()
            ]
            state_notes_map = arch_state.get("notes") if isinstance(arch_state.get("notes"), dict) else {}
            pending_n = sum(
                1 for cid in curated_ids
                if not isinstance(state_notes_map.get(cid), dict) or str((state_notes_map.get(cid) or {}).get("status", "")) == ""
            )
            if rev_n > 0 or rej_n > 0 or cust_n > 0 or pending_n > 0:
                sys.exit(
                    f"Error: 待归档审阅文件仍存在未结清项（未审 {pending_n} 项、需修改 {rev_n} 项、已拒绝 {rej_n} 项、人工批注与待定修改 {cust_n} 项），"
                    "按审阅规范禁止提前归档并推进基线（如确需强制归档，请显式加 --force-archive）"
                )
        hist_dir = args.archive_dir or default_archive_dir_for(args.archive_milestone)
        res = archive_milestone_html(
            args.archive_milestone,
            hist_dir,
            label=args.milestone_label,
            commit=args.milestone_commit,
            git_range=args.milestone_range,
            repo=args.repo,
            active_review_path=args.out or args.archive_milestone,
        )
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return

    if not args.list_sections and not args.out:
        parser.error("未使用 --list-sections、--read-review 或 --archive-milestone 时必须提供 -o / --out 输出文件路径")

    new_ref_for_blame: Optional[str] = None
    file_entries: List[Dict[str, object]] = []
    if args.old and args.new:
        old_raw = args.old.read_bytes()
        new_raw = args.new.read_bytes()
        old_text, old_rfmt, old_det = load_document(old_raw, str(args.old), args.format, source_path=args.old)
        new_text, new_rfmt, new_det = load_document(new_raw, str(args.new), args.format, source_path=args.new)
        file_label = args.new.name
        file_display_label = args.new.name
        prelim_lang_local = args.lang if args.lang in {"zh", "en"} else (
            "zh" if re.search(r"[\u4e00-\u9fff]", (args.title or "") + (args.subtitle or "") + (args.baseline_label or "") + new_text[:2000]) else "en"
        )
        default_title = (
            f"Document Review Diff | {args.old.name} → {args.new.name}"
            if prelim_lang_local == "en"
            else f"文档审校 Diff｜{args.old.name} → {args.new.name}"
        )
        if args.baseline_label.strip():
            bl = " ".join(args.baseline_label.split()).strip()
            default_sub = (
                f'"{bl}" → Current draft'
                if prelim_lang_local == "en"
                else f"「{bl}」→ 当前修订稿"
            )
        else:
            default_sub = f"{args.old.name} → {args.new.name}"
            old_s = str(args.old)
            new_s = str(args.new)
            if (not args.subtitle) and (
                old_s.startswith("/tmp/") or new_s.startswith("/tmp/")
                or "/var/folders/" in old_s or "/var/folders/" in new_s
                or re.search(r"(?:_old|_new|tmp)\.", args.old.name, re.I)
            ):
                print(
                    "[hint] 检测到正在对比临时/拼接文件且未指定 --baseline-label 或 --subtitle；建议补充自然语言 --title 与 --baseline-label，避免报头露出临时文件名。",
                    file=sys.stderr,
                )
        if old_rfmt == "tex" and new_rfmt == "tex":
            fmt = "tex"
        elif old_rfmt == "txt" and new_rfmt == "txt":
            fmt = "txt"
        else:
            fmt = "md"
        is_binary = new_det in BINARY_FORMATS or old_det in BINARY_FORMATS
        old_secs = split_sections(old_text, fmt)
        new_secs = split_sections(new_text, fmt)
        aligned_file = align_sections(old_secs, new_secs)
        sec_levels = extract_md_section_levels(new_text, fmt)
        if fmt == "md":
            chap_num = resolve_quarto_chapter_number(args.new)
            if chap_num:
                aligned_file = number_quarto_sections(aligned_file, sec_levels, chap_num)
            else:
                unnum_ids = extract_md_unnumbered_sections(new_text, fmt)
                aligned_file = number_hierarchical_sections(aligned_file, sec_levels, unnumbered_ids=unnum_ids)
        cite_map: Dict[str, Tuple[str, str]] = {}
        if fmt == "tex":
            old_bibs = _load_local_bib_texts(old_text, args.old, args.old_bib)
            new_bibs = _load_local_bib_texts(new_text, args.new, args.new_bib)
            cite_map = build_cite_display_map(old_bibs + new_bibs)
            bib_sec = build_tex_bibliography_section(old_text, new_text, old_bibs, new_bibs)
            if bib_sec:
                bib_heading, old_bib_body, new_bib_body = bib_sec
                aligned_file.append(("sec-references", bib_heading, old_bib_body, new_bib_body))
                sec_levels["sec-references"] = 1
        file_entries.append({
            "file_label": file_label,
            "git_file": None,
            "new_path": args.new,
            "fmt": fmt,
            "detected_fmt": new_det,
            "is_binary": is_binary,
            "old_text": old_text,
            "new_text": new_text,
            "aligned": aligned_file,
            "sec_levels": sec_levels,
            "cite_map": cite_map,
            "fig_base_dir": args.new.resolve().parent,
        })
    elif args.repo and args.git_range and args.git_files:
        if ".." not in args.git_range:
            sys.exit("Error: --git-range 必须采用 old_ref..new_ref 格式")
        old_ref, new_ref = args.git_range.split("..", 1)
        new_ref_for_blame = new_ref
        git_files = sort_multifile_by_book_order(list(dict.fromkeys(args.git_files)), args.repo.resolve())
        multi_file = len(git_files) > 1
        for f_idx, rel_file in enumerate(git_files):
            old_exists = True
            new_exists = True
            try:
                old_raw = load_git_bytes(args.repo, old_ref, rel_file)
            except (subprocess.CalledProcessError, ValueError):
                old_raw = b""
                old_exists = False
            try:
                new_raw = load_git_bytes(args.repo, new_ref, rel_file)
            except (subprocess.CalledProcessError, ValueError):
                new_raw = b""
                new_exists = False
            if not old_exists and not new_exists:
                sys.exit(f"Error: 文件 {rel_file} 在 {old_ref} 和 {new_ref} 中均不存在")
            old_text, old_rfmt, old_det = (
                load_document(old_raw, rel_file, args.format) if old_exists else ("", "txt", "txt")
            )
            new_text, new_rfmt, new_det = (
                load_document(new_raw, rel_file, args.format) if new_exists else ("", old_rfmt, old_det)
            )
            f_fmt = new_rfmt if new_exists else old_rfmt
            f_is_binary = (new_det in BINARY_FORMATS if new_exists else False) or (
                old_det in BINARY_FORMATS if old_exists else False
            )
            old_secs = split_sections(old_text, f_fmt) if old_text.strip() else []
            new_secs = split_sections(new_text, f_fmt) if new_text.strip() else []
            aligned_file = align_sections(old_secs, new_secs)
            raw_levels = extract_md_section_levels(new_text if new_exists else old_text, f_fmt)
            short_name = Path(rel_file).name
            short_prefix = f"[{short_name}] " if (multi_file and f_idx > 0) else ""
            if multi_file and f_idx > 0:
                sec_levels = {f"f{f_idx + 1}-{sid}": lvl for sid, lvl in raw_levels.items()}
                aligned_file = [
                    (f"f{f_idx + 1}-{sid}", f"{short_prefix}{stitle}", ob, nb)
                    for sid, stitle, ob, nb in aligned_file
                ]
            else:
                sec_levels = raw_levels
            if f_fmt == "md":
                chap_num = resolve_quarto_chapter_number(args.repo.resolve() / rel_file, repo_root=args.repo)
                if chap_num:
                    aligned_file = number_quarto_sections(aligned_file, sec_levels, chap_num, short_prefix=short_prefix)
                else:
                    unnum_ids = extract_md_unnumbered_sections(new_text if new_exists else old_text, f_fmt)
                    aligned_file = number_hierarchical_sections(
                        aligned_file, sec_levels, unnumbered_ids=unnum_ids, short_prefix=short_prefix
                    )
            f_cite_map: Dict[str, Tuple[str, str]] = {}
            if f_fmt == "tex":
                old_bibs = _load_git_bib_texts(old_text, args.repo, old_ref, rel_file) if old_exists else []
                new_bibs = _load_git_bib_texts(new_text, args.repo, new_ref, rel_file) if new_exists else []
                f_cite_map = build_cite_display_map(old_bibs + new_bibs)
                bib_sec = build_tex_bibliography_section(old_text, new_text, old_bibs, new_bibs)
                if bib_sec:
                    bib_heading, old_bib_body, new_bib_body = bib_sec
                    bib_sid = f"f{f_idx + 1}-sec-references" if (multi_file and f_idx > 0) else "sec-references"
                    aligned_file.append((bib_sid, f"{short_prefix}{bib_heading}", old_bib_body, new_bib_body))
                    sec_levels[bib_sid] = 1
            file_entries.append({
                "file_label": rel_file,
                "git_file": rel_file,
                "new_path": (args.repo.resolve() / rel_file) if is_worktree_ref(new_ref) else None,
                "fmt": f_fmt,
                "detected_fmt": new_det if new_exists else old_det,
                "is_binary": f_is_binary,
                "old_text": old_text,
                "new_text": new_text,
                "aligned": aligned_file,
                "sec_levels": sec_levels,
                "cite_map": f_cite_map,
                "fig_base_dir": (args.repo.resolve() / rel_file).parent,
            })
        prelim_lang = args.lang if args.lang in {"zh", "en"} else (
            "zh" if re.search(r"[\u4e00-\u9fff]", (args.title or "") + (args.subtitle or "") + "".join(str(e.get("new_text", ""))[:2000] for e in file_entries)) else "en"
        )
        old_desc = describe_git_ref(args.repo, old_ref, lang=prelim_lang, label=args.baseline_label)
        new_desc = describe_git_ref(args.repo, new_ref, lang=prelim_lang)
        if (not args.baseline_label) and (not args.subtitle) and (
            (" 基线 (" in old_desc) or (" baseline (" in old_desc)
        ):
            print(
                "[hint] 当前基线提交缺少与界面语言一致的自然语言摘要（已回退为日期 + 哈希）；建议补充 --baseline-label \"4–8字中文记忆锚点\"，让读者一眼看懂对比起点。",
                file=sys.stderr,
            )
        if multi_file:
            file_label = " + ".join(git_files)
            file_display_label = " + ".join(Path(f).name for f in git_files)
            default_title = f"Git 审校 Diff｜{Path(git_files[0]).name} 等 {len(git_files)} 个文件"
            default_sub = f"{old_desc} → {new_desc}"
        else:
            file_label = git_files[0]
            file_display_label = Path(git_files[0]).name
            default_title = f"Git 审校 Diff｜{Path(git_files[0]).name}"
            default_sub = f"{old_desc} → {new_desc}"
    else:
        sys.exit("Error: 请提供 (--old 与 --new) 或 (--repo、--git-range 与 --file)")

    all_aligned: List[Tuple[str, str, str, str, str]] = []
    for entry in file_entries:
        f_lbl = str(entry["file_label"])
        for sid, stitle, ob, nb in entry["aligned"]:  # type: ignore[union-attr]
            all_aligned.append((sid, stitle, ob, nb, f_lbl))

    if args.list_sections:
        sec_list = [
            {
                "section": sid,
                "title": stitle,
                "file": f_lbl,
                "changed": ob != nb,
                "old_lines": len(ob.splitlines()),
                "new_lines": len(nb.splitlines()),
            }
            for sid, stitle, ob, nb, f_lbl in all_aligned
        ]
        print(json.dumps(sec_list, ensure_ascii=False, indent=2))
        return

    title = args.title or default_title
    subtitle = args.subtitle or default_sub
    prev_html_source: Optional[Path] = (
        args.prev_review
        if (args.prev_review and args.prev_review.exists() and args.prev_review.suffix.lower() in {".html", ".htm"})
        else (args.out if (args.out and args.out.exists() and args.out.suffix.lower() in {".html", ".htm"}) else None)
    )
    prev_notes = extract_embedded_json_list(prev_html_source, "margin-notes-data", "{{MARGIN_NOTES_JSON}}")
    prev_rules = extract_embedded_json_list(prev_html_source, "reusable-rules-data", "{{REUSABLE_RULES_JSON}}")
    prev_threads = {str(n.get("thread")) for n in prev_notes if n.get("thread")}

    def _load_json_list_file(path: Path, kind_label: str) -> List[Dict[str, object]]:
        try:
            parsed = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            sys.exit(f"Error: 无法解析 {kind_label} 文件 {path}：{exc}")
        if not isinstance(parsed, list):
            sys.exit(f"Error: {kind_label} 文件 {path} 顶层必须是 JSON 数组 [...]，而不是 {type(parsed).__name__}")
        return parsed

    if args.clear_notes:
        notes: List[Dict[str, object]] = []
        rules: List[Dict[str, object]] = []
    else:
        if args.notes:
            notes = _load_json_list_file(args.notes, "--notes")
        else:
            sidecar_notes = find_sidecar_notes_path(args.out) if args.out else None
            if sidecar_notes:
                notes = _load_json_list_file(sidecar_notes, "侧车 .notes.json")
                print(f"[notes] 自动加载侧车批注文件：{sidecar_notes}", file=sys.stderr)
            elif prev_notes:
                notes = prev_notes
                print(
                    f"[notes] 未传 --notes，已从旧审阅 HTML 自动继承 {len(prev_notes)} 条批注 / {len(prev_threads)} 条修改脉络（如需清空请加 --clear-notes）",
                    file=sys.stderr,
                )
            else:
                notes = []

        if args.rules:
            rules = _load_json_list_file(args.rules, "--rules")
        elif prev_rules:
            rules = prev_rules
            print(f"[rules] 未传 --rules，已从旧审阅 HTML 自动继承 {len(prev_rules)} 条全局规则", file=sys.stderr)
        else:
            rules = []

    if prev_notes and not notes and not args.clear_notes:
        warn_msg = (
            f"旧审阅 HTML 原有 {len(prev_notes)} 条批注 / {len(prev_threads)} 条修改脉络，"
            "但本次生成结果为空（如需有意清空请显式传 --clear-notes）"
        )
        print(f"[WARNING] {warn_msg}", file=sys.stderr)
        if args.strict:
            sys.exit(f"Error: --strict 拦截到批注与修改脉络骤降为零：{warn_msg}")

    if args.prev_review:
        review_state = extract_review_state(args.prev_review)
    elif prev_html_source and not args.clear_notes:
        review_state = extract_review_state(prev_html_source)
        inherited_n = len(review_state.get("notes") or {}) if isinstance(review_state.get("notes"), dict) else 0
        inherited_c = len(review_state.get("customNotes") or []) if isinstance(review_state.get("customNotes"), list) else 0
        if inherited_n or inherited_c:
            print(
                f"[review-state] 未传 --prev-review，已从现有输出 HTML 自动继承审阅状态（{inherited_n} 条旁注状态 / {inherited_c} 条人工批注；如需清空请加 --clear-notes）",
                file=sys.stderr,
            )
    else:
        review_state = empty_review_state()
    if args.clear_custom_notes or args.resolve_custom_notes:
        prev_custom = review_state.get("customNotes") if isinstance(review_state.get("customNotes"), list) else []
        if args.clear_custom_notes:
            next_custom = []
        else:
            drop_ids = {str(x).strip() for x in args.resolve_custom_notes if str(x).strip()}
            existing_custom_ids = {
                str(item.get("id", "")).strip()
                for item in prev_custom
                if isinstance(item, dict) and str(item.get("id", "")).strip()
            }
            missing_drop_ids = sorted(drop_ids - existing_custom_ids)
            if missing_drop_ids:
                avail_hint = f"（当前可用 ID：{', '.join(sorted(existing_custom_ids))}）" if existing_custom_ids else "（当前无待处理人工批注）"
                miss_msg = f"--resolve-custom-note 指定的 ID 不存在：{', '.join(missing_drop_ids)}{avail_hint}"
                print(f"[WARNING] {miss_msg}", file=sys.stderr)
                if args.strict:
                    sys.exit(f"Error: --strict 拦截到无效人工批注 ID：{miss_msg}")
            next_custom = [item for item in prev_custom if not (isinstance(item, dict) and str(item.get("id", "")).strip() in drop_ids)]
        if len(next_custom) != len(prev_custom):
            review_state["customNotes"] = next_custom
            review_state["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    valid_section_ids = {sid for sid, _, _, _, _ in all_aligned}

    # Resolve optional file-scoped note bindings ("file" + file-relative "section") so notes survive file reordering
    file_prefix_map: List[Tuple[str, str, str]] = []
    for f_idx, entry in enumerate(file_entries):
        f_lbl = str(entry["file_label"]).replace("\\", "/")
        sec_prefix = f"f{f_idx + 1}-" if (len(file_entries) > 1 and f_idx > 0) else ""
        file_prefix_map.append((f_lbl, Path(f_lbl).name, sec_prefix))

    def _resolve_file_prefix(note_file: str) -> Optional[str]:
        nf = note_file.strip().replace("\\", "/").lstrip("./")
        if not nf:
            return None
        for f_lbl, short_name, sec_prefix in file_prefix_map:
            if nf == f_lbl or nf == short_name or f_lbl.endswith("/" + nf):
                return sec_prefix
        return None

    file_binding_warnings: List[str] = []
    known_file_names = [f_lbl for f_lbl, _, _ in file_prefix_map]
    for idx_n, note in enumerate(notes):
        if not isinstance(note, dict):
            continue
        n_file = str(note.get("file", "")).strip()
        n_sec = str(note.get("section", "")).strip()
        if n_file and n_sec:
            sec_prefix = _resolve_file_prefix(n_file)
            if sec_prefix is not None:
                base_sec = re.sub(r"^f\d+-", "", n_sec)
                note["section"] = f"{sec_prefix}{base_sec}"
            else:
                nid = str(note.get("id", "")).strip() or f"note#{idx_n + 1}"
                file_binding_warnings.append(
                    f"旁注 {nid} 的 file='{n_file}' 未匹配任何输入文件（可用文件：{', '.join(known_file_names)}）"
                )

    audit_warnings = file_binding_warnings + audit_notes_and_rules(notes, rules, valid_section_ids)
    for w in audit_warnings:
        print(f"[audit warning] {w}", file=sys.stderr)
    if args.strict and audit_warnings:
        sys.exit(f"Error: --strict 质检未通过（共 {len(audit_warnings)} 项警告）")

    is_multi_file = len(file_entries) > 1
    card_chunks: List[str] = []
    for f_idx, entry in enumerate(file_entries):
        f_lbl = str(entry["file_label"])
        short_name = Path(f_lbl).name
        short_prefix = f"[{short_name}] "
        f_fmt = str(entry["fmt"])
        f_old = str(entry["old_text"])
        f_new = str(entry["new_text"])
        f_ref_map: Dict[str, str] = {}
        if f_fmt == "tex":
            f_ref_map.update(build_tex_ref_map(f_old))
            f_ref_map.update(build_tex_ref_map(f_new))
        f_blame_lines, f_fallback = build_git_blame_map(
            entry["new_path"],  # type: ignore[arg-type]
            args.repo,
            entry["git_file"],  # type: ignore[arg-type]
            new_ref_for_blame,
            is_binary=bool(entry["is_binary"]),
            detected_fmt=str(entry.get("detected_fmt", "")),
        )
        f_blame_ctx: Dict[str, object] = {
            "new_text": f_new,
            "blame_lines": f_blame_lines,
            "fallback": f_fallback,
        }
        _init_fig_render_ctx(
            not args.no_render_figures,
            f_fmt,
            f_new or f_old,
            entry["fig_base_dir"],  # type: ignore[arg-type]
            allow_external_images=args.allow_external_images,
            repo_root=args.repo.resolve() if args.repo else None,
        )
        f_cite_map_arg = entry.get("cite_map") or None
        for sid, stitle, ob, nb in entry["aligned"]:  # type: ignore[union-attr]
            card_title = stitle[len(short_prefix):] if (is_multi_file and f_idx > 0 and stitle.startswith(short_prefix)) else stitle
            card_chunks.append(
                build_card(sid, card_title, f_lbl, ob, nb, f_fmt, ref_map=f_ref_map, blame_ctx=f_blame_ctx, cite_map=f_cite_map_arg)
            )
    cards_html = "\n".join(card_chunks)
    if notes or rules:
        coverage_warnings = audit_note_coverage(cards_html, notes, rules)
        for w in coverage_warnings:
            print(f"[audit warning] {w}", file=sys.stderr)
        if args.strict and coverage_warnings:
            sys.exit(f"Error: --strict 旁注覆盖率质检未通过（共 {len(coverage_warnings)} 项警告）")

    prev_storage_key = None if args.clear_notes else extract_storage_key(prev_html_source)
    key_hash = hashlib.sha1(f"{title}|{file_label}".encode("utf-8")).hexdigest()[:10]
    storage_key = prev_storage_key or f"ai_doc_diff_{key_hash}"

    is_multi_file = len(file_entries) > 1
    nav_lines: List[str] = []
    for f_idx, entry in enumerate(file_entries):
        f_lbl = str(entry["file_label"])
        short_name = Path(f_lbl).name
        aligned_f = entry["aligned"]  # type: ignore[assignment]
        sec_levels_f: Dict[str, int] = entry.get("sec_levels", {})  # type: ignore[assignment]
        has_h1_and_h2 = (1 in sec_levels_f.values()) and (2 in sec_levels_f.values())
        if is_multi_file:
            f_changed = sum(1 for _, _, ob, nb in aligned_f if ob != nb)
            grp_meta = f"{f_changed} 改" if f_changed else "无改动"
            nav_lines.append(
                f'      <li class="nav-file-group" title="{esc(f_lbl)}">'
                f'<span class="nav-file-name">{esc(short_name)}</span>'
                f'<span class="nav-file-meta">{esc(grp_meta)}</span></li>'
            )
        prefix = f"[{short_name}] "
        for sid, stitle, ob, nb in aligned_f:
            nav_title = stitle[len(prefix):] if (is_multi_file and f_idx > 0 and stitle.startswith(prefix)) else stitle
            lvl = sec_levels_f.get(sid, 0)
            li_cls = ""
            if has_h1_and_h2:
                if lvl == 1:
                    li_cls = ' class="nav-h1"'
                elif lvl == 2:
                    li_cls = ' class="nav-h2"'
            nav_lines.append(
                f'      <li{li_cls}><a href="#{esc(sid)}"><span class="nav-title">{esc(nav_title)}</span>'
                f'<span class="badge">{"改" if ob != nb else "同"}</span></a></li>'
            )
    nav_items = "\n".join(nav_lines)
    changed_count = sum(1 for _, _, ob, nb, _ in all_aligned if ob != nb)
    if changed_count > 0 and not notes and not rules and not args.clear_notes:
        no_notes_msg = (
            f"正文共有 {changed_count} 节改动，但未提供任何旁注或规则（请补充 --notes，或如确需无旁注纯对照请显式传 --clear-notes）"
        )
        if args.strict:
            print(f"[WARNING] {no_notes_msg}", file=sys.stderr)
            sys.exit(f"Error: --strict 拦截到缺少旁注的差异对比：{no_notes_msg}")
    if changed_count == 0 and notes:
        wt_hint = ""
        if args.repo and args.git_range and ".." in args.git_range:
            g_old, g_new = args.git_range.split("..", 1)
            if not is_worktree_ref(g_new) and has_worktree_changes(args.repo, args.git_files or []):
                wt_hint = f"（检测到工作区有未提交修改；如需对比当前工作区请使用 --git-range {g_old}..WORKTREE）"
        empty_msg = (
            f"当前对比正文无任何改动（0 / {len(all_aligned)} 节），但加载了 {len(notes)} 条旁注{wt_hint}"
        )
        print(f"[WARNING] {empty_msg}", file=sys.stderr)
        if args.strict:
            sys.exit(f"Error: --strict 拦截到空差异对比：{empty_msg}")

    update_disabled = _is_update_check_disabled(args.no_update_check)
    update_config = {
        "currentVersion": __version__,
        "enabled": not update_disabled,
        "manifestUrl": UPDATE_MANIFEST_URL,
        "ttlMs": UPDATE_CHECK_TTL_SECONDS * 1000,
    }

    doc_context: Dict[str, object] = {
        "reviewFileName": args.out.name,
        "reviewFilePath": str(args.out.resolve()) if args.include_local_path else "",
        "fileLabel": file_label,
        "isGitMode": bool(args.repo and args.git_range),
        "gitRange": args.git_range or "",
        "changedCount": changed_count,
        "totalCount": len(all_aligned),
    }
    hist_dir = args.archive_dir or default_archive_dir_for(args.out)
    if (hist_dir / "history.json").is_file():
        h_ctx = build_history_context(
            hist_dir,
            args.out,
            is_archived=False,
            active_review_path=args.out,
        )
        if h_ctx is not None:
            doc_context["history"] = h_ctx

    use_mathjax = bool(args.always_mathjax or has_math_content(file_entries, notes, cards_html))

    if args.lang in {"zh", "en"}:
        ui_lang = args.lang
    else:
        sample_blob = " ".join([
            title,
            subtitle,
            " ".join(str(n.get("title", "")) + " " + str(n.get("reason", "")) for n in notes[:20] if isinstance(n, dict)),
            " ".join(str(e.get("new_text", ""))[:2000] for e in file_entries),
        ])
        cjk_hits = len(re.findall(r"[\u4e00-\u9fff]", sample_blob))
        ui_lang = "zh" if cjk_hits >= 8 else "en"
    is_en_ui = ui_lang == "en"
    doc_context["lang"] = ui_lang

    sub_has_file = bool(
        file_display_label and (file_display_label in subtitle or file_label in subtitle)
    )
    file_prefix = "File: " if is_en_ui else "文件："
    file_meta_html = (
        ""
        if sub_has_file
        else (
            f'<span title="{esc(file_label)}">{file_prefix}<code>{esc(file_display_label)}</code></span>'
            '<span class="doc-meta-sep" aria-hidden="true">·</span>'
        )
    )

    tpl = args.template.read_text(encoding="utf-8")
    replacements = {
        "{{HTML_LANG}}": "en" if is_en_ui else "zh-CN",
        "{{COMPARE_LABEL}}": "Compare: " if is_en_ui else "对比：",
        "{{CHANGED_LABEL}}": "Changed sections: " if is_en_ui else "变动分节：",
        "{{CHANGED_SUFFIX}}": " (unchanged paragraphs collapsed)" if is_en_ui else " 节（未改动段落已自动折叠）",
        "{{TITLE}}": esc(title),
        "{{SUBTITLE}}": esc(subtitle),
        "{{FILE_LABEL}}": esc(file_label),
        "{{FILE_META_HTML}}": file_meta_html,
        "{{CHANGED_COUNT}}": str(changed_count),
        "{{TOTAL_COUNT}}": str(len(all_aligned)),
        "{{APP_VERSION}}": esc(__version__),
        "{{MATHJAX_SCRIPTS}}": build_mathjax_scripts_html(use_mathjax),
        "{{UPDATE_CONFIG_JSON}}": safe_json_for_script(update_config),
        "{{DOC_CONTEXT_JSON}}": safe_json_for_script(doc_context),
        "{{NAV_ITEMS}}": nav_items,
        "{{STORAGE_KEY_JSON}}": safe_json_for_script(storage_key),
        "{{MAIN_CONTENT}}": cards_html,
        "{{MARGIN_NOTES_JSON}}": safe_json_for_script(notes, indent=2),
        "{{REUSABLE_RULES_JSON}}": safe_json_for_script(rules, indent=2),
        "{{REVIEW_STATE_JSON}}": safe_json_for_script(review_state, indent=2),
    }
    out_html = render_template(tpl, replacements)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = args.out.with_name(f".{args.out.name}.tmp")
    tmp_out.write_text(out_html, encoding="utf-8")
    tmp_out.replace(args.out)
    threads = {str(n.get("thread")) for n in notes if n.get("thread")}
    jumps = sum(
        (
            len(n.get("jumpToNotes"))
            if isinstance(n.get("jumpToNotes"), list) and n.get("jumpToNotes")
            else (1 if (n.get("jumpToNote") or n.get("jumpTo")) else 0)
        )
        for n in notes
    )
    print(
        f"Generated {args.out} ({len(out_html):,} bytes, {len(all_aligned)} sections, "
        f"{len(notes)} curated notes, {len(threads)} threads, {jumps} jump links)"
    )
    if args.reload_tab:
        _, reload_msg = reload_browser_tab(args.out)
        print(reload_msg)

    upd = check_for_update_cli(__version__, disabled=update_disabled)
    if upd:
        summary_part = f"：{upd['summary']}" if upd.get("summary") else ""
        print(
            f"[update] 发现新版本 v{upd['version']}（当前 v{__version__}）{summary_part}\n"
            f"         更新方式：{upd.get('upgradeCmd', 'git pull --ff-only')} | 详情：{upd.get('releaseUrl', '')}",
            file=sys.stderr,
        )

#!/usr/bin/env python3
"""
AI Doc Diff — Standalone HTML Diff & Margin-Note Review Generator
Supports Markdown (.md), Quarto (.qmd), LaTeX (.tex), and Plain Text (.txt).
Zero third-party dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import difflib
import base64
import hashlib
import io
import html
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple


# ---------------------------------------------------------------------------
# Version & Privacy-Respecting Update Check (stdlib only, 24h throttled)
# ---------------------------------------------------------------------------

FALLBACK_VERSION = "1.0.0"
UPDATE_BASE_URL = "https://diff.eunofield.com"
UPDATE_MANIFEST_URL = f"{UPDATE_BASE_URL}/version.json"
UPDATE_CHECK_TTL_SECONDS = 86400
UPDATE_CACHE_PATH = Path.home() / ".cache" / "ai-doc-diff" / "update_check.json"


def get_app_version() -> str:
    """Read single-source-of-truth VERSION file next to script, with safe fallback."""
    vfile = Path(__file__).with_name("VERSION")
    try:
        raw = vfile.read_text(encoding="utf-8").strip().lstrip("vV")
        if raw:
            return raw
    except OSError:
        pass
    return FALLBACK_VERSION


__version__ = get_app_version()


def parse_semver(ver: str) -> Tuple[int, int, int]:
    """Parse SemVer string like '1.2.3' or 'v1.2.3-rc1' into (major, minor, patch)."""
    m = re.match(r"^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?", str(ver or "").strip(), re.I)
    if not m:
        return (0, 0, 0)
    return (int(m.group(1) or 0), int(m.group(2) or 0), int(m.group(3) or 0))


def is_newer_version(latest: str, current: str) -> bool:
    return parse_semver(latest) > parse_semver(current)


def _is_update_check_disabled(cli_flag: bool = False) -> bool:
    if cli_flag:
        return True
    for env_key in ("AI_DOC_DIFF_NO_UPDATE_CHECK", "NO_UPDATE_CHECK"):
        val = os.environ.get(env_key, "").strip().lower()
        if val in {"1", "true", "yes", "on"}:
            return True
    return False


def build_ai_upgrade_prompt(latest_version: str, release_url: str = "https://github.com/eunofield/ai-doc-diff") -> str:
    """Build a one-sentence Chinese instruction users can paste to their AI assistant to upgrade cleanly."""
    ver = str(latest_version or "").strip().lstrip("vV")
    ver_part = f" v{ver}" if ver else ""
    return (
        f"请帮我将本机的 ai-doc-diff 工具更新到最新版本{ver_part}："
        "进入 ai-doc-diff 独立工具目录执行 `git pull --ff-only`（不要改动我的文章仓库），"
        f"然后重新阅读最新的 SKILL.md 和 CHANGELOG.md（{release_url}），后续请按新版本规范执行。"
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
                if isinstance(cached, dict) and (now - float(cached.get("checked_at", 0))) < UPDATE_CHECK_TTL_SECONDS:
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
        if isinstance(payload, dict) and payload.get("version"):
            data: Dict[str, object] = {
                "checked_at": now,
                "version": str(payload.get("version", "")).strip().lstrip("vV"),
                "released": str(payload.get("released", "")).strip(),
                "summary": str(payload.get("summary", "")).strip(),
                "releaseUrl": str(payload.get("releaseUrl", "https://github.com/eunofield/ai-doc-diff")).strip(),
                "upgradeCmd": str(payload.get("upgradeCmd", "git pull --ff-only")).strip(),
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
    release_url = str(data.get("releaseUrl", "https://github.com/eunofield/ai-doc-diff"))
    if latest and is_newer_version(latest, current_version):
        return {
            "version": latest,
            "released": str(data.get("released", "")),
            "summary": str(data.get("summary", "")),
            "releaseUrl": release_url,
            "upgradeCmd": str(data.get("upgradeCmd", "git pull --ff-only")),
            "aiPrompt": build_ai_upgrade_prompt(latest, release_url),
        }
    return None


def run_self_upgrade() -> int:
    """Safely fast-forward the local ai-doc-diff git repository without touching user files."""
    tool_dir = Path(__file__).resolve().parent
    if not (tool_dir / ".git").exists():
        print(
            f"[upgrade] 当前目录 {tool_dir} 不是 Git 仓库，无法自动执行 git pull。\n"
            "请前往 https://github.com/eunofield/ai-doc-diff 下载最新版，或让你的 AI 助手重新拉取配置。",
            file=sys.stderr,
        )
        return 1

    try:
        status = subprocess.check_output(
            ["git", "-C", str(tool_dir), "status", "--porcelain"],
            text=True,
            stderr=subprocess.STDOUT,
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
    proc = subprocess.run(
        ["git", "-C", str(tool_dir), "pull", "--ff-only"],
        capture_output=True,
        text=True,
    )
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


# ---------------------------------------------------------------------------
# Tokenization & Word-Level Diff (Chinese + English + Math-safe)
# ---------------------------------------------------------------------------

TOKEN_RE = re.compile(
    r"(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\([^)]+\\\)|\\\[[\s\S]*?\\\]"
    r"|\\[A-Za-z]+\*?|[A-Za-z0-9_]+(?:['’-][A-Za-z0-9_]+)*"
    r"|[\u4e00-\u9fff\u3400-\u4dbf]|[^\s\w\u4e00-\u9fff]|\s+)"
)

RENDERED_TOKEN_RE = re.compile(
    r'(<div class="mp-math">[\s\S]*?</div>'
    r'|\$\$[\s\S]*?\$\$'
    r'|(?<!\\)\$[^$\n]+?\$'
    r'|<[^>]+>'
    r'|[A-Za-z0-9_]+(?:[\'’-][A-Za-z0-9_]+)*'
    r'|[\u4e00-\u9fff\u3400-\u4dbf]'
    r'|[^\s\w\u4e00-\u9fff<>]'
    r'|\s+)'
)


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def tokenize(text: str) -> List[str]:
    return [t for t in TOKEN_RE.findall(text) if t]


def tokenize_rendered(html_text: str) -> List[str]:
    return [t for t in RENDERED_TOKEN_RE.findall(html_text) if t]


def _is_html_tag(tok: str) -> bool:
    return (
        tok.startswith("<")
        and tok.endswith(">")
        and not tok.startswith('<div class="mp-math">')
    )


def build_word_diff(old_text: str, new_text: str, compact: bool = False) -> str:
    if old_text == new_text:
        return esc(new_text).replace("\n", "<br>")
    a = tokenize(old_text)
    b = tokenize(new_text)
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    out: List[str] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            chunk = "".join(a[i1:i2])
            if compact and len(chunk) > 90:
                head = esc(chunk[:36]).replace("\n", "<br>")
                tail = esc(chunk[-36:]).replace("\n", "<br>")
                out.append(f'{head}<span class="ellipsis"> … </span>{tail}')
            else:
                out.append(esc(chunk).replace("\n", "<br>"))
        elif tag == "delete":
            out.append(f"<del>{esc(''.join(a[i1:i2])).replace(chr(10), '<br>')}</del>")
        elif tag == "insert":
            out.append(f"<ins>{esc(''.join(b[j1:j2])).replace(chr(10), '<br>')}</ins>")
        elif tag == "replace":
            out.append(f"<del>{esc(''.join(a[i1:i2])).replace(chr(10), '<br>')}</del>")
            out.append(f"<ins>{esc(''.join(b[j1:j2])).replace(chr(10), '<br>')}</ins>")
    return "".join(out)


def build_split_word_diff(old_text: str, new_text: str) -> Tuple[str, str]:
    """Return (old_html, new_html) for side-by-side raw source reading."""
    if old_text == new_text:
        same = esc(new_text).replace("\n", "<br>")
        return same, same
    a = tokenize(old_text)
    b = tokenize(new_text)
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    old_out: List[str] = []
    new_out: List[str] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            chunk = esc("".join(a[i1:i2])).replace("\n", "<br>")
            old_out.append(chunk)
            new_out.append(chunk)
        elif tag == "delete":
            chunk = esc("".join(a[i1:i2])).replace("\n", "<br>")
            old_out.append(f'<del class="sp-del">{chunk}</del>')
        elif tag == "insert":
            chunk = esc("".join(b[j1:j2])).replace("\n", "<br>")
            new_out.append(f'<ins class="sp-ins">{chunk}</ins>')
        elif tag == "replace":
            ochunk = esc("".join(a[i1:i2])).replace("\n", "<br>")
            nchunk = esc("".join(b[j1:j2])).replace("\n", "<br>")
            old_out.append(f'<del class="sp-del">{ochunk}</del>')
            new_out.append(f'<ins class="sp-ins">{nchunk}</ins>')
    return "".join(old_out), "".join(new_out)


def _wrap_tokens_safely(tokens: List[str], tag_name: str, cls: str = "", keep_tags: bool = True) -> str:
    """Wrap contiguous non-HTML-tag token runs in <ins>/<del>, keeping HTML tags outside."""
    out: List[str] = []
    buf: List[str] = []
    open_tag = f'<{tag_name} class="{cls}">' if cls else f"<{tag_name}>"
    close_tag = f"</{tag_name}>"

    def flush() -> None:
        if not buf:
            return
        chunk = "".join(buf)
        if chunk.strip():
            out.append(f"{open_tag}{chunk}{close_tag}")
        else:
            out.append(chunk)
        buf.clear()

    for tok in tokens:
        if _is_html_tag(tok):
            flush()
            if keep_tags:
                out.append(tok)
        elif tok.startswith('<div class="mp-math">'):
            flush()
            math_inner = tok[len('<div class="mp-math">'):-len("</div>")]
            out.append(f'<div class="mp-math mp-math-{tag_name}">{math_inner}</div>')
        else:
            buf.append(tok)
    flush()
    return "".join(out)


def diff_rendered_html_unified(old_html: str, new_html: str) -> str:
    """Word/math-atomic unified diff over already-rendered HTML (never breaks tags or MathJax)."""
    if old_html == new_html:
        return new_html
    a = tokenize_rendered(old_html)
    b = tokenize_rendered(new_html)
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    out: List[str] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            out.append("".join(b[j1:j2]))
        elif tag == "delete":
            out.append(_wrap_tokens_safely(a[i1:i2], "del", keep_tags=False))
        elif tag == "insert":
            out.append(_wrap_tokens_safely(b[j1:j2], "ins", keep_tags=True))
        elif tag == "replace":
            out.append(_wrap_tokens_safely(a[i1:i2], "del", keep_tags=False))
            out.append(_wrap_tokens_safely(b[j1:j2], "ins", keep_tags=True))
    return "".join(out)


def diff_rendered_html_split(old_html: str, new_html: str) -> Tuple[str, str]:
    """Word/math-atomic split diff over already-rendered HTML (both sides stay DOM/MathJax valid)."""
    if old_html == new_html:
        return new_html, new_html
    a = tokenize_rendered(old_html)
    b = tokenize_rendered(new_html)
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    old_out: List[str] = []
    new_out: List[str] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            old_out.append("".join(a[i1:i2]))
            new_out.append("".join(b[j1:j2]))
        elif tag == "delete":
            old_out.append(_wrap_tokens_safely(a[i1:i2], "del", cls="sp-del", keep_tags=True))
        elif tag == "insert":
            new_out.append(_wrap_tokens_safely(b[j1:j2], "ins", cls="sp-ins", keep_tags=True))
        elif tag == "replace":
            old_out.append(_wrap_tokens_safely(a[i1:i2], "del", cls="sp-del", keep_tags=True))
            new_out.append(_wrap_tokens_safely(b[j1:j2], "ins", cls="sp-ins", keep_tags=True))
    return "".join(old_out), "".join(new_out)


def build_source_split_html(old_body: str, new_body: str) -> str:
    """Build paragraph-aligned side-by-side raw source diff."""
    old_blocks = [b.strip() for b in re.split(r"\n\s*\n+", old_body.strip()) if b.strip()]
    new_blocks = [b.strip() for b in re.split(r"\n\s*\n+", new_body.strip()) if b.strip()]
    sm = difflib.SequenceMatcher(None, old_blocks, new_blocks, autojunk=False)
    rows: List[str] = [
        '<div class="sp-grid-head">'
        '<div>修改前（原稿源码）</div>'
        '<div>修改后（新稿源码）</div>'
        '</div>'
    ]
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            unchanged = new_blocks[j1:j2]
            if not unchanged:
                continue
            body = "".join(
                f'<div class="sp-fold-para">{esc(b).replace(chr(10), "<br>")}</div>'
                for b in unchanged
            )
            rows.append(
                f'<details class="mp-fold sp-fold">'
                f'<summary>展开 {len(unchanged)} 段未改动源码</summary>'
                f'<div class="mp-fold-body">{body}</div>'
                f'</details>'
            )
        elif tag == "delete":
            for b in old_blocks[i1:i2]:
                oh = esc(b).replace("\n", "<br>")
                rows.append(
                    '<div class="sp-row sp-row-del">'
                    f'<div class="sp-cell sp-cell-old"><del class="sp-del">{oh}</del></div>'
                    '<div class="sp-cell sp-cell-empty">— 本段已删除 —</div>'
                    '</div>'
                )
        elif tag == "insert":
            for b in new_blocks[j1:j2]:
                nh = esc(b).replace("\n", "<br>")
                rows.append(
                    '<div class="sp-row sp-row-ins">'
                    '<div class="sp-cell sp-cell-empty">— 原稿无此段 —</div>'
                    f'<div class="sp-cell sp-cell-new"><ins class="sp-ins">{nh}</ins></div>'
                    '</div>'
                )
        elif tag == "replace":
            ob = old_blocks[i1:i2]
            nb = new_blocks[j1:j2]
            n_pair = min(len(ob), len(nb))
            for k in range(n_pair):
                oh, nh = build_split_word_diff(ob[k], nb[k])
                rows.append(
                    '<div class="sp-row sp-row-mod">'
                    f'<div class="sp-cell sp-cell-old">{oh}</div>'
                    f'<div class="sp-cell sp-cell-new">{nh}</div>'
                    '</div>'
                )
            for b in ob[n_pair:]:
                oh = esc(b).replace("\n", "<br>")
                rows.append(
                    '<div class="sp-row sp-row-del">'
                    f'<div class="sp-cell sp-cell-old"><del class="sp-del">{oh}</del></div>'
                    '<div class="sp-cell sp-cell-empty">— 本段已删除 —</div>'
                    '</div>'
                )
            for b in nb[n_pair:]:
                nh = esc(b).replace("\n", "<br>")
                rows.append(
                    '<div class="sp-row sp-row-ins">'
                    '<div class="sp-cell sp-cell-empty">— 原稿无此段 —</div>'
                    f'<div class="sp-cell sp-cell-new"><ins class="sp-ins">{nh}</ins></div>'
                    '</div>'
                )
    return f'<div class="split-source-grid">{"".join(rows)}</div>'


# ---------------------------------------------------------------------------
# Universal Format Detection, Decoding & Document Extraction
# (Word .docx/.doc, .odt, .rtf, .html, .epub, .md/.qmd, .tex, .rst/.adoc/.org, .txt, .pdf)
# ---------------------------------------------------------------------------

BINARY_FORMATS = {"docx", "doc", "odt", "epub", "pdf"}


def detect_format(path_hint: str, explicit: Optional[str]) -> str:
    if explicit and explicit != "auto":
        return explicit.lower()
    ext = Path(path_hint).suffix.lower()
    if ext == ".docx":
        return "docx"
    if ext == ".doc":
        return "doc"
    if ext == ".odt":
        return "odt"
    if ext == ".rtf":
        return "rtf"
    if ext in {".html", ".htm", ".xhtml"}:
        return "html"
    if ext == ".epub":
        return "epub"
    if ext in {".tex", ".ltx"}:
        return "tex"
    if ext in {".md", ".qmd", ".markdown", ".mdx", ".rmd"}:
        return "md"
    if ext == ".rst":
        return "rst"
    if ext in {".adoc", ".asciidoc"}:
        return "adoc"
    if ext == ".org":
        return "org"
    if ext == ".pdf":
        return "pdf"
    return "txt"


def decode_text_bytes(raw: bytes) -> str:
    """Decode plain/markup text bytes across UTF-8, UTF-16 BOM, and GB18030."""
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = raw.decode("utf-16", errors="replace")
    else:
        text = ""
        for enc in ("utf-8-sig", "utf-8", "gb18030"):
            try:
                text = raw.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if not text and raw:
            text = raw.decode("utf-8", errors="replace")
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _collapse_inline_runs(segments: List[Tuple[bool, bool, str]], is_heading: bool = False) -> str:
    """Merge adjacent runs with identical bold/italic flags into clean Markdown text."""
    if not segments:
        return ""
    if is_heading:
        return "".join(seg[2] for seg in segments).strip()

    merged: List[Tuple[bool, bool, str]] = []
    for bold, italic, text in segments:
        if not text:
            continue
        if merged and merged[-1][0] == bold and merged[-1][1] == italic:
            merged[-1] = (bold, italic, merged[-1][2] + text)
        else:
            merged.append((bold, italic, text))

    parts: List[str] = []
    for bold, italic, text in merged:
        if not text.strip():
            parts.append(text)
            continue
        lead = text[: len(text) - len(text.lstrip())]
        trail = text[len(text.rstrip()) :]
        core = text.strip()
        if bold and italic:
            parts.append(f"{lead}***{core}***{trail}")
        elif bold:
            parts.append(f"{lead}**{core}**{trail}")
        elif italic:
            parts.append(f"{lead}*{core}*{trail}")
        else:
            parts.append(text)
    return "".join(parts).strip()


def _join_extracted_blocks(blocks: List[Tuple[str, str]]) -> str:
    """Join ('list'|'block', text) items so list items stay grouped without extra blank lines."""
    out: List[str] = []
    prev_kind = ""
    for kind, text in blocks:
        s = text.strip()
        if not s:
            continue
        if kind == "list" and prev_kind == "list":
            out[-1] = f"{out[-1]}\n{s}"
        else:
            out.append(s)
        prev_kind = kind
    return "\n\n".join(out)


def _format_pipe_table(rows: List[List[str]]) -> str:
    if not rows:
        return ""
    max_cols = max(len(r) for r in rows)
    if max_cols == 0:
        return ""
    norm_rows = [
        [c.replace("|", "\\|").replace("\n", " ").strip() for c in (r + [""] * (max_cols - len(r)))]
        for r in rows
    ]
    header = "| " + " | ".join(norm_rows[0]) + " |"
    sep = "| " + " | ".join(["---"] * max_cols) + " |"
    body = ["| " + " | ".join(r) + " |" for r in norm_rows[1:]]
    return "\n".join([header, sep] + body)


def _heading_level_from_name(name: str) -> int:
    low = name.strip().lower()
    if low in {"title", "标题"}:
        return 1
    if low in {"subtitle", "副标题"}:
        return 2
    m = re.match(r"^(?:heading|标题|h)\s*([1-9])$", low)
    if m:
        return min(int(m.group(1)), 4)
    return 0


def extract_docx(raw: bytes) -> str:
    """Extract Word .docx structure (headings, paragraphs, lists, tables, Track Changes) via stdlib."""
    w_ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

    def w(tag: str) -> str:
        return f"{{{w_ns}}}{tag}"

    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        if "word/document.xml" not in zf.namelist():
            raise ValueError("Invalid .docx archive: missing word/document.xml")

        style_levels: Dict[str, int] = {}
        style_parents: Dict[str, str] = {}
        if "word/styles.xml" in zf.namelist():
            styles_root = ET.fromstring(zf.read("word/styles.xml"))
            for st in styles_root.findall(w("style")):
                sid = st.attrib.get(w("styleId"), "")
                if not sid:
                    continue
                name_el = st.find(w("name"))
                sname = name_el.attrib.get(w("val"), "") if name_el is not None else ""
                lvl = _heading_level_from_name(sname) or _heading_level_from_name(sid)
                ppr = st.find(w("pPr"))
                if not lvl and ppr is not None:
                    ol = ppr.find(w("outlineLvl"))
                    if ol is not None:
                        try:
                            val = int(ol.attrib.get(w("val"), "9"))
                            if 0 <= val <= 8:
                                lvl = min(val + 1, 4)
                        except ValueError:
                            pass
                if lvl:
                    style_levels[sid] = lvl
                based = st.find(w("basedOn"))
                if based is not None:
                    parent_id = based.attrib.get(w("val"), "")
                    if parent_id:
                        style_parents[sid] = parent_id

            for sid in list(style_parents.keys()):
                if sid in style_levels:
                    continue
                cur = sid
                for _ in range(5):
                    cur = style_parents.get(cur, "")
                    if not cur:
                        break
                    if cur in style_levels:
                        style_levels[sid] = style_levels[cur]
                        break

        def collect_runs(node: ET.Element, segs: List[Tuple[bool, bool, str]]) -> None:
            for child in node:
                tag = child.tag
                if tag in {w("pPr"), w("rPr"), w("del"), w("delText"), w("instrText"), w("moveFrom")}:
                    continue
                if tag == w("r"):
                    rpr = child.find(w("rPr"))
                    bold = False
                    italic = False
                    if rpr is not None:
                        b_el = rpr.find(w("b"))
                        if b_el is not None and b_el.attrib.get(w("val"), "1").lower() not in {"0", "false", "off"}:
                            bold = True
                        i_el = rpr.find(w("i"))
                        if i_el is not None and i_el.attrib.get(w("val"), "1").lower() not in {"0", "false", "off"}:
                            italic = True
                    run_buf: List[str] = []
                    for rchild in child:
                        rtag = rchild.tag
                        if rtag == w("t") and rchild.text:
                            run_buf.append(rchild.text)
                        elif rtag == w("tab"):
                            run_buf.append(" ")
                        elif rtag in {w("br"), w("cr")}:
                            run_buf.append("\n")
                        elif rtag == w("noBreakHyphen"):
                            run_buf.append("-")
                    if run_buf:
                        segs.append((bold, italic, "".join(run_buf)))
                else:
                    collect_runs(child, segs)

        def parse_para(p_el: ET.Element) -> Tuple[str, str]:
            heading_lvl = 0
            is_list = False
            ppr = p_el.find(w("pPr"))
            if ppr is not None:
                ps = ppr.find(w("pStyle"))
                if ps is not None:
                    val = ps.attrib.get(w("val"), "")
                    heading_lvl = style_levels.get(val, 0) or _heading_level_from_name(val)
                if not heading_lvl:
                    ol = ppr.find(w("outlineLvl"))
                    if ol is not None:
                        try:
                            oval = int(ol.attrib.get(w("val"), "9"))
                            if 0 <= oval <= 8:
                                heading_lvl = min(oval + 1, 4)
                        except ValueError:
                            pass
                if not heading_lvl and ppr.find(w("numPr")) is not None:
                    is_list = True

            segs: List[Tuple[bool, bool, str]] = []
            collect_runs(p_el, segs)
            text = _collapse_inline_runs(segs, is_heading=bool(heading_lvl))
            if not text:
                return "", ""
            if heading_lvl:
                return "block", f"{'#' * heading_lvl} {text}"
            if is_list:
                return "list", f"- {text}"
            return "block", text

        def walk_blocks(container: ET.Element, blocks: List[Tuple[str, str]]) -> None:
            for child in container:
                if child.tag == w("p"):
                    kind, text = parse_para(child)
                    if text:
                        blocks.append((kind, text))
                elif child.tag == w("tbl"):
                    rows: List[List[str]] = []
                    for tr in child.findall(w("tr")):
                        row_cells: List[str] = []
                        for tc in tr.findall(w("tc")):
                            cell_parts: List[str] = []
                            for p in tc.findall(w("p")):
                                segs: List[Tuple[bool, bool, str]] = []
                                collect_runs(p, segs)
                                ptxt = _collapse_inline_runs(segs, is_heading=True)
                                if ptxt:
                                    cell_parts.append(ptxt)
                            row_cells.append(" ".join(cell_parts))
                        if any(c.strip() for c in row_cells):
                            rows.append(row_cells)
                    tbl_md = _format_pipe_table(rows)
                    if tbl_md:
                        blocks.append(("block", tbl_md))
                elif child.tag == w("sdt"):
                    sdt_content = child.find(w("sdtContent"))
                    if sdt_content is not None:
                        walk_blocks(sdt_content, blocks)

        doc_root = ET.fromstring(zf.read("word/document.xml"))
        body = doc_root.find(w("body"))
        if body is None:
            return ""
        blocks: List[Tuple[str, str]] = []
        walk_blocks(body, blocks)
        return _join_extracted_blocks(blocks)


def extract_odt(raw: bytes) -> str:
    """Extract OpenDocument Text (.odt) structure via stdlib zipfile + ElementTree."""
    office_ns = "urn:oasis:names:tc:opendocument:xmlns:office:1.0"
    text_ns = "urn:oasis:names:tc:opendocument:xmlns:text:1.0"
    table_ns = "urn:oasis:names:tc:opendocument:xmlns:table:1.0"

    def local_tag(tag: str) -> str:
        return tag.split("}", 1)[-1] if "}" in tag else tag

    def collect_inline(el: ET.Element, out: List[str]) -> None:
        if el.text:
            out.append(el.text)
        for child in el:
            lt = local_tag(child.tag)
            if child.tag == f"{{{text_ns}}}s":
                cnt = int(child.attrib.get(f"{{{text_ns}}}c", "1") or "1")
                out.append(" " * max(1, cnt))
            elif child.tag == f"{{{text_ns}}}tab":
                out.append(" ")
            elif child.tag == f"{{{text_ns}}}line-break":
                out.append("\n")
            elif lt not in {"note-citation"}:
                collect_inline(child, out)
            if child.tail:
                out.append(child.tail)

    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        if "content.xml" not in zf.namelist():
            raise ValueError("Invalid .odt archive: missing content.xml")
        root = ET.fromstring(zf.read("content.xml"))

    body = root.find(f"{{{office_ns}}}body")
    text_root = body.find(f"{{{office_ns}}}text") if body is not None else None
    if text_root is None:
        return ""

    blocks: List[Tuple[str, str]] = []

    def walk(container: ET.Element) -> None:
        for child in container:
            if child.tag == f"{{{text_ns}}}h":
                buf: List[str] = []
                collect_inline(child, buf)
                txt = "".join(buf).strip()
                if txt:
                    raw_lvl = child.attrib.get(f"{{{text_ns}}}outline-level", "1")
                    try:
                        lvl = min(max(int(raw_lvl), 1), 4)
                    except ValueError:
                        lvl = 1
                    blocks.append(("block", f"{'#' * lvl} {txt}"))
            elif child.tag == f"{{{text_ns}}}p":
                buf = []
                collect_inline(child, buf)
                txt = "".join(buf).strip()
                if txt:
                    blocks.append(("block", txt))
            elif child.tag == f"{{{text_ns}}}list":
                for li in child.findall(f"{{{text_ns}}}list-item"):
                    for sub in li:
                        if sub.tag in {f"{{{text_ns}}}p", f"{{{text_ns}}}h"}:
                            buf = []
                            collect_inline(sub, buf)
                            txt = "".join(buf).strip()
                            if txt:
                                blocks.append(("list", f"- {txt}"))
                        elif sub.tag == f"{{{text_ns}}}list":
                            walk(sub)
            elif child.tag == f"{{{table_ns}}}table":
                rows: List[List[str]] = []
                for tr in child.findall(f"{{{table_ns}}}table-row"):
                    rcells: List[str] = []
                    for tc in tr.findall(f"{{{table_ns}}}table-cell"):
                        cbuf: List[str] = []
                        for p in tc.findall(f"{{{text_ns}}}p"):
                            pbuf: List[str] = []
                            collect_inline(p, pbuf)
                            ptxt = "".join(pbuf).strip()
                            if ptxt:
                                cbuf.append(ptxt)
                        rcells.append(" ".join(cbuf))
                    if any(c.strip() for c in rcells):
                        rows.append(rcells)
                tbl_md = _format_pipe_table(rows)
                if tbl_md:
                    blocks.append(("block", tbl_md))
            elif child.tag == f"{{{text_ns}}}section":
                walk(child)

    walk(text_root)
    return _join_extracted_blocks(blocks)


class _HtmlToMdParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.skip_depth = 0
        self.blocks: List[Tuple[str, str]] = []
        self.buf: List[str] = []
        self.heading_lvl = 0
        self.in_li = False
        self.in_quote = False
        self.in_pre = False
        self.in_table = False
        self.table_rows: List[List[str]] = []
        self.cur_row: List[str] = []
        self.in_cell = False

    def _flush_buf(self) -> None:
        txt = "".join(self.buf).strip()
        self.buf.clear()
        if not txt:
            return
        if not self.in_pre:
            txt = re.sub(r"[ \t\r\f\v]+", " ", txt)
            txt = re.sub(r" *\n *", "\n", txt).strip()
        if not txt:
            return
        if self.heading_lvl:
            self.blocks.append(("block", f"{'#' * self.heading_lvl} {txt}"))
        elif self.in_li:
            self.blocks.append(("list", f"- {txt}"))
        elif self.in_quote:
            quoted = "\n".join(f"> {line}" for line in txt.splitlines())
            self.blocks.append(("block", quoted))
        else:
            self.blocks.append(("block", txt))

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t in {"script", "style", "head", "noscript", "svg"}:
            self.skip_depth += 1
            return
        if self.skip_depth:
            return
        if t in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            self._flush_buf()
            self.heading_lvl = min(int(t[1]), 4)
        elif t in {"p", "div", "section", "article", "header", "footer"}:
            if not self.in_cell:
                self._flush_buf()
        elif t == "li":
            self._flush_buf()
            self.in_li = True
        elif t == "blockquote":
            self._flush_buf()
            self.in_quote = True
        elif t == "pre":
            self._flush_buf()
            self.in_pre = True
        elif t == "table":
            self._flush_buf()
            self.in_table = True
            self.table_rows = []
        elif t == "tr" and self.in_table:
            self.cur_row = []
        elif t in {"th", "td"} and self.in_table:
            self.in_cell = True
            self.buf.clear()
        elif t == "br":
            self.buf.append(" " if self.in_cell else "\n")
        elif t in {"strong", "b"} and not self.heading_lvl and not self.in_pre:
            self.buf.append("**")
        elif t in {"em", "i"} and not self.heading_lvl and not self.in_pre:
            self.buf.append("*")
        elif t == "code" and not self.in_pre and not self.heading_lvl:
            self.buf.append("`")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in {"script", "style", "head", "noscript", "svg"}:
            if self.skip_depth:
                self.skip_depth -= 1
            return
        if self.skip_depth:
            return
        if t in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            self._flush_buf()
            self.heading_lvl = 0
        elif t in {"p", "div", "section", "article", "header", "footer"}:
            if self.in_cell:
                self.buf.append(" ")
            else:
                self._flush_buf()
        elif t == "li":
            self._flush_buf()
            self.in_li = False
        elif t == "blockquote":
            self._flush_buf()
            self.in_quote = False
        elif t == "pre":
            self._flush_buf()
            self.in_pre = False
        elif t in {"th", "td"} and self.in_table and self.in_cell:
            cell_txt = re.sub(r"\s+", " ", "".join(self.buf)).strip()
            self.cur_row.append(cell_txt)
            self.buf.clear()
            self.in_cell = False
        elif t == "tr" and self.in_table:
            if any(c.strip() for c in self.cur_row):
                self.table_rows.append(self.cur_row)
            self.cur_row = []
        elif t == "table" and self.in_table:
            tbl = _format_pipe_table(self.table_rows)
            if tbl:
                self.blocks.append(("block", tbl))
            self.table_rows = []
            self.in_table = False
        elif t in {"strong", "b"} and not self.heading_lvl and not self.in_pre:
            self.buf.append("**")
        elif t in {"em", "i"} and not self.heading_lvl and not self.in_pre:
            self.buf.append("*")
        elif t == "code" and not self.in_pre and not self.heading_lvl:
            self.buf.append("`")

    def handle_data(self, data: str) -> None:
        if not self.skip_depth:
            self.buf.append(data)


def extract_html(raw: bytes) -> str:
    """Extract readable Markdown-structured content from HTML/XHTML using stdlib HTMLParser."""
    text = decode_text_bytes(raw)
    parser = _HtmlToMdParser()
    parser.feed(text)
    parser.close()
    parser._flush_buf()
    return _join_extracted_blocks(parser.blocks)


def extract_epub(raw: bytes) -> str:
    """Extract ordered spine chapters from .epub archives via stdlib zipfile + ElementTree."""
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        names = set(zf.namelist())
        opf_path = ""
        if "META-INF/container.xml" in names:
            c_root = ET.fromstring(zf.read("META-INF/container.xml"))
            for el in c_root.iter():
                if el.tag.endswith("rootfile") and el.attrib.get("full-path"):
                    opf_path = el.attrib["full-path"]
                    break
        if not opf_path:
            opf_candidates = sorted(n for n in names if n.lower().endswith(".opf"))
            if not opf_candidates:
                raise ValueError("Invalid .epub archive: missing .opf package file")
            opf_path = opf_candidates[0]

        opf_root = ET.fromstring(zf.read(opf_path))
        opf_dir = str(Path(opf_path).parent)
        manifest: Dict[str, str] = {}
        spine_ids: List[str] = []
        for el in opf_root.iter():
            ltag = el.tag.split("}", 1)[-1]
            if ltag == "item" and el.attrib.get("id") and el.attrib.get("href"):
                href = el.attrib["href"].split("#", 1)[0]
                full = href if opf_dir in {"", "."} else f"{opf_dir}/{href}"
                manifest[el.attrib["id"]] = full
            elif ltag == "itemref" and el.attrib.get("idref"):
                spine_ids.append(el.attrib["idref"])

        chapters: List[str] = []
        for sid in spine_ids:
            target = manifest.get(sid, "")
            if target and target in names:
                ch_txt = extract_html(zf.read(target))
                if ch_txt:
                    chapters.append(ch_txt)
        return "\n\n".join(chapters)


def extract_rtf_stdlib(raw: bytes) -> str:
    """Pure-Python stdlib RTF extractor handling Unicode \\uN, \\'xx codepages, and control groups."""
    src = raw.decode("latin1")
    skip_destinations = {
        "fonttbl", "colortbl", "stylesheet", "info", "pict", "object",
        "header", "footer", "headerl", "headerr", "headerf",
        "footerl", "footerr", "footerf", "listtable", "listoverridetable",
        "revtbl", "rsidtbl", "generator", "xmlnstbl", "datastore",
        "themedata", "colorschememapping",
    }
    cp_map = {
        "936": "gb18030",
        "950": "big5",
        "932": "cp932",
        "65001": "utf-8",
        "1252": "cp1252",
        "1251": "cp1251",
    }
    encoding = "cp1252"
    stack: List[Tuple[bool, int]] = []
    skip_group = False
    uc_count = 1
    skip_chars = 0
    hex_buf = bytearray()
    out: List[str] = []

    def flush_hex() -> None:
        if not hex_buf:
            return
        try:
            out.append(bytes(hex_buf).decode(encoding, errors="replace"))
        except LookupError:
            out.append(bytes(hex_buf).decode("gb18030", errors="replace"))
        hex_buf.clear()

    i = 0
    n = len(src)
    while i < n:
        ch = src[i]
        if ch == "{":
            flush_hex()
            stack.append((skip_group, uc_count))
            i += 1
        elif ch == "}":
            flush_hex()
            if stack:
                skip_group, uc_count = stack.pop()
            skip_chars = 0
            i += 1
        elif ch == "\\":
            i += 1
            if i >= n:
                break
            nxt = src[i]
            if nxt in "\\{}":
                flush_hex()
                if not skip_group:
                    if skip_chars > 0:
                        skip_chars -= 1
                    else:
                        out.append(nxt)
                i += 1
            elif nxt == "*":
                flush_hex()
                skip_group = True
                i += 1
            elif nxt == "'":
                if i + 2 < n and all(c in "0123456789abcdefABCDEF" for c in src[i + 1 : i + 3]):
                    bval = int(src[i + 1 : i + 3], 16)
                    if not skip_group:
                        if skip_chars > 0:
                            skip_chars -= 1
                        else:
                            hex_buf.append(bval)
                    i += 3
                else:
                    i += 1
            elif nxt in "~_-":
                flush_hex()
                if not skip_group and skip_chars == 0:
                    out.append(" " if nxt == "~" else ("-" if nxt == "_" else ""))
                i += 1
            elif nxt in "\r\n":
                flush_hex()
                if not skip_group:
                    out.append("\n\n")
                i += 1
            elif nxt.isalpha():
                m = re.match(r"([A-Za-z]+)(-?\d+)? ?", src[i:])
                if not m:
                    i += 1
                    continue
                word = m.group(1)
                param = m.group(2)
                i += m.end()
                if word != "u":
                    flush_hex()
                if word == "ansicpg" and param:
                    encoding = cp_map.get(param, f"cp{param}")
                elif word == "mac":
                    encoding = "mac_roman"
                elif word == "uc" and param is not None:
                    uc_count = max(0, int(param))
                elif word in skip_destinations:
                    skip_group = True
                elif not skip_group:
                    if word == "u" and param is not None:
                        flush_hex()
                        codepoint = int(param)
                        if codepoint < 0:
                            codepoint += 65536
                        out.append(chr(codepoint))
                        skip_chars = uc_count
                    elif word in {"par", "sect"}:
                        out.append("\n\n")
                    elif word == "line":
                        out.append("\n")
                    elif word == "tab":
                        out.append(" ")
                    elif word == "emdash":
                        out.append("—")
                    elif word == "endash":
                        out.append("–")
                    elif word == "lquote":
                        out.append("‘")
                    elif word == "rquote":
                        out.append("’")
                    elif word == "ldblquote":
                        out.append("“")
                    elif word == "rdblquote":
                        out.append("”")
            else:
                flush_hex()
                i += 1
        elif ch in "\r\n":
            i += 1
        else:
            flush_hex()
            if not skip_group:
                if skip_chars > 0:
                    skip_chars -= 1
                else:
                    out.append(ch)
            i += 1

    flush_hex()
    raw_txt = "".join(out)
    paras = [re.sub(r"[ \t]+", " ", p).strip() for p in re.split(r"\n\s*\n+", raw_txt) if p.strip()]
    return "\n\n".join(paras)


def extract_rtf(raw: bytes, source_path: Optional[Path] = None) -> str:
    """Extract RTF using macOS textutil if available on file path, else stdlib parser."""
    if source_path and source_path.exists() and shutil.which("textutil"):
        try:
            html_bytes = subprocess.check_output(
                ["textutil", "-convert", "html", "-stdout", str(source_path)],
                stderr=subprocess.DEVNULL,
            )
            extracted = extract_html(html_bytes)
            if extracted.strip():
                return extracted
        except Exception:
            pass
    return extract_rtf_stdlib(raw)


def _convert_binary_via_cli(raw: bytes, source_path: Optional[Path], suffix: str, fmt_label: str) -> str:
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        src = source_path if (source_path and source_path.exists()) else (tmp / f"input{suffix}")
        if src != source_path:
            src.write_bytes(raw)

        if shutil.which("textutil") and suffix == ".doc":
            out_docx = tmp / "converted.docx"
            res = subprocess.run(
                ["textutil", "-convert", "docx", "-output", str(out_docx), str(src)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            if res.returncode == 0 and out_docx.exists():
                return extract_docx(out_docx.read_bytes())

        for office_bin in ("soffice", "libreoffice"):
            if shutil.which(office_bin) and suffix == ".doc":
                res = subprocess.run(
                    [office_bin, "--headless", "--convert-to", "docx", "--outdir", str(tmp), str(src)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                converted = tmp / f"{src.stem}.docx"
                if res.returncode == 0 and converted.exists():
                    return extract_docx(converted.read_bytes())

        if suffix == ".doc" and shutil.which("antiword"):
            out = subprocess.check_output(["antiword", str(src)], stderr=subprocess.DEVNULL)
            return decode_text_bytes(out)

        if suffix == ".pdf" and shutil.which("pdftotext"):
            out = subprocess.check_output(["pdftotext", str(src), "-"], stderr=subprocess.DEVNULL)
            return decode_text_bytes(out)

    if suffix == ".doc":
        sys.exit(
            f"Error: 无法直接解析旧版二进制 {fmt_label} 文件，请先在 Word/WPS 中另存为 .docx，"
            "或在当前系统安装 LibreOffice (`soffice`) / `antiword`（macOS 自带 `textutil` 亦可）。"
        )
    sys.exit(
        f"Error: 解析 {fmt_label} 需要 `pdftotext`（poppler）命令行工具；请安装 poppler 或先转为 .docx / .md。"
    )


def normalize_markup_to_md(text: str, fmt: str) -> str:
    """Normalize .org / .adoc / .rst headings into standard Markdown headings."""
    if fmt == "org":
        lines: List[str] = []
        for line in text.splitlines():
            m_title = re.match(r"^#\+TITLE:\s*(.+)$", line, re.I)
            if m_title:
                lines.append(f"# {m_title.group(1).strip()}")
                continue
            if re.match(r"^#\+[A-Za-z_]+:", line):
                continue
            m_head = re.match(r"^(\*{1,4})\s+(.+)$", line)
            if m_head:
                lines.append(f"{'#' * len(m_head.group(1))} {m_head.group(2).strip()}")
            else:
                lines.append(line)
        return "\n".join(lines).strip()

    if fmt == "adoc":
        lines = []
        for line in text.splitlines():
            m_head = re.match(r"^(={1,4})\s+(.+)$", line)
            if m_head:
                lines.append(f"{'#' * len(m_head.group(1))} {m_head.group(2).strip()}")
            else:
                lines.append(line)
        return "\n".join(lines).strip()

    if fmt == "rst":
        raw_lines = text.splitlines()
        out: List[str] = []
        i = 0
        level_map = {"=": "#", "-": "##", "~": "###", "^": "###"}
        while i < len(raw_lines):
            cur = raw_lines[i]
            if i + 1 < len(raw_lines):
                nxt = raw_lines[i + 1].strip()
                if cur.strip() and len(nxt) >= 3 and len(set(nxt)) == 1 and nxt[0] in level_map:
                    out.append(f"{level_map[nxt[0]]} {cur.strip()}")
                    i += 2
                    continue
            out.append(cur)
            i += 1
        return "\n".join(out).strip()

    return text


def load_document(
    raw: bytes,
    path_hint: str,
    explicit_fmt: str,
    source_path: Optional[Path] = None,
) -> Tuple[str, str, str]:
    """Load any supported document format -> (normalized_text, render_fmt, detected_fmt)."""
    fmt = detect_format(path_hint, explicit_fmt)
    if fmt == "docx":
        return extract_docx(raw), "md", fmt
    if fmt == "doc":
        return _convert_binary_via_cli(raw, source_path, ".doc", "Word (.doc)"), "md", fmt
    if fmt == "odt":
        return extract_odt(raw), "md", fmt
    if fmt == "rtf":
        return extract_rtf(raw, source_path=source_path), "md", fmt
    if fmt == "html":
        return extract_html(raw), "md", fmt
    if fmt == "epub":
        return extract_epub(raw), "md", fmt
    if fmt == "pdf":
        return _convert_binary_via_cli(raw, source_path, ".pdf", "PDF (.pdf)"), "txt", fmt

    text = decode_text_bytes(raw)
    if fmt == "tex":
        return text, "tex", fmt
    if fmt in {"rst", "adoc", "org"}:
        return normalize_markup_to_md(text, fmt), "md", fmt
    if fmt == "md":
        return text, "md", fmt
    return text, "txt", fmt


def split_sections(text: str, fmt: str) -> List[Tuple[str, str, str]]:
    """Split document into (sec_id, title, body) tuples."""
    if fmt == "tex":
        m_doc = re.search(r"\\begin\{document\}", text)
        m_end = re.search(r"\\end\{document\}", text)
        body = text[m_doc.end() : m_end.start()] if (m_doc and m_end) else text
        pat = re.compile(r"^\\section\*?\{([^}]+)\}(?:\\label\{([^}]+)\})?", re.M)
        matches = list(pat.finditer(body))
        if not matches:
            return [("sec-1", "全文", body.strip())]
        secs: List[Tuple[str, str, str]] = []
        pre = body[: matches[0].start()].strip()
        if pre:
            # Strip title/maketitle boilerplate if abstract exists
            m_abs = re.search(r"\\begin\{abstract\}", pre)
            if m_abs:
                pre = pre[m_abs.start() :].strip()
            secs.append(("sec-abstract", "摘要 / 引言前", pre))
        for idx, m in enumerate(matches):
            start = m.end()
            end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
            title = f"第 {idx + 1} 节：{m.group(1).strip()}"
            sec_id = f"sec-{idx + 1}"
            secs.append((sec_id, title, body[start:end].strip()))
        return secs

    if fmt == "md":
        pat = re.compile(r"^(#{1,2})\s+(.+?)\s*$", re.M)
        matches = list(pat.finditer(text))
        if matches:
            secs = []
            pre = text[: matches[0].start()].strip()
            if pre:
                secs.append(("sec-front", "前置内容 / 摘要", pre))
            for idx, m in enumerate(matches):
                start = m.end()
                end = matches[idx + 1].start() if idx + 1 < len(matches) else len(text)
                title = m.group(2).strip()
                sec_id = f"sec-{idx + 1}"
                secs.append((sec_id, title, text[start:end].strip()))
            return secs

    # Unheaded documents / plain text: keep short docs as 1 section, chunk long ones every 10 paragraphs
    paras = [p.strip() for p in re.split(r"\n\s*\n+", text.strip()) if p.strip()]
    if len(paras) <= 12:
        return [("sec-1", "全文", text.strip())]
    secs = []
    chunk_size = 10
    for i in range(0, len(paras), chunk_size):
        idx = i // chunk_size + 1
        secs.append((f"sec-{idx}", f"第 {idx} 部分（第 {i + 1}–{min(i + chunk_size, len(paras))} 段）", "\n\n".join(paras[i : i + chunk_size])))
    return secs


def align_sections(
    old_secs: List[Tuple[str, str, str]],
    new_secs: List[Tuple[str, str, str]],
) -> List[Tuple[str, str, str, str]]:
    """Align old and new sections by ID/order -> list of (sec_id, title, old_body, new_body)."""
    old_map = {sid: body for sid, _, body in old_secs}
    aligned: List[Tuple[str, str, str, str]] = []
    seen = set()
    for sid, title, new_body in new_secs:
        aligned.append((sid, title, old_map.get(sid, ""), new_body))
        seen.add(sid)
    for sid, title, old_body in old_secs:
        if sid not in seen:
            aligned.append((sid, f"{title}（已删除）", old_body, ""))
    return aligned


# ---------------------------------------------------------------------------
# Full LaTeX-to-HTML Renderer (Balanced Braces, Refs, Cites, Lists, Tables, Math)
# ---------------------------------------------------------------------------

def build_tex_ref_map(tex_text: str) -> Dict[str, str]:
    """Scan full LaTeX source to map \\label{key} -> section/figure/table/equation number."""
    ref_map: Dict[str, str] = {}
    m_doc = re.search(r"\\begin\{document\}", tex_text)
    body = tex_text[m_doc.end() :] if m_doc else tex_text

    sec = subsec = subsubsec = fig = tab = eq = 0
    current = ""
    token_re = re.compile(
        r"\\section(?:\*?)\{|\\subsection(?:\*?)\{|\\subsubsection(?:\*?)\{"
        r"|\\begin\{(figure\*?|table\*?|equation|align)\}"
        r"|\\label\{([^}]+)\}"
    )
    for m in token_re.finditer(body):
        tok = m.group(0)
        if tok.startswith("\\section{"):
            sec += 1
            subsec = subsubsec = 0
            current = f"{sec}"
        elif tok.startswith("\\subsection{"):
            subsec += 1
            subsubsec = 0
            current = f"{sec}.{subsec}"
        elif tok.startswith("\\subsubsection{"):
            subsubsec += 1
            current = f"{sec}.{subsec}.{subsubsec}"
        elif m.group(1):
            env = m.group(1)
            if env.startswith("figure"):
                fig += 1
                current = f"{fig}"
            elif env.startswith("table"):
                tab += 1
                current = f"{tab}"
            elif env in {"equation", "align"}:
                eq += 1
                current = f"{eq}"
        elif m.group(2):
            key = m.group(2).strip()
            if current and key not in ref_map:
                ref_map[key] = current
    return ref_map


def _extract_braced(text: str, open_idx: int) -> Tuple[str, int]:
    """Given text[open_idx] == '{', return (inner, index_after_closing_brace)."""
    depth = 0
    i = open_idx
    n = len(text)
    while i < n:
        ch = text[i]
        if ch == "\\" and i + 1 < n:
            i += 2
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[open_idx + 1 : i], i + 1
        i += 1
    return text[open_idx + 1 :], n


def _replace_cmd_balanced(
    text: str,
    cmd_names: Tuple[str, ...],
    replacer: Callable[[str, List[str], str], str],
    allow_star: bool = True,
    max_opt: int = 2,
) -> str:
    """Replace \\cmd[*][opt...]{arg} with balanced brace matching."""
    pat = re.compile(
        r"\\(" + "|".join(re.escape(c) for c in cmd_names) + r")"
        + (r"\*?" if allow_star else "")
        + r"(?![A-Za-z])"
    )
    out: List[str] = []
    pos = 0
    n = len(text)
    while pos < n:
        m = pat.search(text, pos)
        if not m:
            out.append(text[pos:])
            break
        out.append(text[pos : m.start()])
        cmd = m.group(1)
        cur = m.end()
        opts: List[str] = []
        for _ in range(max_opt):
            while cur < n and text[cur] in " \t":
                cur += 1
            if cur < n and text[cur] == "[":
                end_opt = text.find("]", cur + 1)
                if end_opt != -1:
                    opts.append(text[cur + 1 : end_opt].strip())
                    cur = end_opt + 1
                    continue
            break
        while cur < n and text[cur] in " \t":
            cur += 1
        if cur < n and text[cur] == "{":
            inner, next_pos = _extract_braced(text, cur)
            out.append(replacer(cmd, opts, inner))
            pos = next_pos
        else:
            out.append(m.group(0))
            pos = m.end()
    return "".join(out)


def _format_single_cite_key(key: str) -> Tuple[str, str]:
    """Convert BibTeX key like Laplace_1814_... or hallTwoConcepts2004 -> (Author, Year)."""
    k = key.strip()
    m_under = re.match(r"^([A-Za-z\-]+)[_-](\d{4}[a-z]?)", k)
    if m_under:
        author = m_under.group(1)
        year = m_under.group(2)
        if author[0].islower():
            author = author.capitalize()
        return author, year
    m_camel = re.match(r"^([A-Za-z]+?)[A-Z].*?(\d{4}[a-z]?)$", k)
    if m_camel:
        return m_camel.group(1).capitalize(), m_camel.group(2)
    m_year = re.search(r"(\d{4}[a-z]?)", k)
    if m_year:
        author = re.sub(r"[^A-Za-z\u4e00-\u9fff]+", " ", k[: m_year.start()]).strip() or k
        return author, m_year.group(1)
    return k, ""


def _format_citation(cmd: str, opts: List[str], keys_raw: str) -> str:
    keys = [k.strip() for k in keys_raw.split(",") if k.strip()]
    pairs = [_format_single_cite_key(k) for k in keys]
    pre = opts[0] if len(opts) == 2 else ""
    post = opts[1] if len(opts) == 2 else (opts[0] if len(opts) == 1 else "")

    if cmd == "citet":
        parts = [f"{a} ({y})" if y else a for a, y in pairs]
        txt = "、".join(parts)
        if post:
            txt = f"{txt}（{post}）"
    elif cmd in {"citep", "cite"}:
        parts = [f"{a}, {y}" if y else a for a, y in pairs]
        inner = "; ".join(parts)
        if pre:
            inner = f"{pre} {inner}"
        if post:
            inner = f"{inner}, {post}"
        txt = f"({inner})"
    else:  # citealt, citealp, etc.
        parts = [f"{a}, {y}" if y else a for a, y in pairs]
        txt = "; ".join(parts)
        if post:
            txt = f"{txt}, {post}"
    return f'<span class="cite">{esc(txt)}</span>'


def _strip_tex_comments(text: str) -> str:
    lines = []
    for line in text.splitlines():
        if line.lstrip().startswith("%"):
            continue
        # Strip unescaped trailing % comment
        line = re.sub(r"(?<!\\)%.*$", "", line)
        lines.append(line)
    return "\n".join(lines)


def _protect_tex_math(text: str) -> Tuple[str, List[Tuple[str, str]]]:
    """Replace display & inline math with placeholders so prose converters never corrupt math."""
    slots: List[Tuple[str, str]] = []

    def add_slot(kind: str, raw_math: str) -> str:
        idx = len(slots)
        slots.append((kind, raw_math))
        return f"@@TEXMATH_{kind}_{idx}@@"

    # 1. \begin{equation*?} / \begin{align*?}
    def _env_math(m: re.Match) -> str:
        env = m.group(1)
        body = re.sub(r"\\label\{[^}]+\}", "", m.group(2)).strip()
        if env.startswith("align"):
            body = f"\\begin{{aligned}}\n{body}\n\\end{{aligned}}"
        return add_slot("D", body)

    text = re.sub(
        r"\\begin\{(equation\*?|align\*?)\}([\s\S]*?)\\end\{\1\}",
        _env_math,
        text,
    )
    # 2. \[ ... \] and $$ ... $$
    text = re.sub(r"\\\[([\s\S]*?)\\\]", lambda m: add_slot("D", m.group(1).strip()), text)
    text = re.sub(r"\$\$([\s\S]*?)\$\$", lambda m: add_slot("D", m.group(1).strip()), text)
    # 3. \( ... \) and $ ... $
    text = re.sub(r"\\\(([\s\S]*?)\\\)", lambda m: add_slot("I", m.group(1)), text)
    text = re.sub(r"(?<!\\)\$([^$\n]+?)(?<!\\)\$", lambda m: add_slot("I", m.group(1)), text)
    return text, slots


def _restore_tex_math(html_text: str, slots: List[Tuple[str, str]]) -> str:
    def _repl(m: re.Match) -> str:
        kind = m.group(1)
        idx = int(m.group(2))
        _, raw = slots[idx]
        # Escape < > & so HTML parser never misreads math operators like < or & in aligned
        safe = raw.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        if kind == "D":
            return f'<div class="mp-math">$${safe}$$</div>'
        return f"${safe}$"

    return re.sub(r"@@TEXMATH_([DI])_(\d+)@@", _repl, html_text)


def render_tex_inline(text: str, ref_map: Dict[str, str]) -> str:
    """Convert inline LaTeX prose (with math protected) into clean HTML."""
    text = _strip_tex_comments(text)
    text, math_slots = _protect_tex_math(text)

    # Remove pure layout directives
    text = re.sub(r"\\setlength\{[^}]*\}\{[^}]*\}", "", text)
    text = re.sub(r"\\(?:newpage|clearpage|noindent|centering|medskip|smallskip|bigskip|tableofcontents)\b", "", text)
    text = re.sub(r"\\addlinespace(?:\[[^\]]*\])?", "", text)
    text = re.sub(r"\\(?:vspace|hspace|bibliographystyle|bibliography|thispagestyle|pagestyle)\*?\{[^}]*\}", "", text)
    text = re.sub(r"\\label\{[^}]*\}", "", text)

    # Escape raw HTML characters in prose BEFORE inserting our HTML tags
    text = esc(text)

    # Resolve citations
    text = _replace_cmd_balanced(
        text,
        ("citet", "citep", "citealt", "citealp", "cite"),
        lambda cmd, opts, inner: _format_citation(cmd, opts, html.unescape(inner)),
    )

    # Resolve \ref and \eqref
    text = _replace_cmd_balanced(
        text,
        ("ref",),
        lambda _c, _o, inner: esc(ref_map.get(html.unescape(inner).strip(), html.unescape(inner).strip())),
    )
    text = _replace_cmd_balanced(
        text,
        ("eqref",),
        lambda _c, _o, inner: f"({esc(ref_map.get(html.unescape(inner).strip(), html.unescape(inner).strip()))})",
    )

    # Helper to recursively convert nested inline commands (bold inside footnote, etc.)
    def _nested(inner: str) -> str:
        inner = _replace_cmd_balanced(inner, ("textbf", "mathbf"), lambda _c, _o, x: f"<strong>{_nested(x)}</strong>")
        inner = _replace_cmd_balanced(inner, ("emph", "textit"), lambda _c, _o, x: f"<em>{_nested(x)}</em>")
        inner = _replace_cmd_balanced(inner, ("texttt",), lambda _c, _o, x: f"<code>{x}</code>")
        inner = _replace_cmd_balanced(
            inner,
            ("footnote",),
            lambda _c, _o, x: f'<span class="mp-fn">[注：{_nested(x)}]</span>',
        )
        return inner

    text = _replace_cmd_balanced(text, ("subsection",), lambda _c, _o, x: f'<h3 class="preview-h3">{_nested(x)}</h3>')
    text = _replace_cmd_balanced(text, ("subsubsection",), lambda _c, _o, x: f'<h4 class="preview-h4">{_nested(x)}</h4>')
    text = _replace_cmd_balanced(text, ("paragraph",), lambda _c, _o, x: f"<strong>{_nested(x)}</strong> ")
    text = _nested(text)

    # Clean LaTeX prose typography
    text = text.replace("~", " ")
    text = text.replace("\\newline", "<br>")
    text = text.replace("\\%", "%").replace("\\&amp;", "&amp;").replace("\\_", "_")
    text = text.replace("``", "“").replace("''", "”")
    text = text.replace("---", "——").replace("--", "–")
    text = re.sub(r"\\[,;!]", " ", text)
    text = re.sub(r"\\\\(?:\[[^\]]*\])?", "<br>", text)
    text = re.sub(r"[ \t]{2,}", " ", text)

    return _restore_tex_math(text, math_slots).strip()


# ---------------------------------------------------------------------------
# Visual Figure & Image Rendering (LaTeX TikZ/pgfplots + PNG/JPG/SVG/PDF)
# ---------------------------------------------------------------------------

_FIG_RENDER_CTX: Dict[str, object] = {
    "enabled": True,
    "preamble": "",
    "base_dir": None,
    "xelatex_bin": None,
    "cache": {},
}

_FIG_DISK_CACHE_DIR = Path(tempfile.gettempdir()) / "ai_doc_diff_fig_cache"


def _find_xelatex_bin() -> Optional[str]:
    found = shutil.which("xelatex")
    if found:
        return found
    for cand in ("/Library/TeX/texbin/xelatex", "/usr/local/texlive/bin/xelatex", "/opt/homebrew/bin/xelatex"):
        if Path(cand).is_file():
            return cand
    return None


def _extract_tex_preamble(tex_text: str) -> str:
    m = re.search(r"\\begin\{document\}", tex_text)
    if not m:
        return ""
    pre = tex_text[: m.start()]
    # Strip title/author/date declarations that are unnecessary for standalone figure compilation
    pre = re.sub(r"\\(?:title|author|date)\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}", "", pre)
    return pre.strip()


def _init_fig_render_ctx(enabled: bool, fmt: str, tex_text: str, base_dir: Optional[Path]) -> None:
    _FIG_RENDER_CTX["enabled"] = bool(enabled)
    _FIG_RENDER_CTX["preamble"] = _extract_tex_preamble(tex_text) if (enabled and fmt == "tex") else ""
    _FIG_RENDER_CTX["base_dir"] = base_dir
    _FIG_RENDER_CTX["xelatex_bin"] = _find_xelatex_bin() if (enabled and fmt == "tex") else None
    _FIG_RENDER_CTX["cache"] = {}


def _crop_pil_white_margins(pil_img, pad: int = 16):
    from PIL import Image, ImageChops
    rgb = pil_img.convert("RGB")
    bg = Image.new("RGB", rgb.size, (255, 255, 255))
    diff = ImageChops.difference(rgb, bg)
    bbox = diff.getbbox()
    if not bbox:
        return rgb
    left = max(0, bbox[0] - pad)
    top = max(0, bbox[1] - pad)
    right = min(rgb.width, bbox[2] + pad)
    bottom = min(rgb.height, bbox[3] + pad)
    return rgb.crop((left, top, right, bottom))


def _pdf_first_page_to_png_bytes(pdf_path: Path, scale: float = 2.0) -> Optional[bytes]:
    try:
        import pypdfium2
        doc = pypdfium2.PdfDocument(str(pdf_path))
        if len(doc) == 0:
            return None
        pil_img = doc[0].render(scale=scale).to_pil()
        cropped = _crop_pil_white_margins(pil_img, pad=16)
        buf = io.BytesIO()
        cropped.save(buf, format="PNG", optimize=True)
        return buf.getvalue()
    except Exception:
        return None


def _strip_tex_caption_and_label(env_body: str) -> str:
    r"""Remove outer \begin{figure/table}...\end{...}, \caption{...}, \label{...} for standalone rendering."""
    s = re.sub(r"^\s*\\begin\{(?:figure|table)\*?\}(?:\[[^\]]*\])?", "", env_body.strip())
    s = re.sub(r"\\end\{(?:figure|table)\*?\}\s*$", "", s)
    s = _replace_cmd_balanced(s, ("caption", "captionof"), lambda _c, _o, _inner: "")
    s = re.sub(r"\\label\{[^}]+\}", "", s)
    return s.strip()


def _compile_tex_graphic_to_data_uri(env_body: str) -> Optional[str]:
    if not _FIG_RENDER_CTX.get("enabled"):
        return None
    xelatex_bin = _FIG_RENDER_CTX.get("xelatex_bin")
    preamble = str(_FIG_RENDER_CTX.get("preamble") or "")
    if not xelatex_bin or not preamble:
        return None
    graphic_code = _strip_tex_caption_and_label(env_body)
    if not graphic_code:
        return None

    key = hashlib.sha256((preamble + "\n---\n" + graphic_code).encode("utf-8")).hexdigest()[:24]
    mem_cache: Dict[str, Optional[str]] = _FIG_RENDER_CTX["cache"]  # type: ignore[assignment]
    if key in mem_cache:
        return mem_cache[key]

    try:
        _FIG_DISK_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    except Exception:
        pass
    disk_png = _FIG_DISK_CACHE_DIR / f"tex_{key}.png"
    if disk_png.is_file() and disk_png.stat().st_size > 100:
        b64 = base64.b64encode(disk_png.read_bytes()).decode("ascii")
        uri = f"data:image/png;base64,{b64}"
        mem_cache[key] = uri
        return uri

    tex_doc = (
        preamble
        + "\n\\pagestyle{empty}\n"
        + "\\begin{document}\n"
        + "\\thispagestyle{empty}\n"
        + "\\noindent\\begin{minipage}{\\textwidth}\n"
        + graphic_code
        + "\n\\end{minipage}\n"
        + "\\end{document}\n"
    )
    try:
        with tempfile.TemporaryDirectory(prefix="aidocdiff_fig_") as td:
            td_path = Path(td)
            tex_file = td_path / "fig.tex"
            tex_file.write_text(tex_doc, encoding="utf-8")
            run_env = os.environ.copy()
            tex_bin_dir = str(Path(str(xelatex_bin)).parent)
            run_env["PATH"] = tex_bin_dir + os.pathsep + run_env.get("PATH", "")
            proc = subprocess.run(
                [str(xelatex_bin), "-interaction=nonstopmode", "-halt-on-error", "fig.tex"],
                cwd=td_path,
                env=run_env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=30,
            )
            pdf_file = td_path / "fig.pdf"
            if proc.returncode != 0 or not pdf_file.is_file():
                mem_cache[key] = None
                return None
            png_bytes = _pdf_first_page_to_png_bytes(pdf_file, scale=2.0)
            if not png_bytes:
                mem_cache[key] = None
                return None
            try:
                disk_png.write_bytes(png_bytes)
            except Exception:
                pass
            uri = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
            mem_cache[key] = uri
            return uri
    except Exception:
        mem_cache[key] = None
        return None


def _embed_image_file_to_data_uri(raw_path: str) -> Optional[str]:
    if not _FIG_RENDER_CTX.get("enabled"):
        return None
    cleaned = raw_path.strip().strip('"').strip("'")
    if not cleaned or cleaned.startswith(("http://", "https://", "data:")):
        return None
    base_dir = _FIG_RENDER_CTX.get("base_dir")
    candidates: List[Path] = []
    p = Path(cleaned)
    if p.is_absolute():
        candidates.append(p)
    elif isinstance(base_dir, Path):
        candidates.append(base_dir / p)
    expanded: List[Path] = []
    for c in candidates:
        expanded.append(c)
        if not c.suffix:
            for ext in (".png", ".svg", ".jpg", ".jpeg", ".webp", ".pdf"):
                expanded.append(c.with_suffix(ext))
    target = next((c for c in expanded if c.is_file()), None)
    if not target:
        return None
    ext = target.suffix.lower()
    mime_map = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".svg": "image/svg+xml",
    }
    try:
        if ext in mime_map:
            b64 = base64.b64encode(target.read_bytes()).decode("ascii")
            return f"data:{mime_map[ext]};base64,{b64}"
        if ext == ".pdf":
            png_bytes = _pdf_first_page_to_png_bytes(target, scale=2.0)
            if png_bytes:
                return "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
    except Exception:
        return None
    return None


def _render_tex_table(table_body: str, ref_map: Dict[str, str]) -> str:
    """Convert a LaTeX table/tabular environment into a clean HTML table."""
    cap_html = ""
    m_cap = re.search(r"\\caption\{", table_body)
    if m_cap:
        cap_inner, _ = _extract_braced(table_body, m_cap.end() - 1)
        m_lbl = re.search(r"\\label\{([^}]+)\}", table_body)
        tab_num = ref_map.get(m_lbl.group(1).strip(), "") if m_lbl else ""
        prefix = f"表 {tab_num}：" if tab_num else "表："
        cap_html = f"<caption>{prefix}{render_tex_inline(cap_inner, ref_map)}</caption>"

    m_tab = re.search(r"\\begin\{tabular\*?\}(?:\{[^}]*\})?\{", table_body)
    if not m_tab:
        if re.search(r"\\begin\{(?:tikzpicture|pgfpicture|circuitikz)\}", table_body):
            data_uri = _compile_tex_graphic_to_data_uri(table_body)
            if data_uri:
                cap_clean = re.sub(r"^<caption>|</caption>$", "", cap_html)
                figcap = f'<figcaption>{cap_clean}</figcaption>' if cap_clean else ''
                return f'<figure class="mp-fig-visual"><img src="{data_uri}" alt="矢量表格插图">{figcap}</figure>'
        return f'<div class="mp-fig-note">📊 {cap_html or "表格环境"}</div>'
    _, colspec_end = _extract_braced(table_body, m_tab.end() - 1)
    m_end = re.search(r"\\end\{tabular\*?\}", table_body[colspec_end:])
    if not m_end:
        return f'<div class="mp-fig-note">📊 {cap_html or "表格环境"}</div>'
    inner = _strip_tex_comments(table_body[colspec_end : colspec_end + m_end.start()])
    inner = re.sub(r"\\(?:toprule|midrule|bottomrule|hline|cline\{[^}]*\}|addlinespace(?:\[[^\]]*\])?)\b", "", inner)

    raw_rows = [r.strip() for r in re.split(r"\\\\(?:\[[^\]]*\])?", inner) if r.strip()]
    if not raw_rows:
        return f'<div class="mp-fig-note">📊 {cap_html or "表格环境"}</div>'

    html_rows: List[str] = []
    for r_idx, row in enumerate(raw_rows):
        cells = re.split(r"(?<!\\)&", row)
        tag = "th" if r_idx == 0 else "td"
        tds = "".join(f"<{tag}>{render_tex_inline(c.strip(), ref_map)}</{tag}>" for c in cells)
        html_rows.append(f"<tr>{tds}</tr>")

    thead = f"<thead>{html_rows[0]}</thead>"
    tbody = f"<tbody>{''.join(html_rows[1:])}</tbody>" if len(html_rows) > 1 else ""
    return f'<div class="table-wrap"><table class="preview-table">{cap_html}{thead}{tbody}</table></div>'


def _render_tex_figure(fig_body: str, ref_map: Dict[str, str]) -> str:
    cap_txt = ""
    m_cap = re.search(r"\\caption\{", fig_body)
    if m_cap:
        cap_inner, _ = _extract_braced(fig_body, m_cap.end() - 1)
        cap_txt = render_tex_inline(cap_inner, ref_map)
    m_lbl = re.search(r"\\label\{([^}]+)\}", fig_body)
    fig_num = ref_map.get(m_lbl.group(1).strip(), "") if m_lbl else ""
    label = f"图 {fig_num}" if fig_num else "插图"

    data_uri: Optional[str] = None
    m_inc = re.search(r"\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}", fig_body)
    if m_inc:
        data_uri = _embed_image_file_to_data_uri(m_inc.group(1))
    elif re.search(r"\\begin\{(?:tikzpicture|pgfpicture|circuitikz)\}", fig_body):
        data_uri = _compile_tex_graphic_to_data_uri(fig_body)

    if data_uri:
        figcap = f'<figcaption><strong>{label}：</strong>{cap_txt}</figcaption>' if cap_txt else f'<figcaption><strong>{label}</strong></figcaption>'
        return f'<figure class="mp-fig-visual"><img src="{data_uri}" alt="{esc(label)}">{figcap}</figure>'

    if cap_txt:
        return f'<div class="mp-fig-note"><strong>{label}：</strong>{cap_txt}<span class="mp-fig-hint">（矢量插图见正式编译 PDF）</span></div>'
    return f'<div class="mp-fig-note"><strong>{label}</strong><span class="mp-fig-hint">（矢量插图见正式编译 PDF）</span></div>'


def _render_tex_list(env: str, list_body: str, ref_map: Dict[str, str]) -> str:
    body = _strip_tex_comments(list_body)
    body = re.sub(r"^\s*\[[^\]]*\]", "", body)
    body = re.sub(r"\\setlength\{[^}]*\}\{[^}]*\}", "", body)
    items = re.split(r"\\item(?:\[[^\]]*\])?\s*", body)
    tag = "ol" if env == "enumerate" else "ul"
    lis = [f"<li>{render_tex_inline(it.strip(), ref_map)}</li>" for it in items if it.strip()]
    return f'<{tag} class="preview-list">{"".join(lis)}</{tag}>'


def render_tex_block(block: str, ref_map: Dict[str, str]) -> str:
    """Render a full LaTeX block (paragraph, list, table, figure, quote, or equation) to HTML."""
    s = block.strip()
    # Unwrap \begin{abstract} ... \end{abstract}
    s = re.sub(r"^\\begin\{abstract\}\s*", "", s)
    s = re.sub(r"\s*\\end\{abstract\}$", "", s)
    s = s.strip()
    if not s:
        return ""

    # Pure table / figure / tikzpicture block
    m_tab = re.fullmatch(r"\\begin\{table\*?\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{table\*?\}", s)
    if m_tab:
        return _render_tex_table(m_tab.group(1), ref_map)

    m_fig = re.fullmatch(r"\\begin\{(figure\*?|tikzpicture)\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{\1\}", s)
    if m_fig:
        return _render_tex_figure(m_fig.group(2), ref_map)

    m_quote = re.fullmatch(r"\\begin\{quote\}([\s\S]*?)\\end\{quote\}", s)
    if m_quote:
        return f'<blockquote class="mp-quote">{render_tex_inline(m_quote.group(1), ref_map)}</blockquote>'

    # Handle blocks that contain embedded itemize/enumerate environments
    list_re = re.compile(r"\\begin\{(itemize|enumerate)\}([\s\S]*?)\\end\{\1\}")
    if list_re.search(s):
        parts: List[str] = []
        pos = 0
        for m in list_re.finditer(s):
            before = s[pos : m.start()].strip()
            if before:
                parts.append(f"<p>{render_tex_inline(before, ref_map)}</p>")
            parts.append(_render_tex_list(m.group(1), m.group(2), ref_map))
            pos = m.end()
        after = s[pos:].strip()
        if after:
            parts.append(f"<p>{render_tex_inline(after, ref_map)}</p>")
        return "".join(parts)

    rendered = render_tex_inline(s, ref_map)
    if not rendered:
        return ""
    if rendered.startswith(("<h3 ", "<h4 ", "<div ", "<ul ", "<ol ", "<blockquote ")):
        return rendered
    return f"<p>{rendered}</p>"


def _render_md_inline(text: str) -> str:
    """Render inline Markdown (**bold**, *italic*, `code`) safely without breaking $...$ math."""
    slots: List[str] = []

    def stash(m: re.Match) -> str:
        idx = len(slots)
        slots.append(m.group(0))
        return f"@@MDINLINE_{idx}@@"

    s = re.sub(r"(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\([^)]+\\\)|`[^`]+`)", stash, text)
    s = esc(s)
    s = re.sub(r"\*\*\*([^*]+)\*\*\*", r"<strong><em>\1</em></strong>", s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", s)

    def restore(m: re.Match) -> str:
        tok = slots[int(m.group(1))]
        if tok.startswith("`") and tok.endswith("`") and len(tok) >= 2:
            return f"<code>{esc(tok[1:-1])}</code>"
        return esc(tok)

    return re.sub(r"@@MDINLINE_(\d+)@@", restore, s)


def _split_pipe_row(line: str) -> List[str]:
    stripped = line.strip()
    if stripped.startswith("|"):
        stripped = stripped[1:]
    if stripped.endswith("|"):
        stripped = stripped[:-1]
    cells = re.split(r"(?<!\\)\|", stripped)
    return [c.replace("\\|", "|").strip() for c in cells]


def render_md_block(block: str) -> str:
    raw = block.strip()
    if not raw:
        return ""

    # Standalone image: ![alt](path "optional title")
    m_img = re.match(r'^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)$', raw)
    if m_img and "\n" not in raw:
        alt_txt = m_img.group(1).strip()
        img_path = m_img.group(2).strip()
        data_uri = _embed_image_file_to_data_uri(img_path)
        if data_uri:
            figcap = f'<figcaption>{esc(alt_txt)}</figcaption>' if alt_txt else ''
            return f'<figure class="mp-fig-visual"><img src="{data_uri}" alt="{esc(alt_txt or img_path)}">{figcap}</figure>'

    # Sub-headings (### / ####)
    m_h = re.match(r"^(#{3,6})\s+(.+)$", raw)
    if m_h and "\n" not in raw:
        lvl = len(m_h.group(1))
        cls = "preview-h3" if lvl == 3 else "preview-h4"
        tag = "h3" if lvl == 3 else "h4"
        return f'<{tag} class="{cls}">{_render_md_inline(m_h.group(2).strip())}</{tag}>'

    lines = raw.splitlines()

    # Blockquote
    if all(l.lstrip().startswith(">") for l in lines):
        inner_lines = [re.sub(r"^\s*>\s?", "", l) for l in lines]
        inner_html = "<br>".join(_render_md_inline(l) for l in inner_lines)
        return f'<blockquote class="mp-quote">{inner_html}</blockquote>'

    # Unordered list
    if all(re.match(r"^\s*[-*+]\s+", l) for l in lines):
        items = [re.sub(r"^\s*[-*+]\s+", "", l) for l in lines]
        lis = "".join(f"<li>{_render_md_inline(it)}</li>" for it in items)
        return f'<ul class="preview-list">{lis}</ul>'

    # Ordered list
    if all(re.match(r"^\s*\d+\.\s+", l) for l in lines):
        items = [re.sub(r"^\s*\d+\.\s+", "", l) for l in lines]
        lis = "".join(f"<li>{_render_md_inline(it)}</li>" for it in items)
        return f'<ol class="preview-list">{lis}</ol>'

    # Pipe table
    if len(lines) >= 2 and "|" in lines[0] and re.match(r"^\s*\|?\s*:?-{2,}", lines[1]):
        headers = _split_pipe_row(lines[0])
        ths = "".join(f"<th>{_render_md_inline(h)}</th>" for h in headers)
        body_rows: List[str] = []
        for rline in lines[2:]:
            if not rline.strip():
                continue
            cells = _split_pipe_row(rline)
            while len(cells) < len(headers):
                cells.append("")
            tds = "".join(f"<td>{_render_md_inline(c)}</td>" for c in cells[: len(headers)])
            body_rows.append(f"<tr>{tds}</tr>")
        tbody = f"<tbody>{''.join(body_rows)}</tbody>" if body_rows else ""
        return f'<div class="table-wrap"><table class="preview-table"><thead><tr>{ths}</tr></thead>{tbody}</table></div>'

    s = "<br>".join(_render_md_inline(l) for l in lines)
    return f"<p>{s}</p>" if s else ""


def render_block(block: str, fmt: str, ref_map: Dict[str, str]) -> str:
    if fmt == "tex":
        return render_tex_block(block, ref_map)
    if fmt == "md":
        return render_md_block(block)
    s = esc(block.strip()).replace("\n", "<br>")
    return f"<p>{s}</p>" if s else ""


# ---------------------------------------------------------------------------
# Block Splitting & Targeted Preview Renderer
# ---------------------------------------------------------------------------

def split_blocks(text: str, fmt: str) -> List[str]:
    """Split section body into paragraph/environment blocks without splitting inside LaTeX envs."""
    s = text.strip()
    if not s:
        return []
    if fmt != "tex":
        return [b.strip() for b in re.split(r"\n\s*\n+", s) if b.strip()]

    # Protect multi-line environments so internal blank lines don't shatter them
    env_slots: List[str] = []
    env_re = re.compile(
        r"\\begin\{(table\*?|figure\*?|tikzpicture|itemize|enumerate|quote|equation\*?|align\*?)\}"
        r"[\s\S]*?\\end\{\1\}"
    )

    def _stash(m: re.Match) -> str:
        idx = len(env_slots)
        env_slots.append(m.group(0))
        return f"\n\n@@TEXENV_{idx}@@\n\n"

    protected = env_re.sub(_stash, s)
    raw_blocks = [b.strip() for b in re.split(r"\n\s*\n+", protected) if b.strip()]
    restored: List[str] = []
    for b in raw_blocks:
        b = re.sub(r"@@TEXENV_(\d+)@@", lambda m: env_slots[int(m.group(1))], b)
        # Drop pure comment or pure \newpage blocks
        cleaned = _strip_tex_comments(b).strip()
        if cleaned and cleaned not in {"\\newpage", "\\clearpage", "\\begin{abstract}", "\\end{abstract}"}:
            restored.append(b)
    return restored


# ---------------------------------------------------------------------------
# Git Blame Modification Timestamps & Commit Metadata
# ---------------------------------------------------------------------------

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


def build_git_blame_map(
    new_file: Optional[Path],
    repo: Optional[Path],
    git_file: Optional[str],
    git_ref: Optional[str],
    is_binary: bool = False,
) -> Tuple[List[Dict[str, object]], Dict[str, object]]:
    """Extract per-line modification timestamps & commit info via git blame (plus mtime for uncommitted edits)."""
    mtime_epoch = int(new_file.stat().st_mtime) if (new_file and new_file.exists()) else int(datetime.now().timestamp())
    worktree_meta = _make_meta(mtime_epoch, "WORKTREE", "工作区未提交", "本地未提交修订（最新工作区）")
    local_fallback = _make_meta(mtime_epoch, "LOCAL", "本地文件", new_file.name if new_file else "本地文件")

    if is_binary:
        return [], local_fallback

    cmd: Optional[List[str]] = None
    if repo and git_file and git_ref:
        cmd = ["git", "-C", str(repo), "blame", "--line-porcelain", git_ref, "--", git_file]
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
) -> Dict[str, object]:
    if not blame_lines or not block.strip():
        return fallback_meta
    idx = new_text.find(block)
    if idx == -1:
        first_line = next((ln.strip() for ln in block.splitlines() if ln.strip()), "")
        if first_line:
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
        f' data-ts="{esc(str(meta["ts"]))}"'
        f' data-short-ts="{esc(str(meta["short_ts"]))}"'
        f' data-epoch="{int(meta["epoch"])}"'
        f' data-round="{esc(str(meta["round"]))}"'
        f' data-commit="{esc(str(meta["sha"]))}"'
        f' data-commit-msg="{esc(str(meta["summary"]))}"'
    )


def render_targeted_preview(
    old_body: str,
    new_body: str,
    fmt: str,
    ref_map: Optional[Dict[str, str]] = None,
    blame_ctx: Optional[Dict[str, object]] = None,
) -> str:
    rmap = ref_map or {}
    b_new_text = str(blame_ctx["new_text"]) if blame_ctx else ""
    b_lines: List[Dict[str, object]] = blame_ctx["blame_lines"] if blame_ctx else []  # type: ignore[assignment]
    b_fallback: Optional[Dict[str, object]] = blame_ctx["fallback"] if blame_ctx else None  # type: ignore[assignment]
    committed_lines = [m for m in b_lines if m.get("sha") not in {"WORKTREE", "LOCAL"}]
    b_latest_committed: Optional[Dict[str, object]] = (
        max(committed_lines, key=lambda m: int(m["epoch"])) if committed_lines else b_fallback
    )

    def meta_attrs_for(new_block: Optional[str]) -> str:
        if not b_fallback:
            return ""
        if new_block is None:
            return format_meta_attrs(b_latest_committed or b_fallback)
        return format_meta_attrs(lookup_block_meta(new_block, b_new_text, b_lines, b_fallback))

    def meta_attrs_for_delete(j_anchor: int, new_blocks_list: List[str], hunk_new: Optional[List[str]] = None) -> str:
        if not b_fallback:
            return ""
        if hunk_new:
            return meta_attrs_for(hunk_new[-1])
        candidates: List[Dict[str, object]] = []
        for idx in (j_anchor - 1, j_anchor):
            if 0 <= idx < len(new_blocks_list):
                candidates.append(lookup_block_meta(new_blocks_list[idx], b_new_text, b_lines, b_fallback))
        if candidates:
            wt = [c for c in candidates if c.get("sha") == "WORKTREE"]
            if wt:
                return format_meta_attrs(wt[0])
        return format_meta_attrs(b_latest_committed or b_fallback)

    old_blocks = split_blocks(old_body, fmt)
    new_blocks = split_blocks(new_body, fmt)
    sm = difflib.SequenceMatcher(None, old_blocks, new_blocks, autojunk=False)

    topbar = (
        '<div class="mp-topbar">'
        '<span class="mp-tag">渲染正文对照（仅高亮改动词句）</span>'
        '<span class="mp-legend">'
        '<span class="mp-chip mp-chip-ins">新增</span>'
        '<span class="mp-chip mp-chip-del">删除</span>'
        "</span></div>"
    )
    unified_parts: List[str] = []
    split_parts: List[str] = [
        '<div class="mp-split-head">'
        '<div>修改前（完整原段）</div>'
        '<div>修改后（完整新段）</div>'
        '</div>'
    ]

    opcodes = sm.get_opcodes()

    # Pre-match non-equal old/new blocks within the section by content similarity
    # so reordered or shifted paragraphs diff strictly at word/character granularity
    # instead of highlighting entire unchanged paragraphs.
    def _plain_text(rendered_html: str) -> str:
        return re.sub(r"\s+", "", re.sub(r"<[^>]+>", "", rendered_html))

    old_rendered_cache: Dict[int, str] = {}
    new_rendered_cache: Dict[int, str] = {}
    unmatched_old: List[int] = []
    unmatched_new: List[int] = []
    for tag, i1, i2, j1, j2 in opcodes:
        if tag in ("delete", "replace"):
            for oi in range(i1, i2):
                unmatched_old.append(oi)
                old_rendered_cache[oi] = render_block(old_blocks[oi], fmt, rmap)
        if tag in ("insert", "replace"):
            for nj in range(j1, j2):
                unmatched_new.append(nj)
                new_rendered_cache[nj] = render_block(new_blocks[nj], fmt, rmap)

    old_plain = {oi: _plain_text(old_rendered_cache[oi]) for oi in unmatched_old}
    new_plain = {nj: _plain_text(new_rendered_cache[nj]) for nj in unmatched_new}

    pair_scores: List[Tuple[float, int, int]] = []
    for oi in unmatched_old:
        op = old_plain[oi]
        if not op:
            continue
        for nj in unmatched_new:
            np = new_plain[nj]
            if not np:
                continue
            # Quick length-ratio prefilter before SequenceMatcher
            lo, hi = (len(op), len(np)) if len(op) <= len(np) else (len(np), len(op))
            if hi > 0 and (2.0 * lo / (lo + hi)) < 0.35:
                continue
            r = difflib.SequenceMatcher(None, op, np, autojunk=False).ratio()
            if r >= 0.42:
                pair_scores.append((r, oi, nj))

    pair_scores.sort(key=lambda x: (-x[0], abs(x[1] - x[2])))
    matched_old_to_new: Dict[int, int] = {}
    matched_new_to_old: Dict[int, int] = {}
    for _, oi, nj in pair_scores:
        if oi not in matched_old_to_new and nj not in matched_new_to_old:
            matched_old_to_new[oi] = nj
            matched_new_to_old[nj] = oi

    def _emit_deleted(oi: int, mattrs: str) -> None:
        rendered = old_rendered_cache[oi]
        is_fig = 'class="mp-fig-visual"' in rendered
        del_html = rendered if is_fig else _wrap_tokens_safely(tokenize_rendered(rendered), "del", keep_tags=True)
        del_split = rendered if is_fig else _wrap_tokens_safely(tokenize_rendered(rendered), "del", cls="sp-del", keep_tags=True)
        lbl = "删除插图" if is_fig else "删除段落"
        unified_parts.append(
            f'<div class="mp-block mp-block-del"{mattrs}>'
            f'<div class="mp-block-head"><span class="mp-chip mp-chip-del">{lbl}</span></div>'
            f"{del_html}</div>"
        )
        split_parts.append(
            f'<div class="mp-split-row mp-split-row-del"{mattrs}>'
            '<div class="mp-split-cell mp-split-old">'
            '<div class="mp-block-head"><span class="mp-chip mp-chip-del">删除</span></div>'
            f"{del_split}</div>"
            '<div class="mp-split-cell mp-split-empty">— 本段已删除 —</div>'
            '</div>'
        )

    def _emit_inserted(nj: int) -> None:
        rendered = new_rendered_cache[nj]
        is_fig = 'class="mp-fig-visual"' in rendered
        ins_html = rendered if is_fig else _wrap_tokens_safely(tokenize_rendered(rendered), "ins", keep_tags=True)
        ins_split = rendered if is_fig else _wrap_tokens_safely(tokenize_rendered(rendered), "ins", cls="sp-ins", keep_tags=True)
        lbl = "新增插图" if is_fig else "新增段落"
        mattrs = meta_attrs_for(new_blocks[nj])
        unified_parts.append(
            f'<div class="mp-block mp-block-ins"{mattrs}>'
            f'<div class="mp-block-head"><span class="mp-chip mp-chip-ins">{lbl}</span></div>'
            f"{ins_html}</div>"
        )
        split_parts.append(
            f'<div class="mp-split-row mp-split-row-ins"{mattrs}>'
            '<div class="mp-split-cell mp-split-empty">— 原稿无此段 —</div>'
            '<div class="mp-split-cell mp-split-new">'
            '<div class="mp-block-head"><span class="mp-chip mp-chip-ins">新增</span></div>'
            f"{ins_split}</div>"
            '</div>'
        )

    def _emit_matched(oi: int, nj: int) -> None:
        old_r = old_rendered_cache[oi]
        new_r = new_rendered_cache[nj]
        mattrs = meta_attrs_for(new_blocks[nj])
        if old_r == new_r:
            # Verbatim moved/reordered paragraph: keep completely unhighlighted
            unified_parts.append(f'<div class="mp-block mp-block-move-exact"{mattrs}>{new_r}</div>')
            split_parts.append(
                f'<div class="mp-split-row mp-split-row-move-exact"{mattrs}>'
                f'<div class="mp-split-cell mp-split-old">{old_r}</div>'
                f'<div class="mp-split-cell mp-split-new">{new_r}</div>'
                '</div>'
            )
            return
        if 'class="mp-fig-visual"' in old_r or 'class="mp-fig-visual"' in new_r:
            unified_parts.append(
                f'<div class="mp-block mp-block-mod"{mattrs}>'
                '<div class="mp-block-head"><span class="mp-chip">插图改动对照</span></div>'
                '<div class="mp-fig-diff-grid">'
                f'<div class="mp-fig-diff-col"><div class="mp-fig-diff-badge is-old">修改前</div>{old_r}</div>'
                f'<div class="mp-fig-diff-col"><div class="mp-fig-diff-badge is-new">修改后</div>{new_r}</div>'
                '</div></div>'
            )
            old_s, new_s = old_r, new_r
        else:
            diff_html = diff_rendered_html_unified(old_r, new_r)
            unified_parts.append(
                f'<div class="mp-block mp-block-mod"{mattrs}>'
                f"{diff_html}</div>"
            )
            old_s, new_s = diff_rendered_html_split(old_r, new_r)
        split_parts.append(
            f'<div class="mp-split-row mp-split-row-mod"{mattrs}>'
            '<div class="mp-split-cell mp-split-old">'
            '<div class="mp-block-head"><span class="mp-chip mp-chip-del">修改前</span></div>'
            f"{old_s}</div>"
            '<div class="mp-split-cell mp-split-new">'
            '<div class="mp-block-head"><span class="mp-chip mp-chip-ins">修改后</span></div>'
            f"{new_s}</div>"
            '</div>'
        )

    for tag, i1, i2, j1, j2 in opcodes:
        if tag == "equal":
            unchanged = new_blocks[j1:j2]
            if not unchanged:
                continue
            body = "".join(render_block(b, fmt, rmap) for b in unchanged)
            fold_html = (
                f'<details class="mp-fold">'
                f"<summary>展开 {len(unchanged)} 段未改动原文</summary>"
                f'<div class="mp-fold-body">{body}</div>'
                f"</details>"
            )
            unified_parts.append(fold_html)
            split_parts.append(fold_html)
        elif tag == "delete":
            for oi in range(i1, i2):
                if oi in matched_old_to_new:
                    continue
                _emit_deleted(oi, meta_attrs_for_delete(j1, new_blocks))
        elif tag == "insert":
            for nj in range(j1, j2):
                if nj in matched_new_to_old:
                    _emit_matched(matched_new_to_old[nj], nj)
                else:
                    _emit_inserted(nj)
        elif tag == "replace":
            nb = new_blocks[j1:j2]
            for nj in range(j1, j2):
                if nj in matched_new_to_old:
                    _emit_matched(matched_new_to_old[nj], nj)
                else:
                    _emit_inserted(nj)
            for oi in range(i1, i2):
                if oi in matched_old_to_new:
                    continue
                _emit_deleted(oi, meta_attrs_for_delete(j2, new_blocks, hunk_new=nb))

    return (
        topbar
        + '<div class="mp-unified">' + "".join(unified_parts) + '</div>'
        + '<div class="mp-split">' + "".join(split_parts) + '</div>'
    )


# ---------------------------------------------------------------------------
# HTML Card & Document Assembly
# ---------------------------------------------------------------------------

def build_card(
    sec_id: str,
    title: str,
    file_label: str,
    old_body: str,
    new_body: str,
    fmt: str,
    ref_map: Optional[Dict[str, str]] = None,
    blame_ctx: Optional[Dict[str, object]] = None,
) -> str:
    changed = old_body != new_body
    pill = '<span class="pill">有改动</span>' if changed else '<span class="pill pill-same">无改动</span>'
    badge = f"{title}（原 {len(old_body.splitlines())} 行 → 现 {len(new_body.splitlines())} 行）"
    compact_html = build_word_diff(old_body, new_body, compact=True)
    full_html = build_word_diff(old_body, new_body, compact=False)
    split_source_html = build_source_split_html(old_body, new_body)
    preview_html = render_targeted_preview(old_body, new_body, fmt, ref_map=ref_map, blame_ctx=blame_ctx)

    return (
        f'    <details class="file-card" id="{esc(sec_id)}" data-has-moves="0" open>\n'
        f"      <summary>\n"
        f'        <div class="sum-left">\n'
        f'          <span class="chev">▾</span>\n'
        f"          <h2>{esc(title)}</h2>\n"
        f"          {pill}\n"
        f"        </div>\n"
        f'        <div class="sum-right" onclick="event.stopPropagation()">\n'
        f'          <span class="file-path">{esc(file_label)}</span>\n'
        f'          <label class="viewed-label"><input type="checkbox" class="viewed-cb" data-id="{esc(sec_id)}"> 已审阅</label>\n'
        f"        </div>\n"
        f"      </summary>\n"
        f'      <div class="card-body">\n'
        f'        <div class="card-diff-col">\n'
        f'          <div class="diff-row is-regular-row">\n'
        f'            <div class="line-badge">{esc(badge)}</div>\n'
        f'            <div class="diff-body tex2jax_ignore mode-compact">{compact_html}</div>\n'
        f'            <div class="diff-body tex2jax_ignore mode-full">{full_html}</div>\n'
        f'            <div class="diff-body tex2jax_ignore mode-split">{split_source_html}</div>\n'
        f'            <div class="math-preview">{preview_html}</div>\n'
        f"          </div>\n"
        f"        </div>\n"
        f'        <div class="card-margin-rail" data-section="{esc(sec_id)}" aria-label="右侧修改旁批"></div>\n'
        f"      </div>\n"
        f"    </details>\n"
    )


def load_git_bytes(repo: Path, ref: str, rel_file: str) -> bytes:
    return subprocess.check_output(
        ["git", "-C", str(repo), "show", f"{ref}:{rel_file}"],
    )


def load_git_text(repo: Path, ref: str, rel_file: str) -> str:
    return decode_text_bytes(load_git_bytes(repo, ref, rel_file))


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
            warnings.append(f"旁注 {nid} 指向未知章节 section='{sec}'")

        # Schema completeness checks (prevent silent blank cards)
        if "type" in note and not str(note.get("kind", "")).strip():
            warnings.append(f"旁注 {nid} 使用了无效字段 'type'，请改用 'kind'（如 style/mod/del/ins/move）")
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
        def _extract_targets(n_obj):
            t_ids = []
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
                warnings.append(f"旁注 {nid} 的跳转目标 '{target}' 不存在")
            else:
                back_targets = _extract_targets(note_by_id[target])
                if nid not in back_targets:
                    warnings.append(
                        f"旁注 {nid} -> {target} 仅为单向跳转（建议在 {target} 中补充 jumpToNotes/jumpToNote 指向 '{nid}' 形成双向核验）"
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


DEFAULT_REVIEW_STATE: Dict[str, object] = {
    "version": 1,
    "updatedAt": "",
    "notes": {},
    "sections": {},
}


def extract_review_state(path: Path) -> Dict[str, object]:
    """从已保存的 HTML 审阅文件（#review-state）或 JSON 文件中读取审阅状态。"""
    raw = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        data = json.loads(raw)
    else:
        m = re.search(
            r'<script\s+id="review-state"\s+type="application/json">([\s\S]*?)</script>',
            raw,
            flags=re.IGNORECASE,
        )
        if not m:
            return dict(DEFAULT_REVIEW_STATE)
        payload = m.group(1).strip()
        if not payload or payload == "{{REVIEW_STATE_JSON}}":
            return dict(DEFAULT_REVIEW_STATE)
        data = json.loads(payload)
    if not isinstance(data, dict):
        return dict(DEFAULT_REVIEW_STATE)
    return {
        "version": int(data.get("version", 1) or 1),
        "updatedAt": str(data.get("updatedAt", "") or ""),
        "notes": data.get("notes") if isinstance(data.get("notes"), dict) else {},
        "sections": data.get("sections") if isinstance(data.get("sections"), dict) else {},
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
    m = re.search(
        rf'<script\s+id="{re.escape(script_id)}"\s+type="application/json">([\s\S]*?)</script>',
        raw,
        flags=re.IGNORECASE,
    )
    if not m:
        return []
    payload = m.group(1).strip()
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
    return {
        "version": state.get("version", 1),
        "updatedAt": state.get("updatedAt", ""),
        "counts": {
            "approved": len(approved),
            "revise": len(revise),
            "checked_sections": len(checked_sections),
        },
        "approved": approved,
        "revise": revise,
        "batch_revise_groups": batch_revise_groups,
        "checked_sections": checked_sections,
    }


def reload_browser_tab(html_path: Path) -> Tuple[int, str]:
    """macOS: reload already-open browser tabs matching html_path without launching browsers."""
    if sys.platform != "darwin":
        return (0, "[reload-tab] 仅支持 macOS 浏览器标签页原地刷新，请手动刷新浏览器查看更新。")

    resolved = html_path.resolve()
    target_uri = resolved.as_uri()
    target_raw = "file://" + str(resolved)

    # Only emit AppleScript blocks for Chromium browsers actually installed on this Mac,
    # avoiding compile-time -2741 errors when Google Chrome (or another browser) is absent.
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


def main() -> None:
    parser = argparse.ArgumentParser(
        description="AI Doc Diff — 生成支持旁批核验与干净排版渲染的单文件 HTML 审校面板"
    )
    parser.add_argument("-V", "--version", action="version", version=f"ai-doc-diff {__version__}")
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
        "--no-render-figures",
        action="store_true",
        help="关闭插图与矢量图（LaTeX TikZ / 本地图片 / PDF 插图）自动渲染内嵌，仅显示文字占位",
    )
    parser.add_argument("--old", type=Path, help="修改前文件路径（支持 .docx / .doc / .odt / .rtf / .html / .epub / .md / .qmd / .tex / .rst / .adoc / .org / .txt / .pdf）")
    parser.add_argument("--new", type=Path, help="修改后文件路径")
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
    parser.add_argument("--read-review", type=Path, help="仅读取已保存 HTML 中的审阅状态并输出供 AI 读取的 JSON 摘要，不生成新 HTML")
    parser.add_argument("--strict", action="store_true", help="开启严格旁注质检（存在缺项、重复、断链或批注/脉络意外清空时退出报错）")
    parser.add_argument("--list-sections", action="store_true", help="仅以 JSON 输出对齐后的章节编号与标题（供生成 notes.json 前定位 section），不生成 HTML")
    parser.add_argument(
        "--reload-tab",
        action="store_true",
        help="可选（macOS）：生成后原地刷新 Chrome / Safari / Arc / Brave 中已打开的同路径标签页（不影响其他标签页，非 macOS 自动跳过）",
    )
    parser.add_argument("--title", default="", help="页面标题")
    parser.add_argument("--subtitle", default="", help="页面副标题")
    parser.add_argument("--template", type=Path, default=Path(__file__).with_name("template.html"), help="HTML 模板路径")
    parser.add_argument("-o", "--out", type=Path, help="输出 HTML 文件路径（未使用 --list-sections 时必填）")
    args = parser.parse_args()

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

    if args.read_review:
        if not args.read_review.exists():
            sys.exit(f"Error: 找不到审阅文件 {args.read_review}")
        state = extract_review_state(args.read_review)
        print(json.dumps(format_review_summary(state), ensure_ascii=False, indent=2))
        return

    if not args.list_sections and not args.out:
        parser.error("未使用 --list-sections 或 --read-review 时必须提供 -o / --out 输出文件路径")

    new_ref_for_blame: Optional[str] = None
    file_entries: List[Dict[str, object]] = []
    if args.old and args.new:
        old_raw = args.old.read_bytes()
        new_raw = args.new.read_bytes()
        old_text, old_rfmt, old_det = load_document(old_raw, str(args.old), args.format, source_path=args.old)
        new_text, new_rfmt, new_det = load_document(new_raw, str(args.new), args.format, source_path=args.new)
        file_label = args.new.name
        default_title = f"文档审校 Diff｜{args.old.name} → {args.new.name}"
        default_sub = f"本地文件对照 · {args.old.name} → {args.new.name}"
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
        file_entries.append({
            "file_label": file_label,
            "git_file": None,
            "new_path": args.new,
            "fmt": fmt,
            "is_binary": is_binary,
            "old_text": old_text,
            "new_text": new_text,
            "aligned": aligned_file,
            "fig_base_dir": args.new.resolve().parent,
        })
    elif args.repo and args.git_range and args.git_files:
        if ".." not in args.git_range:
            sys.exit("Error: --git-range 必须采用 old_ref..new_ref 格式")
        old_ref, new_ref = args.git_range.split("..", 1)
        new_ref_for_blame = new_ref
        git_files = list(dict.fromkeys(args.git_files))
        multi_file = len(git_files) > 1
        for f_idx, rel_file in enumerate(git_files):
            old_exists = True
            new_exists = True
            try:
                old_raw = load_git_bytes(args.repo, old_ref, rel_file)
            except subprocess.CalledProcessError:
                old_raw = b""
                old_exists = False
            try:
                new_raw = load_git_bytes(args.repo, new_ref, rel_file)
            except subprocess.CalledProcessError:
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
            if multi_file and f_idx > 0:
                short_name = Path(rel_file).name
                aligned_file = [
                    (f"f{f_idx + 1}-{sid}", f"[{short_name}] {stitle}", ob, nb)
                    for sid, stitle, ob, nb in aligned_file
                ]
            file_entries.append({
                "file_label": rel_file,
                "git_file": rel_file,
                "new_path": None,
                "fmt": f_fmt,
                "is_binary": f_is_binary,
                "old_text": old_text,
                "new_text": new_text,
                "aligned": aligned_file,
                "fig_base_dir": (args.repo.resolve() / rel_file).parent,
            })
        if multi_file:
            file_label = " + ".join(git_files)
            default_title = f"Git 审校 Diff｜{Path(git_files[0]).name} 等 {len(git_files)} 个文件（{old_ref} → {new_ref}）"
            default_sub = f"{' + '.join(Path(f).name for f in git_files)} · {old_ref} → {new_ref}"
        else:
            file_label = git_files[0]
            default_title = f"Git 审校 Diff｜{Path(git_files[0]).name}（{old_ref} → {new_ref}）"
            default_sub = f"{git_files[0]} · {old_ref} → {new_ref}"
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

    if args.clear_notes:
        notes = []
        rules = []
    else:
        if args.notes:
            notes = json.loads(args.notes.read_text(encoding="utf-8"))
        else:
            sidecar_notes = find_sidecar_notes_path(args.out) if args.out else None
            if sidecar_notes:
                notes = json.loads(sidecar_notes.read_text(encoding="utf-8"))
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
            rules = json.loads(args.rules.read_text(encoding="utf-8"))
        elif prev_rules:
            rules = prev_rules
            print(f"[rules] 未传 --rules，已从旧审阅 HTML 自动继承 {len(prev_rules)} 条全局规则", file=sys.stderr)
        else:
            rules = []

    if prev_notes and not notes and not args.clear_notes:
        warn_msg = (
            f"旧审阅 HTML 原有 {len(prev_notes)} 条批注 / {len(prev_threads)} 条修改脉络，"
            f"但本次生成结果为空（如需有意清空请显式传 --clear-notes）"
        )
        print(f"[WARNING] {warn_msg}", file=sys.stderr)
        if args.strict:
            sys.exit(f"Error: --strict 拦截到批注与修改脉络骤降为零：{warn_msg}")

    review_state = extract_review_state(args.prev_review) if args.prev_review else dict(DEFAULT_REVIEW_STATE)

    valid_section_ids = {sid for sid, _, _, _, _ in all_aligned}

    audit_warnings = audit_notes_and_rules(notes, rules, valid_section_ids)
    for w in audit_warnings:
        print(f"[audit warning] {w}", file=sys.stderr)
    if args.strict and audit_warnings:
        sys.exit(f"Error: --strict 质检未通过（共 {len(audit_warnings)} 项警告）")

    card_chunks: List[str] = []
    for entry in file_entries:
        f_lbl = str(entry["file_label"])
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
        )
        for sid, stitle, ob, nb in entry["aligned"]:  # type: ignore[union-attr]
            card_chunks.append(
                build_card(sid, stitle, f_lbl, ob, nb, f_fmt, ref_map=f_ref_map, blame_ctx=f_blame_ctx)
            )
    cards_html = "\n".join(card_chunks)

    prev_storage_key = None if args.clear_notes else extract_storage_key(prev_html_source)
    key_hash = hashlib.sha1(f"{title}|{file_label}".encode("utf-8")).hexdigest()[:10]
    storage_key = prev_storage_key or f"ai_doc_diff_{key_hash}"

    nav_items = "\n".join(
        f'      <li><a href="#{esc(sid)}"><span class="nav-title">{esc(stitle)}</span>'
        f'<span class="badge">{"改" if ob != nb else "同"}</span></a></li>'
        for sid, stitle, ob, nb, _ in all_aligned
    )
    changed_count = sum(1 for _, _, ob, nb, _ in all_aligned if ob != nb)

    update_disabled = _is_update_check_disabled(args.no_update_check)
    update_config = {
        "currentVersion": __version__,
        "enabled": not update_disabled,
        "manifestUrl": UPDATE_MANIFEST_URL,
        "ttlMs": UPDATE_CHECK_TTL_SECONDS * 1000,
    }

    doc_context = {
        "reviewFileName": args.out.name,
        "reviewFilePath": str(args.out.resolve()),
        "fileLabel": file_label,
        "isGitMode": bool(args.repo and args.git_range),
        "gitRange": args.git_range or "",
        "changedCount": changed_count,
        "totalCount": len(all_aligned),
    }

    tpl = args.template.read_text(encoding="utf-8")
    out_html = (
        tpl.replace("{{TITLE}}", esc(title))
        .replace("{{SUBTITLE}}", esc(subtitle))
        .replace("{{FILE_LABEL}}", esc(file_label))
        .replace("{{CHANGED_COUNT}}", str(changed_count))
        .replace("{{TOTAL_COUNT}}", str(len(all_aligned)))
        .replace("{{APP_VERSION}}", esc(__version__))
        .replace("{{UPDATE_CONFIG_JSON}}", json.dumps(update_config, ensure_ascii=False).replace("</script", "<\\/script"))
        .replace("{{DOC_CONTEXT_JSON}}", json.dumps(doc_context, ensure_ascii=False).replace("</script", "<\\/script"))
        .replace("{{NAV_ITEMS}}", nav_items)
        .replace("{{STORAGE_KEY_JSON}}", json.dumps(storage_key, ensure_ascii=False))
        .replace("{{MAIN_CONTENT}}", cards_html)
        .replace("{{MARGIN_NOTES_JSON}}", json.dumps(notes, ensure_ascii=False, indent=2))
        .replace("{{REUSABLE_RULES_JSON}}", json.dumps(rules, ensure_ascii=False, indent=2))
        .replace("{{REVIEW_STATE_JSON}}", json.dumps(review_state, ensure_ascii=False, indent=2).replace("</script", "<\\/script"))
    )

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(out_html, encoding="utf-8")
    threads = {str(n.get("thread")) for n in notes if n.get("thread")}
    jumps = sum(
        (len(n.get("jumpToNotes")) if isinstance(n.get("jumpToNotes"), list) and n.get("jumpToNotes") else (1 if (n.get("jumpToNote") or n.get("jumpTo")) else 0))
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


if __name__ == "__main__":
    main()

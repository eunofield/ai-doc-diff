#!/usr/bin/env python3
"""
AI Doc Diff — Standalone HTML Diff & Margin-Note Review Generator
Supports Markdown (.md), Quarto (.qmd), LaTeX (.tex), and Plain Text (.txt).
Zero third-party dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import difflib
import hashlib
import html
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple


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
# Format-Aware Section Splitting (.md, .qmd, .tex, .txt)
# ---------------------------------------------------------------------------

def detect_format(path_hint: str, explicit: Optional[str]) -> str:
    if explicit and explicit != "auto":
        return explicit.lower()
    ext = Path(path_hint).suffix.lower()
    if ext == ".tex":
        return "tex"
    if ext in {".md", ".qmd", ".markdown"}:
        return "md"
    return "txt"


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
        if not matches:
            return [("sec-1", "全文", text.strip())]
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

    # Plain text: group every ~40 lines or double blank lines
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


def render_md_block(block: str) -> str:
    s = esc(block.strip())
    s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    s = s.replace("\n", "<br>")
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
) -> Tuple[List[Dict[str, object]], Dict[str, object]]:
    """Extract per-line modification timestamps & commit info via git blame (plus mtime for uncommitted edits)."""
    mtime_epoch = int(new_file.stat().st_mtime) if (new_file and new_file.exists()) else int(datetime.now().timestamp())
    worktree_meta = _make_meta(mtime_epoch, "WORKTREE", "工作区未提交", "本地未提交修订（最新工作区）")
    local_fallback = _make_meta(mtime_epoch, "LOCAL", "本地文件", new_file.name if new_file else "本地文件")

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
        del_html = _wrap_tokens_safely(tokenize_rendered(rendered), "del", keep_tags=True)
        del_split = _wrap_tokens_safely(tokenize_rendered(rendered), "del", cls="sp-del", keep_tags=True)
        unified_parts.append(
            f'<div class="mp-block mp-block-del"{mattrs}>'
            '<div class="mp-block-head"><span class="mp-chip mp-chip-del">删除段落</span></div>'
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
        ins_html = _wrap_tokens_safely(tokenize_rendered(rendered), "ins", keep_tags=True)
        ins_split = _wrap_tokens_safely(tokenize_rendered(rendered), "ins", cls="sp-ins", keep_tags=True)
        mattrs = meta_attrs_for(new_blocks[nj])
        unified_parts.append(
            f'<div class="mp-block mp-block-ins"{mattrs}>'
            '<div class="mp-block-head"><span class="mp-chip mp-chip-ins">新增段落</span></div>'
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


def load_git_text(repo: Path, ref: str, rel_file: str) -> str:
    return subprocess.check_output(
        ["git", "-C", str(repo), "show", f"{ref}:{rel_file}"],
        text=True,
    )


def audit_notes_and_rules(
    notes: List[Dict[str, object]],
    rules: List[Dict[str, object]],
    valid_section_ids: set[str],
) -> List[str]:
    """Validate margin notes and reusable rules against review-quality standards."""
    warnings: List[str] = []
    note_by_id: Dict[str, Dict[str, object]] = {}
    seen_reasons: Dict[str, str] = {}

    for idx, note in enumerate(notes):
        nid = str(note.get("id", "")).strip() or f"note#{idx + 1}"
        if nid in note_by_id:
            warnings.append(f"重复旁注 ID: {nid}")
        note_by_id[nid] = note

        sec = str(note.get("section", "")).strip()
        if sec and valid_section_ids and sec not in valid_section_ids:
            warnings.append(f"旁注 {nid} 指向未知章节 section='{sec}'")

        reason = str(note.get("reason", "")).strip()
        if not reason:
            warnings.append(f"旁注 {nid} 缺少修改理由 (reason)")
        elif reason in seen_reasons:
            warnings.append(f"旁注 {nid} 与 {seen_reasons[reason]} 的 reason 文案完全重复")
        else:
            seen_reasons[reason] = nid

        kind = str(note.get("kind", "")).strip().lower()
        prov = str(note.get("provenance", "")).strip()
        if kind in {"del", "ins", "move"} and not prov:
            warnings.append(
                f"旁注 {nid} (kind='{kind}') 未填写 provenance（建议明确标注整段删除、全新撰写或移入/移出来源）"
            )

    for nid, note in note_by_id.items():
        target = str(note.get("jumpToNote", "")).strip()
        if target:
            if target not in note_by_id:
                warnings.append(f"旁注 {nid} 的 jumpToNote='{target}' 不存在")
            else:
                back = str(note_by_id[target].get("jumpToNote", "")).strip()
                if back != nid:
                    warnings.append(
                        f"旁注 {nid} -> {target} 仅为单向跳转（建议在 {target} 中补充 jumpToNote='{nid}' 形成双向核验）"
                    )

    for rule in rules:
        rid = str(rule.get("ruleId", "")).strip()
        if rid == "rule-general-edit":
            warnings.append("检测到兜底规则 rule-general-edit，请替换为具名规则或具体旁注")

    return warnings


def main() -> None:
    parser = argparse.ArgumentParser(
        description="AI Doc Diff — 生成支持旁批核验与干净排版渲染的单文件 HTML 审校面板"
    )
    parser.add_argument("--old", type=Path, help="修改前文件路径（.md / .qmd / .tex / .txt）")
    parser.add_argument("--new", type=Path, help="修改后文件路径")
    parser.add_argument("--repo", type=Path, help="Git 仓库路径（与 --git-range 和 --file 搭配使用）")
    parser.add_argument("--git-range", help="Git 对比区间，如 HEAD~1..HEAD 或 old_sha..new_sha")
    parser.add_argument("--file", dest="git_file", help="Git 仓库内相对文件路径")
    parser.add_argument("--format", choices=["auto", "md", "tex", "txt"], default="auto", help="文档格式（默认按后缀自动识别）")
    parser.add_argument("--notes", type=Path, help="可选：自定义修改旁批 JSON 文件")
    parser.add_argument("--rules", type=Path, help="可选：全局可复用批注规则 JSON 文件")
    parser.add_argument("--strict", action="store_true", help="开启严格旁注质检（存在缺项、重复或断链时退出报错）")
    parser.add_argument("--title", default="", help="页面标题")
    parser.add_argument("--subtitle", default="", help="页面副标题")
    parser.add_argument("--template", type=Path, default=Path(__file__).with_name("template.html"), help="HTML 模板路径")
    parser.add_argument("-o", "--out", type=Path, required=True, help="输出 HTML 文件路径")
    args = parser.parse_args()

    new_ref_for_blame: Optional[str] = None
    if args.old and args.new:
        old_text = args.old.read_text(encoding="utf-8")
        new_text = args.new.read_text(encoding="utf-8")
        file_label = args.new.name
        default_title = f"文档审校 Diff｜{args.old.name} → {args.new.name}"
        default_sub = f"本地文件对照 · {args.old.name} → {args.new.name}"
        fmt = detect_format(str(args.new), args.format)
    elif args.repo and args.git_range and args.git_file:
        if ".." not in args.git_range:
            sys.exit("Error: --git-range 必须采用 old_ref..new_ref 格式")
        old_ref, new_ref = args.git_range.split("..", 1)
        new_ref_for_blame = new_ref
        old_text = load_git_text(args.repo, old_ref, args.git_file)
        new_text = load_git_text(args.repo, new_ref, args.git_file)
        file_label = args.git_file
        default_title = f"Git 审校 Diff｜{Path(args.git_file).name}（{old_ref} → {new_ref}）"
        default_sub = f"{args.git_file} · {old_ref} → {new_ref}"
        fmt = detect_format(args.git_file, args.format)
    else:
        sys.exit("Error: 请提供 (--old 与 --new) 或 (--repo、--git-range 与 --file)")

    title = args.title or default_title
    subtitle = args.subtitle or default_sub
    notes = json.loads(args.notes.read_text(encoding="utf-8")) if args.notes else []
    rules = json.loads(args.rules.read_text(encoding="utf-8")) if args.rules else []

    ref_map: Dict[str, str] = {}
    if fmt == "tex":
        ref_map.update(build_tex_ref_map(old_text))
        ref_map.update(build_tex_ref_map(new_text))

    blame_lines, fallback_meta = build_git_blame_map(
        args.new if (args.old and args.new) else None,
        args.repo,
        args.git_file,
        new_ref_for_blame,
    )
    blame_ctx: Dict[str, object] = {
        "new_text": new_text,
        "blame_lines": blame_lines,
        "fallback": fallback_meta,
    }

    old_secs = split_sections(old_text, fmt)
    new_secs = split_sections(new_text, fmt)
    aligned = align_sections(old_secs, new_secs)
    valid_section_ids = {sid for sid, _, _, _ in aligned}

    audit_warnings = audit_notes_and_rules(notes, rules, valid_section_ids)
    for w in audit_warnings:
        print(f"[audit warning] {w}", file=sys.stderr)
    if args.strict and audit_warnings:
        sys.exit(f"Error: --strict 质检未通过（共 {len(audit_warnings)} 项警告）")

    cards_html = "\n".join(
        build_card(sid, stitle, file_label, ob, nb, fmt, ref_map=ref_map, blame_ctx=blame_ctx)
        for sid, stitle, ob, nb in aligned
    )

    key_hash = hashlib.sha1(f"{title}|{file_label}".encode("utf-8")).hexdigest()[:10]
    storage_key = f"ai_doc_diff_{key_hash}"

    nav_items = "\n".join(
        f'      <li><a href="#{esc(sid)}"><span class="nav-title">{esc(stitle)}</span>'
        f'<span class="badge">{"改" if ob != nb else "同"}</span></a></li>'
        for sid, stitle, ob, nb in aligned
    )
    changed_count = sum(1 for _, _, ob, nb in aligned if ob != nb)

    tpl = args.template.read_text(encoding="utf-8")
    out_html = (
        tpl.replace("{{TITLE}}", esc(title))
        .replace("{{SUBTITLE}}", esc(subtitle))
        .replace("{{FILE_LABEL}}", esc(file_label))
        .replace("{{CHANGED_COUNT}}", str(changed_count))
        .replace("{{TOTAL_COUNT}}", str(len(aligned)))
        .replace("{{NAV_ITEMS}}", nav_items)
        .replace("{{STORAGE_KEY_JSON}}", json.dumps(storage_key, ensure_ascii=False))
        .replace("{{MAIN_CONTENT}}", cards_html)
        .replace("{{MARGIN_NOTES_JSON}}", json.dumps(notes, ensure_ascii=False, indent=2))
        .replace("{{REUSABLE_RULES_JSON}}", json.dumps(rules, ensure_ascii=False, indent=2))
    )

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(out_html, encoding="utf-8")
    threads = {str(n.get("thread")) for n in notes if n.get("thread")}
    jumps = sum(1 for n in notes if n.get("jumpToNote") or n.get("jumpTo"))
    print(
        f"Generated {args.out} ({len(out_html):,} bytes, {len(aligned)} sections, "
        f"{len(notes)} curated notes, {len(threads)} threads, {jumps} jump links)"
    )


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Tokenization, word-level diff, HTML-safe rendered diff, and section card builder."""

from __future__ import annotations

import difflib
import html
import re
from typing import Dict, List, Optional, Tuple

from .figures import build_visual_diff_data_uri
from .git_ops import format_meta_attrs, lookup_block_meta
from .render_md import render_md_block
from .render_tex import _strip_tex_comments, render_tex_block

TOKEN_RE = re.compile(
    r"(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\([^)]+\\\)|\\\[[\s\S]*?\\\]"
    r"|\\[A-Za-z]+\*?|[A-Za-z0-9_\u00c0-\u024f]+(?:['’-][A-Za-z0-9_\u00c0-\u024f]+)*"
    r"|[\u4e00-\u9fff\u3400-\u4dbf]|[^\s\w\u4e00-\u9fff]|\s+|.)"
)

RENDERED_TOKEN_RE = re.compile(
    r'(<div class="mp-math">[\s\S]*?</div>'
    r'|\$\$[\s\S]*?\$\$'
    r'|(?<!\\)\$[^$\n]+?\$'
    r'|<[^>]+>'
    r'|[A-Za-z0-9_\u00c0-\u024f]+(?:[\'’-][A-Za-z0-9_\u00c0-\u024f]+)*'
    r'|[\u4e00-\u9fff\u3400-\u4dbf]'
    r'|[^\s\w\u4e00-\u9fff<>]'
    r'|\s+|.)'
)

_STRUCTURAL_DEL_TAGS = {"tr", "li"}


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


def _tag_name_from_tok(tok: str) -> Tuple[str, bool]:
    m = re.match(r"^<(/?)([A-Za-z0-9]+)\b", tok)
    if not m:
        return "", False
    return m.group(2).lower(), bool(m.group(1))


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


def _add_class_to_open_tag(tok: str, extra_cls: str) -> str:
    if re.search(r'\bclass="', tok):
        return re.sub(r'\bclass="([^"]*)"', rf'class="\1 {extra_cls}"', tok, count=1)
    return tok[:-1] + f' class="{extra_cls}">'


def _wrap_tokens_safely(
    tokens: List[str],
    tag_name: str,
    cls: str = "",
    keep_tags: bool = True,
    preserve_structural_del: bool = False,
) -> str:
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
            elif preserve_structural_del and tag_name == "del":
                tname, is_close = _tag_name_from_tok(tok)
                if tname in {"tr", "td", "th", "li"}:
                    if not is_close and tname == "tr":
                        out.append(_add_class_to_open_tag(tok, "mp-del-row"))
                    elif not is_close and tname == "li":
                        out.append(_add_class_to_open_tag(tok, "mp-del-item"))
                    else:
                        out.append(tok)
        elif tok.startswith('<div class="mp-math">'):
            flush()
            math_inner = tok[len('<div class="mp-math">') : -len("</div>")]
            out.append(f'<div class="mp-math mp-math-{tag_name}">{math_inner}</div>')
        else:
            buf.append(tok)
    flush()
    return "".join(out)


def diff_rendered_html_unified(old_html: str, new_html: str) -> str:
    """Word/math-atomic unified diff over already-rendered HTML (never breaks tags, tables, lists, or MathJax)."""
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
            out.append(_wrap_tokens_safely(a[i1:i2], "del", keep_tags=False, preserve_structural_del=True))
        elif tag == "insert":
            out.append(_wrap_tokens_safely(b[j1:j2], "ins", keep_tags=True))
        elif tag == "replace":
            old_slice = a[i1:i2]
            new_slice = b[j1:j2]
            has_old_struct = any(
                _is_html_tag(t) and _tag_name_from_tok(t)[0] in _STRUCTURAL_DEL_TAGS for t in old_slice
            )
            has_new_struct = any(
                _is_html_tag(t) and _tag_name_from_tok(t)[0] in _STRUCTURAL_DEL_TAGS for t in new_slice
            )
            out.append(
                _wrap_tokens_safely(
                    old_slice,
                    "del",
                    keep_tags=False,
                    preserve_structural_del=has_old_struct or has_new_struct,
                )
            )
            out.append(_wrap_tokens_safely(new_slice, "ins", keep_tags=True))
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
        "<div>修改前（原稿源码）</div>"
        "<div>修改后（新稿源码）</div>"
        "</div>"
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
                f"<summary>展开 {len(unchanged)} 段未改动源码</summary>"
                f'<div class="mp-fold-body">{body}</div>'
                f"</details>"
            )
        elif tag == "delete":
            for b in old_blocks[i1:i2]:
                oh = esc(b).replace("\n", "<br>")
                rows.append(
                    '<div class="sp-row sp-row-del">'
                    f'<div class="sp-cell sp-cell-old"><del class="sp-del">{oh}</del></div>'
                    '<div class="sp-cell sp-cell-empty">— 本段已删除 —</div>'
                    "</div>"
                )
        elif tag == "insert":
            for b in new_blocks[j1:j2]:
                nh = esc(b).replace("\n", "<br>")
                rows.append(
                    '<div class="sp-row sp-row-ins">'
                    '<div class="sp-cell sp-cell-empty">— 原稿无此段 —</div>'
                    f'<div class="sp-cell sp-cell-new"><ins class="sp-ins">{nh}</ins></div>'
                    "</div>"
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
                    "</div>"
                )
            for b in ob[n_pair:]:
                oh = esc(b).replace("\n", "<br>")
                rows.append(
                    '<div class="sp-row sp-row-del">'
                    f'<div class="sp-cell sp-cell-old"><del class="sp-del">{oh}</del></div>'
                    '<div class="sp-cell sp-cell-empty">— 本段已删除 —</div>'
                    "</div>"
                )
            for b in nb[n_pair:]:
                nh = esc(b).replace("\n", "<br>")
                rows.append(
                    '<div class="sp-row sp-row-ins">'
                    '<div class="sp-cell sp-cell-empty">— 原稿无此段 —</div>'
                    f'<div class="sp-cell sp-cell-new"><ins class="sp-ins">{nh}</ins></div>'
                    "</div>"
                )
    return f'<div class="split-source-grid">{"".join(rows)}</div>'


def render_block(
    block: str,
    fmt: str,
    ref_map: Dict[str, str],
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    if fmt == "tex":
        return render_tex_block(block, ref_map, cite_map=cite_map)
    if fmt == "md":
        return render_md_block(block)
    s = esc(block.strip()).replace("\n", "<br>")
    return f"<p>{s}</p>" if s else ""


def _split_md_blocks_preserving_fences(text: str) -> List[str]:
    blocks: List[str] = []
    cur: List[str] = []
    in_fence = False
    fence_char = ""
    fence_len = 0

    def flush() -> None:
        joined = "\n".join(cur).strip()
        if joined:
            blocks.append(joined)
        cur.clear()

    for line in text.splitlines():
        if not in_fence:
            m_open = re.match(r"^\s*(`{3,}|~{3,})", line)
            if m_open:
                flush()
                in_fence = True
                fence_char = m_open.group(1)[0]
                fence_len = len(m_open.group(1))
                cur.append(line)
                continue
            if not line.strip():
                flush()
            else:
                cur.append(line)
        else:
            cur.append(line)
            if re.match(rf"^\s*{re.escape(fence_char)}{{{fence_len},}}\s*$", line):
                in_fence = False
                fence_char = ""
                fence_len = 0
                flush()
    flush()
    return blocks


def split_blocks(text: str, fmt: str) -> List[str]:
    """Split section body into paragraph/environment blocks without splitting inside code fences or LaTeX envs."""
    s = text.strip()
    if not s:
        return []
    if fmt == "md":
        return _split_md_blocks_preserving_fences(s)
    if fmt != "tex":
        return [b.strip() for b in re.split(r"\n\s*\n+", s) if b.strip()]

    env_slots: List[str] = []
    env_re = re.compile(
        r"\\begin\{(table\*?|figure\*?|tikzpicture|pgfpicture|circuitikz|itemize|enumerate|quote|equation\*?|align\*?)\}"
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
        cleaned = _strip_tex_comments(b).strip()
        if cleaned and cleaned not in {"\\newpage", "\\clearpage", "\\begin{abstract}", "\\end{abstract}"}:
            restored.append(b)
    return restored


def _extract_figure_parts(fig_html: str) -> Tuple[Optional[str], str, Optional[str]]:
    """Extract (img_src, alt_text, figcaption_inner_html) from a rendered .mp-fig-visual figure."""
    m_img = re.search(r'<img\b[^>]*\bsrc="([^"]+)"[^>]*>', fig_html)
    src = m_img.group(1) if m_img else None
    alt = ""
    if m_img:
        m_alt = re.search(r'\balt="([^"]*)"', m_img.group(0))
        if m_alt:
            alt = html.unescape(m_alt.group(1))
    m_cap = re.search(r"<figcaption\b[^>]*>([\s\S]*?)</figcaption>", fig_html)
    cap = m_cap.group(1).strip() if m_cap else None
    return src, alt, cap


def _extract_tikz_node_texts(tex_block: str) -> List[str]:
    """Extract readable text labels from TikZ/PGF \\node{...} statements in a LaTeX figure block."""
    if not re.search(r"\\begin\{(?:tikzpicture|pgfpicture|circuitikz)\}", tex_block):
        return []
    cleaned = _strip_tex_comments(tex_block)
    out: List[str] = []
    pos = 0
    n = len(cleaned)
    node_pat = re.compile(r"\\node\b|node\s*(?=\[|\(|\{)")
    while pos < n:
        m = node_pat.search(cleaned, pos)
        if not m:
            break
        i = m.end()
        # Skip optional [...], (...), 'at (...)', 'above/below/...', whitespace until '{' or ';'
        while i < n and cleaned[i] not in "{;":
            ch = cleaned[i]
            if ch == "[":
                depth = 1
                i += 1
                while i < n and depth > 0:
                    if cleaned[i] == "[":
                        depth += 1
                    elif cleaned[i] == "]":
                        depth -= 1
                    i += 1
            elif ch == "(":
                depth = 1
                i += 1
                while i < n and depth > 0:
                    if cleaned[i] == "(":
                        depth += 1
                    elif cleaned[i] == ")":
                        depth -= 1
                    i += 1
            else:
                i += 1
        if i >= n or cleaned[i] != "{":
            pos = i + 1
            continue
        depth = 1
        start = i + 1
        i += 1
        while i < n and depth > 0:
            if cleaned[i] == "\\" and i + 1 < n:
                i += 2
                continue
            if cleaned[i] == "{":
                depth += 1
            elif cleaned[i] == "}":
                depth -= 1
            i += 1
        raw_inner = cleaned[start : i - 1]
        pos = i
        # Clean common TeX formatting inside TikZ node labels
        txt = re.sub(r"\\\\(?:\[[^\]]*\])?", " ", raw_inner)
        txt = re.sub(r"\\(?:textbf|textit|emph|textrm|textsf|texttt|text)\{([^{}]*)\}", r"\1", txt)
        txt = re.sub(r"\\textcolor\{[^{}]*\}\{([^{}]*)\}", r"\1", txt)
        txt = re.sub(r"\\(?:color|fontsize)\{[^{}]*\}(?:\{[^{}]*\})?", "", txt)
        txt = re.sub(
            r"\\(?:footnotesize|scriptsize|tiny|small|normalsize|large|Large|bfseries|itshape|centering|raggedright|selectfont|strut)\b",
            "",
            txt,
        )
        txt = re.sub(r"\s+", " ", txt).strip()
        if txt:
            out.append(txt)
    return out


def _build_figure_diff_widget(
    old_r: str,
    new_r: str,
    old_raw: str,
    new_raw: str,
    fmt: str,
    mattrs: str,
) -> str:
    """Build multi-mode visual figure diff widget (highlight / side-by-side / swipe + caption & TikZ text diff)."""
    old_src, old_alt, old_cap = _extract_figure_parts(old_r)
    new_src, new_alt, new_cap = _extract_figure_parts(new_r)

    if not old_src or not new_src:
        return (
            f'<div class="mp-block mp-block-mod"{mattrs}>'
            '<div class="mp-block-head"><span class="mp-chip">插图改动对照</span></div>'
            '<div class="mp-fig-diff-grid">'
            f'<div class="mp-fig-diff-col"><div class="mp-fig-diff-badge is-old">修改前</div>{old_r}</div>'
            f'<div class="mp-fig-diff-col"><div class="mp-fig-diff-badge is-new">修改后</div>{new_r}</div>'
            "</div></div>"
        )

    diff_src = build_visual_diff_data_uri(old_src, new_src)
    default_mode = "highlight" if diff_src else "side"
    alt_esc = esc(new_alt or old_alt or "插图")

    tabs: List[str] = []
    panes: List[str] = []

    if diff_src:
        tabs.append('<button type="button" class="mp-fig-tab is-active" data-fig-mode="highlight">差异高亮</button>')
        panes.append(
            '<div class="mp-fig-pane is-active" data-fig-pane="highlight">'
            f'<div class="mp-fig-frame"><img class="mp-fig-img-hi" src="{diff_src}" alt="{alt_esc}（差异高亮）"></div>'
            '<div class="mp-fig-diff-legend">浅色区域为未改动背景，琥珀色高亮标出图像改动位置</div>'
            "</div>"
        )

    side_active = " is-active" if default_mode == "side" else ""
    tabs.append(f'<button type="button" class="mp-fig-tab{side_active}" data-fig-mode="side">并排对照</button>')
    panes.append(
        f'<div class="mp-fig-pane{side_active}" data-fig-pane="side">'
        '<div class="mp-fig-diff-grid">'
        '<div class="mp-fig-diff-col">'
        '<div class="mp-fig-diff-badge is-old">修改前</div>'
        f'<div class="mp-fig-frame"><img class="mp-fig-img-old" src="{old_src}" alt="{alt_esc}（修改前）"></div>'
        "</div>"
        '<div class="mp-fig-diff-col">'
        '<div class="mp-fig-diff-badge is-new">修改后</div>'
        f'<div class="mp-fig-frame"><img class="mp-fig-img-new" src="{new_src}" alt="{alt_esc}（修改后）"></div>'
        "</div>"
        "</div></div>"
    )

    tabs.append('<button type="button" class="mp-fig-tab" data-fig-mode="swipe">滑动对比</button>')
    panes.append(
        '<div class="mp-fig-pane" data-fig-pane="swipe">'
        '<div class="mp-fig-swipe" style="--swipe: 50%;">'
        '<span class="mp-fig-swipe-tag is-old">修改前</span>'
        '<span class="mp-fig-swipe-tag is-new">修改后</span>'
        '<div class="mp-fig-swipe-stage">'
        f'<img class="mp-fig-swipe-base" src="{new_src}" alt="{alt_esc}（修改后）">'
        f'<div class="mp-fig-swipe-overlay"><img src="{old_src}" alt="{alt_esc}（修改前）"></div>'
        '<div class="mp-fig-swipe-line"><span class="mp-fig-swipe-handle">↔</span></div>'
        '<input type="range" class="mp-fig-swipe-range" min="0" max="100" value="50" aria-label="拖动对比修改前后">'
        "</div></div></div>"
    )

    cap_html = ""
    if old_cap or new_cap:
        cap_diff = diff_rendered_html_unified(old_cap or "", new_cap or "")
        cap_html = f'<figcaption class="mp-fig-diff-caption">{cap_diff}</figcaption>'

    tikz_diff_html = ""
    if fmt == "tex":
        old_nodes = "\n".join(_extract_tikz_node_texts(old_raw))
        new_nodes = "\n".join(_extract_tikz_node_texts(new_raw))
        if old_nodes != new_nodes and (old_nodes or new_nodes):
            nodes_diff = build_word_diff(old_nodes, new_nodes)
            tikz_diff_html = (
                '<details class="mp-fig-text-diff">'
                "<summary>查看图内文字变动</summary>"
                f'<div class="mp-fig-text-diff-body">{nodes_diff}</div>'
                "</details>"
            )

    return (
        f'<div class="mp-block mp-block-mod"{mattrs}>'
        '<div class="mp-block-head"><span class="mp-chip">插图改动对照</span></div>'
        f'<div class="mp-fig-diff-widget" data-mode="{default_mode}">'
        '<div class="mp-fig-diff-bar">'
        f'<div class="mp-fig-seg" role="tablist" aria-label="插图对照模式">{"".join(tabs)}</div>'
        '<button type="button" class="mp-fig-zoom-btn" title="点击放大查看">点击放大</button>'
        "</div>"
        f'{"".join(panes)}'
        f"{cap_html}"
        f"{tikz_diff_html}"
        "</div></div>"
    )


def render_targeted_preview(
    old_body: str,
    new_body: str,
    fmt: str,
    ref_map: Optional[Dict[str, str]] = None,
    blame_ctx: Optional[Dict[str, object]] = None,
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    rmap = ref_map or {}
    b_new_text = str(blame_ctx["new_text"]) if blame_ctx else ""
    b_lines: List[Dict[str, object]] = blame_ctx["blame_lines"] if blame_ctx else []  # type: ignore[assignment]
    b_fallback: Optional[Dict[str, object]] = blame_ctx["fallback"] if blame_ctx else None  # type: ignore[assignment]
    committed_lines = [m for m in b_lines if m.get("sha") not in {"WORKTREE", "LOCAL"}]
    b_latest_committed: Optional[Dict[str, object]] = (
        max(committed_lines, key=lambda m: int(m["epoch"])) if committed_lines else b_fallback
    )

    search_cursor = [0]

    def meta_attrs_for(new_block: Optional[str]) -> str:
        if not b_fallback:
            return ""
        if new_block is None:
            return format_meta_attrs(b_latest_committed or b_fallback)
        meta = lookup_block_meta(new_block, b_new_text, b_lines, b_fallback, start_pos=search_cursor[0])
        found_at = b_new_text.find(new_block, search_cursor[0])
        if found_at != -1:
            search_cursor[0] = found_at + len(new_block)
        return format_meta_attrs(meta)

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
        "<div>修改前（完整原段）</div>"
        "<div>修改后（完整新段）</div>"
        "</div>"
    ]

    opcodes = sm.get_opcodes()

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
                old_rendered_cache[oi] = render_block(old_blocks[oi], fmt, rmap, cite_map=cite_map)
        if tag in ("insert", "replace"):
            for nj in range(j1, j2):
                unmatched_new.append(nj)
                new_rendered_cache[nj] = render_block(new_blocks[nj], fmt, rmap, cite_map=cite_map)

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
            "</div>"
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
            "</div>"
        )

    def _emit_matched(oi: int, nj: int) -> None:
        old_r = old_rendered_cache[oi]
        new_r = new_rendered_cache[nj]
        mattrs = meta_attrs_for(new_blocks[nj])
        if old_r == new_r:
            unified_parts.append(f'<div class="mp-block mp-block-move-exact"{mattrs}>{new_r}</div>')
            split_parts.append(
                f'<div class="mp-split-row mp-split-row-move-exact"{mattrs}>'
                f'<div class="mp-split-cell mp-split-old">{old_r}</div>'
                f'<div class="mp-split-cell mp-split-new">{new_r}</div>'
                "</div>"
            )
            return
        if 'class="mp-fig-visual"' in old_r or 'class="mp-fig-visual"' in new_r:
            unified_parts.append(
                _build_figure_diff_widget(
                    old_r, new_r, old_blocks[oi], new_blocks[nj], fmt, mattrs
                )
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
            "</div>"
        )

    for tag, i1, i2, j1, j2 in opcodes:
        if tag == "equal":
            unchanged = new_blocks[j1:j2]
            if not unchanged:
                continue
            body = "".join(render_block(b, fmt, rmap, cite_map=cite_map) for b in unchanged)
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
        + '<div class="mp-unified">' + "".join(unified_parts) + "</div>"
        + '<div class="mp-split">' + "".join(split_parts) + "</div>"
    )


def build_card(
    sec_id: str,
    title: str,
    file_label: str,
    old_body: str,
    new_body: str,
    fmt: str,
    ref_map: Optional[Dict[str, str]] = None,
    blame_ctx: Optional[Dict[str, object]] = None,
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    changed = old_body != new_body
    pill = '<span class="pill">有改动</span>' if changed else '<span class="pill pill-same">无改动</span>'
    badge = f"{title}（原 {len(old_body.splitlines())} 行 → 现 {len(new_body.splitlines())} 行）"
    compact_html = build_word_diff(old_body, new_body, compact=True)
    full_html = build_word_diff(old_body, new_body, compact=False)
    split_source_html = build_source_split_html(old_body, new_body)
    preview_html = render_targeted_preview(old_body, new_body, fmt, ref_map=ref_map, blame_ctx=blame_ctx, cite_map=cite_map)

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

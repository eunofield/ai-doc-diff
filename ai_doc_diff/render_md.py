#!/usr/bin/env python3
"""Markdown block and inline renderer with fenced code block and math protection."""

from __future__ import annotations

import html
import re
from typing import List

from .figures import _embed_image_file_to_data_uri
from .parsers import strip_md_heading_attrs


def _esc(text: str) -> str:
    return html.escape(text, quote=True)


def _render_md_inline(text: str) -> str:
    """Render inline Markdown (**bold**, *italic*, `code`) safely without breaking $...$ math."""
    slots: List[str] = []

    def stash(m: re.Match) -> str:
        idx = len(slots)
        slots.append(m.group(0))
        return f"@@MDINLINE_{idx}@@"

    s = re.sub(r"(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\([^)]+\\\)|`[^`]+`)", stash, text)
    # Strip Pandoc/Quarto empty-span anchors such as []{#sec-anchor}
    s = re.sub(r"\[\]\{[^{}]+\}", "", s)
    s = _esc(s)
    s = re.sub(r"\*\*\*([^*]+)\*\*\*", r"<strong><em>\1</em></strong>", s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", s)

    def restore(m: re.Match) -> str:
        tok = slots[int(m.group(1))]
        if tok.startswith("`") and tok.endswith("`") and len(tok) >= 2:
            return f"<code>{_esc(tok[1:-1])}</code>"
        return _esc(tok)

    return re.sub(r"@@MDINLINE_(\d+)@@", restore, s)


def _split_pipe_row(line: str) -> List[str]:
    stripped = line.strip()
    if stripped.startswith("|"):
        stripped = stripped[1:]
    if stripped.endswith("|"):
        stripped = stripped[:-1]
    cells = re.split(r"(?<!\\)\|", stripped)
    return [c.replace("\\|", "|").strip() for c in cells]


def _render_fenced_code_block(raw: str) -> str | None:
    lines = raw.splitlines()
    if len(lines) < 2:
        return None
    m_open = re.match(r"^(`{3,}|~{3,})([^\n]*)$", lines[0])
    if not m_open:
        return None
    fence_char = m_open.group(1)[0]
    fence_len = len(m_open.group(1))
    lang = m_open.group(2).strip().split()[0] if m_open.group(2).strip() else ""
    close_re = re.compile(rf"^{re.escape(fence_char)}{{{fence_len},}}\s*$")
    if not close_re.match(lines[-1]):
        return None
    code_body = "\n".join(lines[1:-1])
    lang_attr = f' data-lang="{_esc(lang)}"' if lang else ""
    return f'<pre class="mp-code"><code{lang_attr}>{_esc(code_body)}</code></pre>'


def render_md_block(block: str) -> str:
    raw = block.strip()
    if not raw:
        return ""

    # Fenced code block (``` or ~~~)
    fenced_html = _render_fenced_code_block(raw)
    if fenced_html is not None:
        return fenced_html

    # Standalone image: ![alt](path "optional title"){#optional-quarto-attrs}
    m_img = re.match(r'^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)(?:\s*\{[^{}]*\})?$', raw)
    if m_img and "\n" not in raw:
        alt_txt = m_img.group(1).strip()
        img_path = m_img.group(2).strip()
        data_uri = _embed_image_file_to_data_uri(img_path)
        if data_uri:
            figcap = f"<figcaption>{_esc(alt_txt)}</figcaption>" if alt_txt else ""
            return f'<figure class="mp-fig-visual"><img src="{data_uri}" alt="{_esc(alt_txt or img_path)}">{figcap}</figure>'

    # Sub-headings (### / ####) with optional Pandoc/Quarto {#id .class} attributes
    m_h = re.match(r"^(#{3,6})\s+(.+)$", raw)
    if m_h and "\n" not in raw:
        lvl = len(m_h.group(1))
        cls = "preview-h3" if lvl == 3 else "preview-h4"
        tag = "h3" if lvl == 3 else "h4"
        clean_heading = strip_md_heading_attrs(m_h.group(2))
        return f'<{tag} class="{cls}">{_render_md_inline(clean_heading)}</{tag}>'

    lines = raw.splitlines()

    # Blockquote
    if all(ln.lstrip().startswith(">") for ln in lines):
        inner_lines = [re.sub(r"^\s*>\s?", "", ln) for ln in lines]
        inner_html = "<br>".join(_render_md_inline(ln) for ln in inner_lines)
        return f'<blockquote class="mp-quote">{inner_html}</blockquote>'

    # Unordered list
    if all(re.match(r"^\s*[-*+]\s+", ln) for ln in lines):
        items = [re.sub(r"^\s*[-*+]\s+", "", ln) for ln in lines]
        lis = "".join(f"<li>{_render_md_inline(it)}</li>" for it in items)
        return f'<ul class="preview-list">{lis}</ul>'

    # Ordered list
    if all(re.match(r"^\s*\d+\.\s+", ln) for ln in lines):
        items = [re.sub(r"^\s*\d+\.\s+", "", ln) for ln in lines]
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

    s = "<br>".join(_render_md_inline(ln) for ln in lines)
    return f"<p>{s}</p>" if s else ""

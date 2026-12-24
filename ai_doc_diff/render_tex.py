#!/usr/bin/env python3
"""LaTeX-to-HTML renderer (balanced braces, refs, cites, lists, tables, figures, math)."""

from __future__ import annotations

import html
import re
from typing import Callable, Dict, List, Optional, Tuple

from .figures import _compile_tex_graphic_to_data_uri, _embed_image_file_to_data_uri


def _esc(text: str) -> str:
    return html.escape(text, quote=True)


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


def _format_single_cite_key(
    key: str,
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> Tuple[str, str]:
    """Resolve BibTeX key via cite_map when available, else parse key heuristically -> (Author, Year)."""
    k = key.strip()
    if cite_map and k in cite_map:
        return cite_map[k]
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


def _format_citation(
    cmd: str,
    opts: List[str],
    keys_raw: str,
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    keys = [k.strip() for k in keys_raw.split(",") if k.strip()]
    pairs = [_format_single_cite_key(k, cite_map) for k in keys]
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
    else:
        parts = [f"{a}, {y}" if y else a for a, y in pairs]
        txt = "; ".join(parts)
        if post:
            txt = f"{txt}, {post}"
    return f'<span class="cite">{_esc(txt)}</span>'


def _strip_tex_comments(text: str) -> str:
    """Strip unescaped % comments while preserving escaped \\% and even-backslash \\\\ % comments."""
    lines = []
    for line in text.splitlines():
        if line.lstrip().startswith("%"):
            continue
        line = re.sub(r"(?<!\\)((?:\\\\)*)%.*$", r"\1", line)
        lines.append(line)
    return "\n".join(lines)


def _protect_tex_math(text: str) -> Tuple[str, List[Tuple[str, str]]]:
    """Replace display & inline math with placeholders so prose converters never corrupt math."""
    slots: List[Tuple[str, str]] = []

    def add_slot(kind: str, raw_math: str) -> str:
        idx = len(slots)
        slots.append((kind, raw_math))
        return f"@@TEXMATH_{kind}_{idx}@@"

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
    text = re.sub(r"\\\[([\s\S]*?)\\\]", lambda m: add_slot("D", m.group(1).strip()), text)
    text = re.sub(r"\$\$([\s\S]*?)\$\$", lambda m: add_slot("D", m.group(1).strip()), text)
    text = re.sub(r"\\\(([\s\S]*?)\\\)", lambda m: add_slot("I", m.group(1)), text)
    text = re.sub(r"(?<!\\)\$([^$\n]+?)(?<!\\)\$", lambda m: add_slot("I", m.group(1)), text)
    return text, slots


def _restore_tex_math(html_text: str, slots: List[Tuple[str, str]]) -> str:
    def _repl(m: re.Match) -> str:
        kind = m.group(1)
        idx = int(m.group(2))
        _, raw = slots[idx]
        safe = raw.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        if kind == "D":
            return f'<div class="mp-math">$${safe}$$</div>'
        return f"${safe}$"

    return re.sub(r"@@TEXMATH_([DI])_(\d+)@@", _repl, html_text)


def render_tex_inline(
    text: str,
    ref_map: Dict[str, str],
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    """Convert inline LaTeX prose (with math and \\texttt protected) into clean HTML."""
    text = _strip_tex_comments(text)
    text, math_slots = _protect_tex_math(text)

    # Remove pure layout directives
    text = re.sub(r"\\setlength\{[^}]*\}\{[^}]*\}", "", text)
    text = re.sub(r"\\(?:newpage|clearpage|noindent|centering|medskip|smallskip|bigskip|tableofcontents)\b", "", text)
    text = re.sub(r"\\addlinespace(?:\[[^\]]*\])?", "", text)
    text = re.sub(r"\\(?:vspace|hspace|bibliographystyle|bibliography|thispagestyle|pagestyle)\*?\{[^}]*\}", "", text)
    text = re.sub(r"\\label\{[^}]*\}", "", text)

    # Escape raw HTML characters in prose BEFORE inserting our HTML tags
    text = _esc(text)

    # Protect \texttt{...} so typography replacements (e.g. ~, --, ---, \_) never mangle code literals
    code_slots: List[str] = []

    def _stash_code(_c: str, _o: List[str], inner: str) -> str:
        idx = len(code_slots)
        code_slots.append(inner.replace("\\_", "_").replace("\\%", "%"))
        return f"@@TEXCODE_{idx}@@"

    text = _replace_cmd_balanced(text, ("texttt",), _stash_code)

    # Resolve citations
    text = _replace_cmd_balanced(
        text,
        ("citet", "citep", "citealt", "citealp", "cite"),
        lambda cmd, opts, inner: _format_citation(cmd, opts, html.unescape(inner), cite_map=cite_map),
    )

    # Resolve \ref and \eqref
    text = _replace_cmd_balanced(
        text,
        ("ref",),
        lambda _c, _o, inner: _esc(ref_map.get(html.unescape(inner).strip(), html.unescape(inner).strip())),
    )
    text = _replace_cmd_balanced(
        text,
        ("eqref",),
        lambda _c, _o, inner: f"({_esc(ref_map.get(html.unescape(inner).strip(), html.unescape(inner).strip()))})",
    )

    # Helper to recursively convert nested inline commands (bold inside footnote, etc.)
    def _nested(inner: str) -> str:
        inner = _replace_cmd_balanced(inner, ("textbf", "mathbf"), lambda _c, _o, x: f"<strong>{_nested(x)}</strong>")
        inner = _replace_cmd_balanced(inner, ("emph", "textit"), lambda _c, _o, x: f"<em>{_nested(x)}</em>")
        inner = _replace_cmd_balanced(inner, ("texttt",), _stash_code)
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
    text = re.sub(r"\\[,;! ]", " ", text)
    text = re.sub(r"\\\\(?:\[[^\]]*\])?", "<br>", text)
    text = re.sub(r"[ \t]{2,}", " ", text)

    # Restore \texttt slots after prose typography cleanup
    text = re.sub(r"@@TEXCODE_(\d+)@@", lambda m: f"<code>{code_slots[int(m.group(1))]}</code>", text)
    return _restore_tex_math(text, math_slots).strip()


def _build_tex_colgroup(colspec: str) -> str:
    """Parse LaTeX p{...}/m{...}/b{...} fractional widths into an HTML <colgroup>."""
    widths: List[float] = []
    for m in re.finditer(r"[pmb]\{\s*([0-9]*\.?[0-9]+)\s*\\(?:text|line|column)width\s*\}", colspec):
        val = float(m.group(1))
        if val > 0:
            widths.append(val)
    if len(widths) < 2:
        return ""
    total = sum(widths)
    if total <= 0:
        return ""
    cols = "".join(f'<col style="width:{w / total * 100:.1f}%">' for w in widths)
    return f"<colgroup>{cols}</colgroup>"


def _render_tex_table(
    table_body: str,
    ref_map: Dict[str, str],
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    """Convert a LaTeX table/tabular environment into a clean HTML table."""
    cap_html = ""
    m_cap = re.search(r"\\caption\{", table_body)
    if m_cap:
        cap_inner, _ = _extract_braced(table_body, m_cap.end() - 1)
        m_lbl = re.search(r"\\label\{([^}]+)\}", table_body)
        tab_num = ref_map.get(m_lbl.group(1).strip(), "") if m_lbl else ""
        prefix = f"表 {tab_num}：" if tab_num else "表："
        cap_html = f"<caption>{prefix}{render_tex_inline(cap_inner, ref_map, cite_map=cite_map)}</caption>"

    m_tab = re.search(r"\\begin\{tabular\*?\}(?:\{[^}]*\})?\{", table_body)
    if not m_tab:
        if re.search(r"\\begin\{(?:tikzpicture|pgfpicture|circuitikz)\}", table_body):
            data_uri = _compile_tex_graphic_to_data_uri(table_body, _replace_cmd_balanced)
            if data_uri:
                cap_clean = re.sub(r"^<caption>|</caption>$", "", cap_html)
                figcap = f"<figcaption>{cap_clean}</figcaption>" if cap_clean else ""
                return f'<figure class="mp-fig-visual"><img src="{data_uri}" alt="矢量表格插图">{figcap}</figure>'
        return f'<div class="mp-fig-note">📊 {cap_html or "表格环境"}</div>'
    colspec, colspec_end = _extract_braced(table_body, m_tab.end() - 1)
    colgroup_html = _build_tex_colgroup(colspec)
    m_end = re.search(r"\\end\{tabular\*?\}", table_body[colspec_end:])
    if not m_end:
        return f'<div class="mp-fig-note">📊 {cap_html or "表格环境"}</div>'
    inner = _strip_tex_comments(table_body[colspec_end : colspec_end + m_end.start()])
    inner = re.sub(
        r"\\(?:toprule|midrule|bottomrule|hline|cline\{[^}]*\}|cmidrule(?:\([^)]*\))?\{[^}]*\}"
        r"|addlinespace(?:\[[^\]]*\])?|specialrule\{[^}]*\}\{[^}]*\}\{[^}]*\}"
        r"|(?:rowcolor|cellcolor|arrayrulecolor)(?:\[[^\]]*\])?\{[^}]*\}"
        r"|definecolor\{[^}]*\}\{[^}]*\}\{[^}]*\}"
        r"|(?:setlength|renewcommand)\{[^}]*\}\{[^}]*\})",
        "",
        inner,
    )

    raw_rows = [r.strip() for r in re.split(r"\\\\(?:\[[^\]]*\])?", inner) if r.strip()]
    if not raw_rows:
        return f'<div class="mp-fig-note">📊 {cap_html or "表格环境"}</div>'

    html_rows: List[str] = []
    for r_idx, row in enumerate(raw_rows):
        cells = re.split(r"(?<!\\)&", row)
        tag = "th" if r_idx == 0 else "td"
        tds = "".join(f"<{tag}>{render_tex_inline(c.strip(), ref_map, cite_map=cite_map)}</{tag}>" for c in cells)
        html_rows.append(f"<tr>{tds}</tr>")

    thead = f"<thead>{html_rows[0]}</thead>"
    tbody = f"<tbody>{''.join(html_rows[1:])}</tbody>" if len(html_rows) > 1 else ""
    tbl_cls = "preview-table preview-table-fixed" if colgroup_html else "preview-table"
    return f'<div class="table-wrap"><table class="{tbl_cls}">{colgroup_html}{cap_html}{thead}{tbody}</table></div>'


def _render_tex_figure(
    fig_body: str,
    ref_map: Dict[str, str],
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    cap_txt = ""
    m_cap = re.search(r"\\caption\{", fig_body)
    if m_cap:
        cap_inner, _ = _extract_braced(fig_body, m_cap.end() - 1)
        cap_txt = render_tex_inline(cap_inner, ref_map, cite_map=cite_map)
    m_lbl = re.search(r"\\label\{([^}]+)\}", fig_body)
    fig_num = ref_map.get(m_lbl.group(1).strip(), "") if m_lbl else ""
    label = f"图 {fig_num}" if fig_num else "插图"

    data_uri: Optional[str] = None
    m_inc = re.search(r"\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}", fig_body)
    if m_inc:
        data_uri = _embed_image_file_to_data_uri(m_inc.group(1))
    elif re.search(r"\\begin\{(?:tikzpicture|pgfpicture|circuitikz)\}", fig_body):
        data_uri = _compile_tex_graphic_to_data_uri(fig_body, _replace_cmd_balanced)

    if data_uri:
        figcap = (
            f"<figcaption><strong>{label}：</strong>{cap_txt}</figcaption>"
            if cap_txt
            else f"<figcaption><strong>{label}</strong></figcaption>"
        )
        return f'<figure class="mp-fig-visual"><img src="{data_uri}" alt="{_esc(label)}">{figcap}</figure>'

    if cap_txt:
        return f'<div class="mp-fig-note"><strong>{label}：</strong>{cap_txt}<span class="mp-fig-hint">（矢量插图见正式编译 PDF）</span></div>'
    return f'<div class="mp-fig-note"><strong>{label}</strong><span class="mp-fig-hint">（矢量插图见正式编译 PDF）</span></div>'


def _render_tex_list(
    env: str,
    list_body: str,
    ref_map: Dict[str, str],
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    body = _strip_tex_comments(list_body)
    body = re.sub(r"^\s*\[[^\]]*\]", "", body)
    body = re.sub(r"\\setlength\{[^}]*\}\{[^}]*\}", "", body)
    items = re.split(r"\\item(?:\[[^\]]*\])?\s*", body)
    tag = "ol" if env == "enumerate" else "ul"
    lis = [f"<li>{render_tex_inline(it.strip(), ref_map, cite_map=cite_map)}</li>" for it in items if it.strip()]
    return f'<{tag} class="preview-list">{"".join(lis)}</{tag}>'


def render_tex_block(
    block: str,
    ref_map: Dict[str, str],
    cite_map: Optional[Dict[str, Tuple[str, str]]] = None,
) -> str:
    """Render a full LaTeX block (paragraph, list, table, figure, quote, or equation) to HTML."""
    s = block.strip()
    s = re.sub(r"^\\begin\{abstract\}\s*", "", s)
    s = re.sub(r"\s*\\end\{abstract\}$", "", s)
    s = s.strip()
    if not s:
        return ""

    m_tab = re.fullmatch(r"\\begin\{table\*?\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{table\*?\}", s)
    if m_tab:
        return _render_tex_table(m_tab.group(1), ref_map, cite_map=cite_map)

    m_fig = re.fullmatch(
        r"\\begin\{(figure\*?|tikzpicture|pgfpicture|circuitikz)\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{\1\}",
        s,
    )
    if m_fig:
        env_name = m_fig.group(1)
        if env_name in {"tikzpicture", "pgfpicture", "circuitikz"}:
            return _render_tex_figure(s, ref_map, cite_map=cite_map)
        return _render_tex_figure(m_fig.group(2), ref_map, cite_map=cite_map)

    m_quote = re.fullmatch(r"\\begin\{quote\}([\s\S]*?)\\end\{quote\}", s)
    if m_quote:
        return f'<blockquote class="mp-quote">{render_tex_inline(m_quote.group(1), ref_map, cite_map=cite_map)}</blockquote>'

    list_re = re.compile(r"\\begin\{(itemize|enumerate)\}([\s\S]*?)\\end\{\1\}")
    if list_re.search(s):
        parts: List[str] = []
        pos = 0
        for m in list_re.finditer(s):
            before = s[pos : m.start()].strip()
            if before:
                parts.append(f"<p>{render_tex_inline(before, ref_map, cite_map=cite_map)}</p>")
            parts.append(_render_tex_list(m.group(1), m.group(2), ref_map, cite_map=cite_map))
            pos = m.end()
        after = s[pos:].strip()
        if after:
            parts.append(f"<p>{render_tex_inline(after, ref_map, cite_map=cite_map)}</p>")
        return "".join(parts)

    rendered = render_tex_inline(s, ref_map, cite_map=cite_map)
    if not rendered:
        return ""
    if rendered.startswith(("<h3 ", "<h4 ", "<div ", "<ul ", "<ol ", "<blockquote ")):
        return rendered
    return f"<p>{rendered}</p>"

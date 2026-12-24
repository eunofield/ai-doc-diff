#!/usr/bin/env python3
"""BibTeX parser and LaTeX bibliography section builder for ai-doc-diff."""

from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

from .render_tex import _extract_braced, _strip_tex_comments

_CITE_CMDS = (
    "citep",
    "citet",
    "citealt",
    "citealp",
    "citeauthor",
    "citeyearpar",
    "citeyear",
    "autocite",
    "parencite",
    "textcite",
    "footcite",
    "fullcite",
    "nocite",
    "cite",
)

_CITE_CMD_RE = re.compile(
    r"\\(" + "|".join(_CITE_CMDS) + r")\*?(?![A-Za-z])"
)

_BIB_CMD_RE = re.compile(r"\\(?:bibliography|addbibresource)(?:\[[^\]]*\])?\{([^}]+)\}")
_REFNAME_RE = re.compile(r"\\renewcommand\*?\{\\(?:refname|bibname)\}\{")
_CJK_RE = re.compile(r"[\u4e00-\u9fff]")

_ACCENT_MAP: Dict[Tuple[str, str], str] = {
    ("'", "a"): "á", ("'", "e"): "é", ("'", "i"): "í", ("'", "o"): "ó", ("'", "u"): "ú", ("'", "y"): "ý",
    ("'", "A"): "Á", ("'", "E"): "É", ("'", "I"): "Í", ("'", "O"): "Ó", ("'", "U"): "Ú", ("'", "Y"): "Ý",
    ("'", "c"): "ć", ("'", "n"): "ń", ("'", "s"): "ś", ("'", "z"): "ź",
    ('"', "a"): "ä", ('"', "e"): "ë", ('"', "i"): "ï", ('"', "o"): "ö", ('"', "u"): "ü", ('"', "y"): "ÿ",
    ('"', "A"): "Ä", ('"', "E"): "Ë", ('"', "I"): "Ï", ('"', "O"): "Ö", ('"', "U"): "Ü",
    ("`", "a"): "à", ("`", "e"): "è", ("`", "i"): "ì", ("`", "o"): "ò", ("`", "u"): "ù",
    ("`", "A"): "À", ("`", "E"): "È", ("`", "I"): "Ì", ("`", "O"): "Ò", ("`", "U"): "Ù",
    ("^", "a"): "â", ("^", "e"): "ê", ("^", "i"): "î", ("^", "o"): "ô", ("^", "u"): "û",
    ("^", "A"): "Â", ("^", "E"): "Ê", ("^", "I"): "Î", ("^", "O"): "Ô", ("^", "U"): "Û",
    ("~", "a"): "ã", ("~", "n"): "ñ", ("~", "o"): "õ", ("~", "A"): "Ã", ("~", "N"): "Ñ", ("~", "O"): "Õ",
    ("c", "c"): "ç", ("c", "C"): "Ç", ("v", "s"): "š", ("v", "S"): "Š", ("v", "c"): "č", ("v", "z"): "ž",
}


def extract_bib_files(tex_text: str) -> List[str]:
    """Extract referenced .bib filenames from \\bibliography{...} or \\addbibresource{...}."""
    cleaned = _strip_tex_comments(tex_text)
    found: List[str] = []
    seen: set[str] = set()
    for m in _BIB_CMD_RE.finditer(cleaned):
        for raw_item in m.group(1).split(","):
            name = raw_item.strip()
            if not name:
                continue
            if not name.lower().endswith(".bib"):
                name = f"{name}.bib"
            if name not in seen:
                seen.add(name)
                found.append(name)
    return found


def detect_bib_heading(tex_text: str) -> str:
    """Detect bibliography heading from \\renewcommand{\\refname}{...} or CJK heuristics."""
    cleaned = _strip_tex_comments(tex_text)
    m = _REFNAME_RE.search(cleaned)
    if m:
        inner, _ = _extract_braced(cleaned, m.end() - 1)
        heading = inner.strip()
        if heading:
            return heading
    return "参考文献" if _CJK_RE.search(cleaned) else "References"


def extract_cited_keys(tex_text: str) -> List[str]:
    """Extract unique citation keys in order of appearance; returns ['*'] if \\nocite{*} is present."""
    cleaned = _strip_tex_comments(tex_text)
    keys: List[str] = []
    seen: set[str] = set()
    pos = 0
    n = len(cleaned)
    while pos < n:
        m = _CITE_CMD_RE.search(cleaned, pos)
        if not m:
            break
        cmd = m.group(1)
        cur = m.end()
        for _ in range(2):
            while cur < n and cleaned[cur] in " \t":
                cur += 1
            if cur < n and cleaned[cur] == "[":
                end_opt = cleaned.find("]", cur + 1)
                if end_opt != -1:
                    cur = end_opt + 1
                    continue
            break
        while cur < n and cleaned[cur] in " \t":
            cur += 1
        if cur < n and cleaned[cur] == "{":
            inner, next_pos = _extract_braced(cleaned, cur)
            for raw_k in inner.split(","):
                k = raw_k.strip()
                if not k:
                    continue
                if cmd == "nocite" and k == "*":
                    return ["*"]
                if k not in seen:
                    seen.add(k)
                    keys.append(k)
            pos = next_pos
        else:
            pos = m.end()
    return keys


def _clean_bib_val(val: str) -> str:
    """Decode common LaTeX accents/escapes and strip protective BibTeX braces."""
    s = str(val or "").strip()
    if not s:
        return ""
    s = s.replace("{\\ss}", "ß").replace("\\ss ", "ß")
    s = s.replace("{\\o}", "ø").replace("{\\O}", "Ø")
    s = s.replace("{\\l}", "ł").replace("{\\L}", "Ł")

    def _accent_repl(m: re.Match) -> str:
        acc, ch = m.group(1), m.group(2)
        return _ACCENT_MAP.get((acc, ch), ch)

    s = re.sub(r"\{\\(['\"`^~])\{?([A-Za-z])\}?\}", _accent_repl, s)
    s = re.sub(r"\\(['\"`^~])\{([A-Za-z])\}", _accent_repl, s)
    s = re.sub(r"\\(['\"`^~])([A-Za-z])", _accent_repl, s)
    s = re.sub(r"\{\\([cv])\{([A-Za-z])\}\}", _accent_repl, s)
    s = re.sub(r"\\([cv])\{([A-Za-z])\}", _accent_repl, s)

    s = s.replace("\\&", "&").replace("\\%", "%").replace("\\_", "_")
    s = s.replace("``", "“").replace("''", "”")
    s = s.replace("`", "‘")
    s = s.replace("---", "—").replace("--", "–")
    s = s.replace("~", " ")
    # Strip protective braces without touching text inside
    s = s.replace("{", "").replace("}", "")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def parse_bibtex(bib_text: str) -> Dict[str, Dict[str, str]]:
    """Parse a .bib file into {key: {field: cleaned_value, '_type': ..., '_key': ...}}."""
    entries: Dict[str, Dict[str, str]] = {}
    n = len(bib_text)
    pos = 0
    entry_re = re.compile(r"@([A-Za-z]+)\s*([{(])")

    while pos < n:
        m = entry_re.search(bib_text, pos)
        if not m:
            break
        etype = m.group(1).lower()
        open_ch = m.group(2)
        close_ch = "}" if open_ch == "{" else ")"
        start_inner = m.end()

        # Find matching closing delimiter for the entire entry
        depth = 1
        i = start_inner
        in_quote = False
        while i < n and depth > 0:
            ch = bib_text[i]
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if ch == '"' and depth == 1:
                in_quote = not in_quote
            elif not in_quote:
                if ch == open_ch:
                    depth += 1
                elif ch == close_ch:
                    depth -= 1
            i += 1
        body = bib_text[start_inner : i - 1] if depth == 0 else bib_text[start_inner:]
        pos = i

        if etype in {"comment", "preamble", "string"}:
            continue

        comma_idx = body.find(",")
        if comma_idx == -1:
            continue
        key = body[:comma_idx].strip()
        if not key:
            continue

        fields_src = body[comma_idx + 1 :]
        fields: Dict[str, str] = {"_type": etype, "_key": key}
        fpos = 0
        fn = len(fields_src)
        while fpos < fn:
            while fpos < fn and fields_src[fpos] in " \t\r\n,":
                fpos += 1
            if fpos >= fn:
                break
            m_name = re.match(r"([A-Za-z0-9_-]+)\s*=\s*", fields_src[fpos:])
            if not m_name:
                break
            fname = m_name.group(1).lower()
            fpos += m_name.end()
            if fpos >= fn:
                break

            val_parts: List[str] = []
            while fpos < fn:
                while fpos < fn and fields_src[fpos] in " \t\r\n":
                    fpos += 1
                if fpos >= fn:
                    break
                ch = fields_src[fpos]
                if ch == "{":
                    inner, fpos = _extract_braced(fields_src, fpos)
                    val_parts.append(inner)
                elif ch == '"':
                    fpos += 1
                    qstart = fpos
                    qdepth = 0
                    while fpos < fn:
                        c = fields_src[fpos]
                        if c == "\\" and fpos + 1 < fn:
                            fpos += 2
                            continue
                        if c == "{":
                            qdepth += 1
                        elif c == "}":
                            qdepth = max(0, qdepth - 1)
                        elif c == '"' and qdepth == 0:
                            break
                        fpos += 1
                    val_parts.append(fields_src[qstart:fpos])
                    if fpos < fn and fields_src[fpos] == '"':
                        fpos += 1
                else:
                    m_bare = re.match(r"[^,\r\n#]+", fields_src[fpos:])
                    if m_bare:
                        val_parts.append(m_bare.group(0).strip())
                        fpos += m_bare.end()
                while fpos < fn and fields_src[fpos] in " \t\r\n":
                    fpos += 1
                if fpos < fn and fields_src[fpos] == "#":
                    fpos += 1
                    continue
                break

            raw_val = " ".join(p.strip() for p in val_parts if p.strip())
            fields[fname] = _clean_bib_val(raw_val)

        entries[key] = fields
        if fields.get("ids"):
            for alias in fields["ids"].split(","):
                a = alias.strip()
                if a and a not in entries:
                    entries[a] = fields

    return entries


def _format_person_list(raw: str) -> str:
    if not raw:
        return ""
    people = [p.strip() for p in re.split(r"\s+and\s+", raw, flags=re.I) if p.strip()]
    if not people:
        return ""
    if len(people) == 1:
        return people[0]
    if len(people) == 2:
        return f"{people[0]} & {people[1]}"
    return ", ".join(people[:-1]) + f", & {people[-1]}"


def _esc_tex_literal(text: str) -> str:
    """Escape characters that would trigger LaTeX commands or math mode in render_tex_inline."""
    s = str(text or "")
    s = s.replace("\\", "")
    s = s.replace("$", "")
    s = s.replace("%", "\\%")
    return s


def format_bib_entry_tex(entry: Dict[str, str]) -> str:
    """Format a parsed BibTeX entry as a clean single-paragraph LaTeX reference string."""
    etype = entry.get("_type", "misc")
    author = _format_person_list(entry.get("author", ""))
    editor = _format_person_list(entry.get("editor", ""))
    year = entry.get("year", "") or "n.d."
    title = _esc_tex_literal(entry.get("title", ""))
    journal = _esc_tex_literal(entry.get("journal", "") or entry.get("journaltitle", ""))
    booktitle = _esc_tex_literal(entry.get("booktitle", ""))
    volume = _esc_tex_literal(entry.get("volume", ""))
    number = _esc_tex_literal(entry.get("number", ""))
    pages = _esc_tex_literal(entry.get("pages", ""))
    publisher = _esc_tex_literal(entry.get("publisher", ""))
    edition = _esc_tex_literal(entry.get("edition", ""))
    doi = _esc_tex_literal(entry.get("doi", ""))
    url = _esc_tex_literal(entry.get("url", ""))

    if author:
        lead = f"{_esc_tex_literal(author)} ({_esc_tex_literal(year)})."
    elif editor:
        ed_lbl = "Eds." if "&" in editor else "Ed."
        lead = f"{_esc_tex_literal(editor)} ({ed_lbl}). ({_esc_tex_literal(year)})."
    else:
        lead = f"({_esc_tex_literal(year)})."

    parts: List[str] = [lead]

    if etype == "article":
        if title:
            parts.append(f"{title}.")
        j_parts: List[str] = []
        if journal:
            j_parts.append(f"\\emph{{{journal}}}")
        if volume and number:
            j_parts.append(f"{volume}({number})")
        elif volume:
            j_parts.append(volume)
        if pages:
            j_parts.append(pages)
        if j_parts:
            parts.append(", ".join(j_parts) + ".")
    elif etype in {"incollection", "inproceedings", "inbook"}:
        if title:
            parts.append(f"{title}.")
        in_str = "In "
        if editor:
            ed_lbl = "Eds." if "&" in editor else "Ed."
            in_str += f"{_esc_tex_literal(editor)} ({ed_lbl}), "
        if booktitle:
            in_str += f"\\emph{{{booktitle}}}"
        if pages:
            in_str += f" (pp. {pages})"
        if in_str != "In ":
            parts.append(in_str + ".")
        if publisher:
            parts.append(f"{publisher}.")
    else:
        if title:
            ed_suffix = f" ({edition} ed.)" if edition else ""
            parts.append(f"\\emph{{{title}}}{ed_suffix}.")
        if publisher:
            parts.append(f"{publisher}.")
        elif journal:
            parts.append(f"\\emph{{{journal}}}.")

    if doi:
        clean_doi = re.sub(r"^https?://(?:dx\.)?doi\.org/", "", doi, flags=re.I)
        parts.append(f"https://doi.org/{clean_doi}")
    elif url:
        parts.append(url)

    return " ".join(p for p in parts if p).strip()


def _sort_key_for_entry(entry: Dict[str, str]) -> Tuple[str, str, str, str]:
    who = (entry.get("author") or entry.get("editor") or entry.get("_key") or "").lower()
    year = (entry.get("year") or "").lower()
    title = (entry.get("title") or "").lower()
    key = (entry.get("_key") or "").lower()
    return (who, year, title, key)


def render_cited_bib_body(tex_text: str, bib_map: Dict[str, Dict[str, str]]) -> str:
    """Build a deterministically sorted double-newline-separated LaTeX bibliography body."""
    if not bib_map or not tex_text.strip():
        return ""
    cited = extract_cited_keys(tex_text)
    if not cited:
        return ""

    selected: List[Dict[str, str]] = []
    seen_primary: set[str] = set()
    if cited == ["*"]:
        for entry in bib_map.values():
            pk = entry.get("_key", "")
            if pk and pk not in seen_primary:
                seen_primary.add(pk)
                selected.append(entry)
    else:
        for k in cited:
            entry = bib_map.get(k)
            if not entry:
                continue
            pk = entry.get("_key", k)
            if pk not in seen_primary:
                seen_primary.add(pk)
                selected.append(entry)

    if not selected:
        return ""
    selected.sort(key=_sort_key_for_entry)
    return "\n\n".join(format_bib_entry_tex(e) for e in selected)


def build_tex_bibliography_section(
    old_tex: str,
    new_tex: str,
    old_bib_texts: List[str],
    new_bib_texts: List[str],
) -> Optional[Tuple[str, str, str]]:
    """Return (heading_title, old_bib_body, new_bib_body) or None if no bibliography entries resolve."""
    old_map: Dict[str, Dict[str, str]] = {}
    for txt in old_bib_texts:
        old_map.update(parse_bibtex(txt))
    new_map: Dict[str, Dict[str, str]] = {}
    for txt in new_bib_texts:
        new_map.update(parse_bibtex(txt))

    if not old_map and not new_map:
        return None
    # If old_bib was unavailable (e.g. --old points to a /tmp snapshot), fall back to new_map
    # so old_tex's cited keys still resolve and newly cited references show cleanly as <ins>.
    effective_old_map = old_map if old_map else new_map
    effective_new_map = new_map if new_map else old_map

    old_body = render_cited_bib_body(old_tex, effective_old_map)
    new_body = render_cited_bib_body(new_tex, effective_new_map)
    if not old_body and not new_body:
        return None

    heading = detect_bib_heading(new_tex or old_tex)
    return heading, old_body, new_body


def _extract_surname(person: str) -> str:
    p = person.strip()
    if not p:
        return ""
    if "," in p:
        return p.split(",", 1)[0].strip()
    parts = p.split()
    return parts[-1].strip() if parts else p


def format_short_cite_author(raw: str) -> str:
    """Format BibTeX author/editor field for inline citations: 'Surname', 'A & B', or 'A et al.'."""
    if not raw:
        return ""
    people = [p.strip() for p in re.split(r"\s+and\s+", raw, flags=re.I) if p.strip()]
    surnames = [_extract_surname(p) for p in people]
    surnames = [s for s in surnames if s]
    if not surnames:
        return ""
    if len(surnames) == 1:
        return surnames[0]
    if len(surnames) == 2:
        return f"{surnames[0]} & {surnames[1]}"
    return f"{surnames[0]} et al."


def build_cite_display_map(bib_texts: List[str]) -> Dict[str, Tuple[str, str]]:
    """Build {cite_key: (short_author, year)} from one or more .bib file contents."""
    merged: Dict[str, Dict[str, str]] = {}
    for txt in bib_texts:
        if txt and txt.strip():
            merged.update(parse_bibtex(txt))
    out: Dict[str, Tuple[str, str]] = {}
    for k, entry in merged.items():
        author = format_short_cite_author(entry.get("author", "") or entry.get("editor", ""))
        year = entry.get("year", "").strip()
        if author:
            out[k] = (author, year)
    return out


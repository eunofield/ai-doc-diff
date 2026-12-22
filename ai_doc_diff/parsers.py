#!/usr/bin/env python3
"""Universal document extraction, decoding, section splitting, and smart section alignment."""

from __future__ import annotations

import difflib
import io
import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from typing import Dict, List, Optional, Tuple

BINARY_FORMATS = {"docx", "doc", "odt", "epub", "pdf"}
_MAX_ZIP_MEMBER_BYTES = 25 * 1024 * 1024
_MAX_ZIP_TOTAL_BYTES = 80 * 1024 * 1024


def _safe_zip_read(zf: zipfile.ZipFile, name: str, max_bytes: int = _MAX_ZIP_MEMBER_BYTES) -> bytes:
    """Read a ZIP member with strict uncompressed size enforcement to mitigate ZIP bombs."""
    info = zf.getinfo(name)
    if info.file_size > max_bytes:
        raise ValueError(f"ZIP entry {name!r} exceeds size limit ({info.file_size} > {max_bytes} bytes)")
    buf = bytearray()
    with zf.open(info, "r") as fp:
        while True:
            chunk = fp.read(65536)
            if not chunk:
                break
            buf.extend(chunk)
            if len(buf) > max_bytes:
                raise ValueError(f"ZIP entry {name!r} decompressed past limit ({max_bytes} bytes)")
    return bytes(buf)


def _check_zip_total_budget(zf: zipfile.ZipFile, max_total: int = _MAX_ZIP_TOTAL_BYTES) -> None:
    total = sum(info.file_size for info in zf.infolist())
    if total > max_total:
        raise ValueError(f"ZIP archive uncompressed size exceeds limit ({total} > {max_total} bytes)")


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
    """Extract Word .docx structure (headings, paragraphs, lists, tables, footnotes, Track Changes) via stdlib."""
    w_ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

    def w(tag: str) -> str:
        return f"{{{w_ns}}}{tag}"

    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        _check_zip_total_budget(zf)
        names = set(zf.namelist())
        if "word/document.xml" not in names:
            raise ValueError("Invalid .docx archive: missing word/document.xml")

        style_levels: Dict[str, int] = {}
        style_parents: Dict[str, str] = {}
        if "word/styles.xml" in names:
            styles_root = ET.fromstring(_safe_zip_read(zf, "word/styles.xml"))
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
                if not heading_lvl:
                    num_pr = ppr.find(w("numPr"))
                    if num_pr is not None:
                        num_id_el = num_pr.find(w("numId"))
                        num_val = num_id_el.attrib.get(w("val"), "1").strip() if num_id_el is not None else "1"
                        if num_val != "0":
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

        def collect_cell_paras(container: ET.Element, cell_parts: List[str]) -> None:
            for child in container:
                if child.tag == w("p"):
                    segs: List[Tuple[bool, bool, str]] = []
                    collect_runs(child, segs)
                    ptxt = _collapse_inline_runs(segs, is_heading=False)
                    if ptxt:
                        cell_parts.append(ptxt)
                elif child.tag == w("sdt"):
                    sdt_content = child.find(w("sdtContent"))
                    if sdt_content is not None:
                        collect_cell_paras(sdt_content, cell_parts)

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
                            collect_cell_paras(tc, cell_parts)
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

        def collect_notes(xml_name: str, item_tag: str, prefix: str, out_blocks: List[Tuple[str, str]]) -> None:
            if xml_name not in names:
                return
            try:
                notes_root = ET.fromstring(_safe_zip_read(zf, xml_name))
            except Exception:
                return
            note_lines: List[str] = []
            for item in notes_root.findall(w(item_tag)):
                ntype = item.attrib.get(w("type"), "").lower()
                if ntype in {"separator", "continuationseparator", "continuationnotice"}:
                    continue
                nid = item.attrib.get(w("id"), "")
                parts: List[str] = []
                for p in item.findall(w("p")):
                    segs: List[Tuple[bool, bool, str]] = []
                    collect_runs(p, segs)
                    ptxt = _collapse_inline_runs(segs, is_heading=False)
                    if ptxt:
                        parts.append(ptxt)
                joined = " ".join(parts).strip()
                if joined:
                    lbl = f"{prefix} {nid}：" if nid else f"{prefix}："
                    note_lines.append(f"- {lbl}{joined}")
            for line in note_lines:
                out_blocks.append(("list", line))

        doc_root = ET.fromstring(_safe_zip_read(zf, "word/document.xml"))
        body = doc_root.find(w("body"))
        if body is None:
            return ""
        blocks: List[Tuple[str, str]] = []
        walk_blocks(body, blocks)
        collect_notes("word/footnotes.xml", "footnote", "脚注", blocks)
        collect_notes("word/endnotes.xml", "endnote", "尾注", blocks)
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
        _check_zip_total_budget(zf)
        if "content.xml" not in zf.namelist():
            raise ValueError("Invalid .odt archive: missing content.xml")
        root = ET.fromstring(_safe_zip_read(zf, "content.xml"))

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
        self.in_head = False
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
        # HTML5 allows omitting </head> (and even <body>) before flow content
        if self.in_head and t in {
            "body", "h1", "h2", "h3", "h4", "h5", "h6", "p", "div", "section",
            "article", "main", "header", "footer", "nav", "aside", "ul", "ol",
            "li", "blockquote", "pre", "table", "figure", "form",
        }:
            self.in_head = False
            if self.skip_depth:
                self.skip_depth -= 1
            if t == "body":
                return
        if t == "head":
            if not self.in_head:
                self.in_head = True
                self.skip_depth += 1
            return
        if t in {"script", "style", "noscript", "svg"}:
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
        if t == "head":
            if self.in_head:
                self.in_head = False
                if self.skip_depth:
                    self.skip_depth -= 1
            return
        if t in {"script", "style", "noscript", "svg"}:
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
        _check_zip_total_budget(zf)
        names = set(zf.namelist())
        opf_path = ""
        if "META-INF/container.xml" in names:
            c_root = ET.fromstring(_safe_zip_read(zf, "META-INF/container.xml"))
            for el in c_root.iter():
                if el.tag.endswith("rootfile") and el.attrib.get("full-path"):
                    opf_path = urllib.parse.unquote(el.attrib["full-path"])
                    break
        if not opf_path:
            opf_candidates = sorted(n for n in names if n.lower().endswith(".opf"))
            if not opf_candidates:
                raise ValueError("Invalid .epub archive: missing .opf package file")
            opf_path = opf_candidates[0]

        opf_root = ET.fromstring(_safe_zip_read(zf, opf_path))
        opf_dir = posixpath.dirname(opf_path.replace("\\", "/"))
        manifest: Dict[str, str] = {}
        spine_ids: List[str] = []
        for el in opf_root.iter():
            ltag = el.tag.split("}", 1)[-1]
            if ltag == "item" and el.attrib.get("id") and el.attrib.get("href"):
                raw_href = urllib.parse.unquote(el.attrib["href"].split("#", 1)[0]).replace("\\", "/")
                if raw_href.startswith("/"):
                    full = posixpath.normpath(raw_href.lstrip("/"))
                elif opf_dir:
                    full = posixpath.normpath(posixpath.join(opf_dir, raw_href))
                else:
                    full = posixpath.normpath(raw_href)
                manifest[el.attrib["id"]] = full
            elif ltag == "itemref" and el.attrib.get("idref"):
                spine_ids.append(el.attrib["idref"])

        chapters: List[str] = []
        for sid in spine_ids:
            target = manifest.get(sid, "")
            if target and target in names:
                ch_txt = extract_html(_safe_zip_read(zf, target))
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


_PANDOC_ATTR_BLOCK_RE = re.compile(
    r"""\s*\{(?:\s*(?:#[^\s{}]+|\.[A-Za-z0-9_-]+|[A-Za-z0-9_-]+=(?:"[^"]*"|'[^']*'|[^\s{}]+))\s*)+\}\s*$"""
)


def strip_md_heading_attrs(title: str) -> str:
    """Strip trailing Pandoc/Quarto heading attributes (e.g. {#sec-id .unnumbered}) and closing ATX hashes."""
    s = str(title or "").strip()
    s = _PANDOC_ATTR_BLOCK_RE.sub("", s).strip()
    s = re.sub(r"\s+#+\s*$", "", s).strip()
    return s


def _find_md_headings_outside_fences(text: str) -> List[Tuple[int, int, str, int]]:
    """Return list of (line_start_idx, line_end_idx, clean_title, level) for # / ## headings outside fenced code blocks."""
    hits: List[Tuple[int, int, str, int]] = []
    in_fence = False
    fence_char = ""
    fence_len = 0
    pos = 0
    for line in text.splitlines(keepends=True):
        stripped = line.rstrip("\r\n")
        line_end = pos + len(line)
        if not in_fence:
            m_open = re.match(r"^\s*(`{3,}|~{3,})", stripped)
            if m_open:
                in_fence = True
                fence_char = m_open.group(1)[0]
                fence_len = len(m_open.group(1))
                pos = line_end
                continue
            m_head = re.match(r"^(#{1,2})\s+(.+?)\s*$", stripped)
            if m_head:
                lvl = len(m_head.group(1))
                clean_title = strip_md_heading_attrs(m_head.group(2))
                hits.append((pos, line_end, clean_title or m_head.group(2).strip(), lvl))
        else:
            m_close = re.match(rf"^\s*{re.escape(fence_char)}{{{fence_len},}}\s*$", stripped)
            if m_close:
                in_fence = False
                fence_char = ""
                fence_len = 0
        pos = line_end
    return hits


def _extract_tex_document_body(text: str) -> str:
    m_doc = re.search(r"\\begin\{document\}", text)
    m_end = re.search(r"\\end\{document\}", text)
    return text[m_doc.end() : m_end.start()] if (m_doc and m_end) else text


def _find_tex_headings(body: str) -> List[Tuple[int, int, str, int, bool]]:
    """Return list of (start_idx, end_idx, title, level, is_starred) for \\section / \\subsection headings."""
    hits: List[Tuple[int, int, str, int, bool]] = []
    cmd_pat = re.compile(r"^[ \t]*\\(sub)?section(\*?)(?:\[[^\]]*\])?\{", re.M)
    pos = 0
    n = len(body)
    while pos < n:
        m = cmd_pat.search(body, pos)
        if not m:
            break
        lvl = 2 if m.group(1) else 1
        starred = bool(m.group(2))
        i = m.end()
        depth = 1
        while i < n and depth > 0:
            ch = body[i]
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
            i += 1
        if depth != 0:
            pos = m.end()
            continue
        title = body[m.end() : i - 1].strip()
        m_lbl = re.match(r"(?:[ \t]*\\label\{[^}]*\})*", body[i:])
        end_pos = i + (m_lbl.end() if m_lbl else 0)
        hits.append((m.start(), end_pos, title, lvl, starred))
        pos = end_pos
    return hits


def extract_md_section_levels(text: str, fmt: str) -> Dict[str, int]:
    """Return {sec_id: heading_level (1 or 2)} for Markdown/Quarto and LaTeX documents."""
    if fmt == "md":
        hits = _find_md_headings_outside_fences(text)
        if not hits:
            return {}
        return {f"sec-{idx + 1}": lvl for idx, (_, _, _, lvl) in enumerate(hits)}
    if fmt == "tex":
        body = _extract_tex_document_body(text)
        hits = _find_tex_headings(body)
        if not hits:
            return {}
        return {f"sec-{idx + 1}": lvl for idx, (_, _, _, lvl, _) in enumerate(hits)}
    return {}


def _is_unnumbered_md_heading(raw_line: str) -> bool:
    return bool(re.search(r"\{[^{}]*(?:\.unnumbered|(?:(?<=\{)|(?<=\s))-(?=\s|\}))[^{}]*\}\s*$", raw_line.strip()))


def _first_h1_is_unnumbered(file_path: Path) -> bool:
    try:
        text = file_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return False
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if re.match(r"^#\s+", s):
            return _is_unnumbered_md_heading(s)
    return False


def _parse_quarto_chapters_from_yml(yml_text: str) -> Tuple[List[str], List[str], bool]:
    """Lightweight stdlib parser for _quarto.yml book chapters, appendices, and number-sections."""
    chapters: List[str] = []
    appendices: List[str] = []
    number_sections = True
    m_ns = re.search(r"^\s*number-sections\s*:\s*(true|false)\s*$", yml_text, re.M | re.I)
    if m_ns and m_ns.group(1).lower() == "false":
        number_sections = False

    in_book = False
    book_indent = 0
    mode = ""  # "chapters" | "appendices" | ""
    mode_indent = 0
    for raw_line in yml_text.splitlines():
        line = re.sub(r"\s+#.*$", "", raw_line).rstrip()
        if not line.strip():
            continue
        indent = len(line) - len(line.lstrip(" "))
        stripped = line.strip()

        if re.match(r"^book\s*:", stripped):
            in_book = True
            book_indent = indent
            mode = ""
            continue
        if in_book and indent <= book_indent and not stripped.startswith("-"):
            in_book = False
            mode = ""
        if not in_book:
            continue

        if re.match(r"^chapters\s*:", stripped):
            if mode != "chapters":
                mode = "chapters"
                mode_indent = indent
            continue
        if re.match(r"^appendices\s*:", stripped):
            mode = "appendices"
            mode_indent = indent
            continue
        if mode and indent <= mode_indent and not stripped.startswith("-"):
            mode = ""
            continue

        if mode in {"chapters", "appendices"}:
            m_item = re.match(r"^-\s+([^\s:#][^#]*)$", stripped)
            if not m_item:
                continue
            val = m_item.group(1).strip().strip('"').strip("'")
            if val.startswith("part:") or ":" in val:
                continue
            if val.lower().endswith((".qmd", ".md", ".rmd")):
                if mode == "chapters":
                    chapters.append(val.replace("\\", "/"))
                else:
                    appendices.append(val.replace("\\", "/"))
    return chapters, appendices, number_sections


def resolve_quarto_chapter_number(
    file_path: Optional[Path],
    repo_root: Optional[Path] = None,
) -> Optional[str]:
    """Return chapter number string (e.g. '10', '11', or appendix 'A') if file belongs to a Quarto book."""
    if not file_path:
        return None
    target = file_path.resolve()
    if target.suffix.lower() not in {".qmd", ".md", ".rmd"}:
        return None

    limit_root = repo_root.resolve() if repo_root else None
    cur = target.parent
    yml_path: Optional[Path] = None
    for _ in range(6):
        cand = cur / "_quarto.yml"
        if cand.is_file():
            yml_path = cand
            break
        if limit_root and cur == limit_root:
            break
        if cur.parent == cur:
            break
        cur = cur.parent
    if not yml_path:
        return None

    try:
        yml_text = yml_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return None
    chapters, appendices, number_sections = _parse_quarto_chapters_from_yml(yml_text)
    if not number_sections or (not chapters and not appendices):
        return None

    yml_dir = yml_path.parent
    try:
        rel_target = target.relative_to(yml_dir).as_posix()
    except ValueError:
        rel_target = target.name

    def _resolve_entry_path(entry: str) -> Optional[Path]:
        for base in (yml_dir, yml_dir / "content"):
            p = (base / entry).resolve()
            if p.is_file():
                return p
        return None

    def _matches_target(entry: str, resolved: Optional[Path]) -> bool:
        if resolved and resolved == target:
            return True
        norm = entry.lstrip("./")
        return rel_target == norm or rel_target.endswith("/" + norm)

    chap_num = 0
    for entry in chapters:
        resolved = _resolve_entry_path(entry)
        is_index = Path(entry).name.lower() == "index.qmd"
        unnumbered = is_index or (resolved is not None and _first_h1_is_unnumbered(resolved))
        if not unnumbered:
            chap_num += 1
        if _matches_target(entry, resolved):
            return None if unnumbered else str(chap_num)

    for idx, entry in enumerate(appendices):
        resolved = _resolve_entry_path(entry)
        if _matches_target(entry, resolved):
            if resolved is not None and _first_h1_is_unnumbered(resolved):
                return None
            return chr(ord("A") + idx) if idx < 26 else f"A{idx + 1}"

    return None


def resolve_quarto_book_order(
    file_path: Optional[Path],
    repo_root: Optional[Path] = None,
) -> Optional[Tuple[Path, int]]:
    """Return (resolved_quarto_yml_path, 0-based_reading_order) if file belongs to a Quarto book."""
    if not file_path:
        return None
    target = file_path.resolve()
    if target.suffix.lower() not in {".qmd", ".md", ".rmd"}:
        return None

    limit_root = repo_root.resolve() if repo_root else None
    cur = target.parent
    yml_path: Optional[Path] = None
    for _ in range(6):
        cand = cur / "_quarto.yml"
        if cand.is_file():
            yml_path = cand
            break
        if limit_root and cur == limit_root:
            break
        if cur.parent == cur:
            break
        cur = cur.parent
    if not yml_path:
        return None

    try:
        yml_text = yml_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return None
    chapters, appendices, _ = _parse_quarto_chapters_from_yml(yml_text)
    all_entries = chapters + appendices
    if not all_entries:
        return None

    yml_dir = yml_path.parent
    try:
        rel_target = target.relative_to(yml_dir).as_posix()
    except ValueError:
        rel_target = target.name

    for idx, entry in enumerate(all_entries):
        for base in (yml_dir, yml_dir / "content"):
            p = (base / entry).resolve()
            if p.is_file() and p == target:
                return yml_path.resolve(), idx
        norm = entry.lstrip("./")
        if rel_target == norm or rel_target.endswith("/" + norm):
            return yml_path.resolve(), idx

    return None


def sort_multifile_by_book_order(git_files: List[str], repo_root: Path) -> List[str]:
    """Sort sibling Quarto book chapters in _quarto.yml reading order while keeping non-book files in place."""
    if len(git_files) <= 1:
        return list(git_files)
    result = list(git_files)
    book_groups: Dict[Path, List[Tuple[int, int, str]]] = {}
    for pos, rel in enumerate(git_files):
        info = resolve_quarto_book_order(repo_root / rel, repo_root=repo_root)
        if info is not None:
            yml_key, order_idx = info
            book_groups.setdefault(yml_key, []).append((pos, order_idx, rel))

    for items in book_groups.values():
        if len(items) <= 1:
            continue
        slots = [pos for pos, _, _ in items]
        ordered = [rel for _, _, rel in sorted(items, key=lambda x: (x[1], x[0]))]
        for slot, rel in zip(slots, ordered):
            result[slot] = rel
    return result


def extract_md_unnumbered_sections(text: str, fmt: str) -> set[str]:
    """Return set of sec_ids whose Markdown/Quarto headings carry {.unnumbered} / {-} attributes."""
    if fmt != "md":
        return set()
    unnumbered: set[str] = set()
    in_fence = False
    fence_char = ""
    fence_len = 0
    idx = 0
    for line in text.splitlines():
        stripped = line.rstrip("\r\n")
        if not in_fence:
            m_open = re.match(r"^\s*(`{3,}|~{3,})", stripped)
            if m_open:
                in_fence = True
                fence_char = m_open.group(1)[0]
                fence_len = len(m_open.group(1))
                continue
            if re.match(r"^(#{1,2})\s+(.+?)\s*$", stripped):
                idx += 1
                if _is_unnumbered_md_heading(stripped):
                    unnumbered.add(f"sec-{idx}")
        else:
            if re.match(rf"^\s*{re.escape(fence_char)}{{{fence_len},}}\s*$", stripped):
                in_fence = False
                fence_char = ""
                fence_len = 0
    return unnumbered


_ALREADY_NUMBERED_RE = re.compile(
    r"^(?:第\s*[\d一二三四五六七八九十百]+\s*[章节节部分篇]|Chapter\s+\d+|Section\s+\d+|Part\s+\d+|附录|Appendix\b|\d+(?:\.\d+)*[\s.、:：\-]|[一二三四五六七八九十百]+[、.．]|[A-Z]\.\d+)",
    re.I,
)
_FRONT_BACK_UNNUMBERED_RE = re.compile(
    r"^(?:摘要|引言前|前言|序言|序|后记|致谢|参考文献|参考书目|附录|Abstract|Preface|Foreword|Acknowledgements?|References|Bibliography|Appendix)\b",
    re.I,
)


def number_hierarchical_sections(
    aligned: List[Tuple[str, str, str, str]],
    sec_levels: Dict[str, int],
    unnumbered_ids: Optional[set[str]] = None,
    short_prefix: str = "",
) -> List[Tuple[str, str, str, str]]:
    """Auto-number unnumbered H1/H2 headings (e.g. 1. / 1.1) for standalone Markdown/Quarto/Word docs."""
    if not sec_levels:
        return aligned
    unnum = unnumbered_ids or set()
    h1_ids = [sid for sid, lvl in sec_levels.items() if lvl == 1 and sid not in unnum]
    h2_ids = [sid for sid, lvl in sec_levels.items() if lvl == 2 and sid not in unnum]
    if not h1_ids and not h2_ids:
        return aligned
    # Single H1 + multiple H2s: treat H1 as document title and number H2s as 1., 2., ...
    single_doc_title = len(h1_ids) == 1 and len(h2_ids) >= 2

    h1_num = 0
    h2_num = 0
    in_unnumbered_h1 = False
    out: List[Tuple[str, str, str, str]] = []
    for sid, stitle, ob, nb in aligned:
        has_prefix = bool(short_prefix and stitle.startswith(short_prefix))
        raw_title = stitle[len(short_prefix):] if has_prefix else stitle
        lvl = sec_levels.get(sid, 0)
        new_title = raw_title
        base_sid = re.sub(r"^f\d+-", "", sid)
        is_explicit_unnum = (sid in unnum) or (base_sid in unnum) or bool(_FRONT_BACK_UNNUMBERED_RE.match(raw_title.strip()))

        if lvl == 1:
            if single_doc_title:
                in_unnumbered_h1 = False
            elif is_explicit_unnum:
                in_unnumbered_h1 = True
            else:
                in_unnumbered_h1 = False
                h1_num += 1
                h2_num = 0
                if not _ALREADY_NUMBERED_RE.match(raw_title.strip()):
                    new_title = f"{h1_num}. {raw_title}"
        elif lvl == 2:
            if not is_explicit_unnum and not in_unnumbered_h1:
                h2_num += 1
                if not _ALREADY_NUMBERED_RE.match(raw_title.strip()):
                    if single_doc_title or h1_num == 0:
                        new_title = f"{h2_num}. {raw_title}"
                    else:
                        new_title = f"{h1_num}.{h2_num} {raw_title}"
        final_title = f"{short_prefix}{new_title}" if has_prefix else new_title
        out.append((sid, final_title, ob, nb))
    return out


def number_quarto_sections(
    aligned: List[Tuple[str, str, str, str]],
    sec_levels: Dict[str, int],
    chapter_num: Optional[str],
    short_prefix: str = "",
) -> List[Tuple[str, str, str, str]]:
    """Prepend chapter/section numbers (e.g. 第 11 章：... / 11.1 ...) to Quarto book sections."""
    if not chapter_num:
        return aligned
    is_numeric_chap = chapter_num.isdigit()
    h2_idx = 0
    out: List[Tuple[str, str, str, str]] = []
    for sid, stitle, ob, nb in aligned:
        has_prefix = bool(short_prefix and stitle.startswith(short_prefix))
        raw_title = stitle[len(short_prefix):] if has_prefix else stitle
        lvl = sec_levels.get(sid, 0)
        new_title = raw_title
        if lvl == 1:
            if not re.match(r"^(?:第\s*\d+\s*章|Chapter\s+\d+|附录\s*[A-Z]|\d+\s+)", raw_title, re.I):
                chap_label = f"第 {chapter_num} 章：" if is_numeric_chap else f"附录 {chapter_num}："
                new_title = f"{chap_label}{raw_title}"
        elif lvl == 2:
            h2_idx += 1
            if not re.match(r"^(?:\d+\.\d+|[A-Z]\.\d+|第\s*\d+\s*节)", raw_title):
                new_title = f"{chapter_num}.{h2_idx} {raw_title}"
        final_title = f"{short_prefix}{new_title}" if has_prefix else new_title
        out.append((sid, final_title, ob, nb))
    return out


def split_sections(text: str, fmt: str) -> List[Tuple[str, str, str]]:
    """Split document into (sec_id, title, body) tuples."""
    if fmt == "tex":
        body = _extract_tex_document_body(text)
        hits = _find_tex_headings(body)
        if not hits:
            return [("sec-1", "全文", body.strip())]
        secs: List[Tuple[str, str, str]] = []
        pre = body[: hits[0][0]].strip()
        if pre:
            m_abs = re.search(r"\\begin\{abstract\}", pre)
            if m_abs:
                pre = pre[m_abs.start() :].strip()
            secs.append(("sec-abstract", "摘要 / 引言前", pre))
        sec_num = 0
        sub_num = 0
        for idx, (_, h_end, h_title, lvl, starred) in enumerate(hits):
            end = hits[idx + 1][0] if idx + 1 < len(hits) else len(body)
            if lvl == 1:
                if starred:
                    title = h_title
                else:
                    sec_num += 1
                    sub_num = 0
                    title = f"第 {sec_num} 节：{h_title}"
            else:
                if starred or sec_num == 0:
                    title = h_title
                else:
                    sub_num += 1
                    title = f"{sec_num}.{sub_num} {h_title}"
            secs.append((f"sec-{idx + 1}", title, body[h_end:end].strip()))
        return secs

    if fmt == "md":
        hits = _find_md_headings_outside_fences(text)
        if hits:
            secs = []
            pre = text[: hits[0][0]].strip()
            if pre:
                secs.append(("sec-front", "前置内容 / 摘要", pre))
            for idx, (_, h_end, h_title, _lvl) in enumerate(hits):
                end = hits[idx + 1][0] if idx + 1 < len(hits) else len(text)
                secs.append((f"sec-{idx + 1}", h_title, text[h_end:end].strip()))
            return secs

    paras = [p.strip() for p in re.split(r"\n\s*\n+", text.strip()) if p.strip()]
    if len(paras) <= 12:
        return [("sec-1", "全文", text.strip())]
    secs = []
    chunk_size = 10
    for i in range(0, len(paras), chunk_size):
        idx = i // chunk_size + 1
        secs.append((f"sec-{idx}", f"第 {idx} 部分（第 {i + 1}–{min(i + chunk_size, len(paras))} 段）", "\n\n".join(paras[i : i + chunk_size])))
    return secs


def _normalize_sec_title(title: str) -> str:
    t = str(title or "").strip().lower()
    t = re.sub(r"^第\s*[\d一二三四五六七八九十百千万]+\s*[节章节部分]\s*[:：、.\-—]?\s*", "", t)
    t = re.sub(r"^(?:chapter|section|part)\s*\d+\s*[:：、.\-—]?\s*", "", t, flags=re.I)
    t = re.sub(r"^[一二三四五六七八九十百]+[、.．]\s*", "", t)
    t = re.sub(r"^\d+(?:\.\d+)*\s*[、.．:：\-]?\s*", "", t)
    t = re.sub(r"[\s\W_]+", "", t)
    return t


def _sec_body_sample(body: str) -> str:
    return re.sub(r"\s+", "", body or "")[:1200]


def align_sections(
    old_secs: List[Tuple[str, str, str]],
    new_secs: List[Tuple[str, str, str]],
) -> List[Tuple[str, str, str, str]]:
    """Align old and new sections by title & content similarity before falling back to gap order."""
    if not old_secs and not new_secs:
        return []
    if not old_secs:
        return [(sid, title, "", nb) for sid, title, nb in new_secs]
    if not new_secs:
        return [(sid, f"{title}（已删除）", ob, "") for sid, title, ob in old_secs]

    old_to_new: Dict[int, int] = {}
    new_to_old: Dict[int, int] = {}
    special_ids = {"sec-front", "sec-abstract"}

    # Pass 1: Special front-matter/abstract IDs
    for oi, (osid, _, _) in enumerate(old_secs):
        if osid not in special_ids:
            continue
        for nj, (nsid, _, _) in enumerate(new_secs):
            if nj in new_to_old:
                continue
            if nsid == osid:
                old_to_new[oi] = nj
                new_to_old[nj] = oi
                break

    old_norm_titles = [_normalize_sec_title(t) for _, t, _ in old_secs]
    new_norm_titles = [_normalize_sec_title(t) for _, t, _ in new_secs]

    # Pass 2: Exact normalized title match (preserving order for duplicate titles)
    old_by_title: Dict[str, List[int]] = {}
    for oi, nt in enumerate(old_norm_titles):
        if oi not in old_to_new and nt:
            old_by_title.setdefault(nt, []).append(oi)
    for nj, nt in enumerate(new_norm_titles):
        if nj in new_to_old or not nt:
            continue
        cands = old_by_title.get(nt)
        if cands:
            oi = cands.pop(0)
            old_to_new[oi] = nj
            new_to_old[nj] = oi

    # Pass 3: Similarity match (title + body sample) for renamed or edited sections
    unmatched_old = [oi for oi in range(len(old_secs)) if oi not in old_to_new]
    unmatched_new = [nj for nj in range(len(new_secs)) if nj not in new_to_old]
    if unmatched_old and unmatched_new:
        old_samples = {oi: _sec_body_sample(old_secs[oi][2]) for oi in unmatched_old}
        new_samples = {nj: _sec_body_sample(new_secs[nj][2]) for nj in unmatched_new}
        candidates: List[Tuple[float, int, int]] = []
        for oi in unmatched_old:
            ot = old_norm_titles[oi]
            ob = old_samples[oi]
            for nj in unmatched_new:
                nt = new_norm_titles[nj]
                nb = new_samples[nj]
                t_ratio = difflib.SequenceMatcher(None, ot, nt, autojunk=False).ratio() if (ot and nt) else 0.0
                b_ratio = 0.0
                if ob and nb:
                    lo, hi = (len(ob), len(nb)) if len(ob) <= len(nb) else (len(nb), len(ob))
                    if hi > 0 and (2.0 * lo / (lo + hi)) >= 0.25:
                        b_ratio = difflib.SequenceMatcher(None, ob, nb, autojunk=False).ratio()
                elif not ob and not nb and t_ratio >= 0.5:
                    b_ratio = 0.5
                combined = 0.45 * t_ratio + 0.55 * b_ratio
                if combined >= 0.50 or t_ratio >= 0.72:
                    candidates.append((combined, oi, nj))
        candidates.sort(key=lambda x: (-x[0], abs(x[1] - x[2])))
        for _, oi, nj in candidates:
            if oi not in old_to_new and nj not in new_to_old:
                old_to_new[oi] = nj
                new_to_old[nj] = oi

    # Pass 4: Only pair equal-count unmatched gaps bounded by monotonic anchors (handles pure renames without shifts)
    anchors = sorted(
        [(oi, nj) for oi, nj in old_to_new.items()],
        key=lambda p: (p[0], p[1]),
    )
    monotonic: List[Tuple[int, int]] = []
    max_n = -1
    for oi, nj in anchors:
        if nj > max_n:
            monotonic.append((oi, nj))
            max_n = nj
    bounds = [(-1, -1)] + monotonic + [(len(old_secs), len(new_secs))]
    for (o_prev, n_prev), (o_next, n_next) in zip(bounds, bounds[1:]):
        o_gap = [oi for oi in range(o_prev + 1, o_next) if oi not in old_to_new]
        n_gap = [nj for nj in range(n_prev + 1, n_next) if nj not in new_to_old]
        if o_gap and len(o_gap) == len(n_gap):
            for oi, nj in zip(o_gap, n_gap):
                old_to_new[oi] = nj
                new_to_old[nj] = oi

    aligned: List[Tuple[str, str, str, str]] = []
    used_ids: set[str] = set()
    for nj, (nsid, ntitle, nbody) in enumerate(new_secs):
        oi = new_to_old.get(nj)
        obody = old_secs[oi][2] if oi is not None else ""
        aligned.append((nsid, ntitle, obody, nbody))
        used_ids.add(nsid)

    for oi, (osid, otitle, obody) in enumerate(old_secs):
        if oi in old_to_new:
            continue
        del_id = osid
        if del_id in used_ids:
            del_id = f"del-{osid}"
            k = 2
            while del_id in used_ids:
                del_id = f"del-{osid}-{k}"
                k += 1
        used_ids.add(del_id)
        aligned.append((del_id, f"{otitle}（已删除）", obody, ""))

    return aligned

#!/usr/bin/env python3
"""
AI Doc Diff — Standalone HTML Diff & Margin-Note Review Generator.
Supports Word (.docx/.doc), ODT, RTF, HTML, EPUB, Markdown/Quarto/Rmd/MDX,
LaTeX (.tex/.ltx), reST/AsciiDoc/Org, plain text (UTF-8/UTF-16/GB18030), and PDF.
Zero third-party dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import subprocess  # noqa: F401 (kept for test monkeypatch compatibility)
import sys  # noqa: F401 (kept for test monkeypatch compatibility)

from ai_doc_diff import *  # noqa: F401,F403
from ai_doc_diff.cli import main

if __name__ == "__main__":
    main()

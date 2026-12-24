#!/usr/bin/env python3
"""Unit tests for LaTeX \\bibliography / BibTeX rendering and diff integration."""

from __future__ import annotations

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ai_doc_diff.bibtex_ops import (
    build_tex_bibliography_section,
    detect_bib_heading,
    extract_bib_files,
    extract_cited_keys,
    parse_bibtex,
)


class TestBibTeXOps(unittest.TestCase):
    def test_extract_bib_files_and_heading(self) -> None:
        tex = (
            "% \\bibliography{commented_out}\n"
            "\\renewcommand{\\refname}{参考文献}\n"
            "\\begin{document}\n"
            "正文引用 \\citealt{Floridi_2025}。\n"
            "\\bibliography{paper1_refs, extra_refs.bib}\n"
            "\\end{document}\n"
        )
        self.assertEqual(extract_bib_files(tex), ["paper1_refs.bib", "extra_refs.bib"])
        self.assertEqual(detect_bib_heading(tex), "参考文献")

        en_tex = "\\begin{document}\nSee \\citep{Lewis_1973}.\n\\bibliography{refs}\n\\end{document}"
        self.assertEqual(detect_bib_heading(en_tex), "References")

    def test_parse_bibtex_accents_and_aliases(self) -> None:
        bib = r"""
@article{Hajek_2003,
  author = {H{\'a}jek, Alan},
  title = {What Conditional Probability Could Not Be},
  journal = {Synthese},
  year = {2003},
  volume = {137},
  number = {3},
  pages = {273--323},
  doi = {10.1023/B:SYNT.0000004904.91112.16}
}

@book{Pearl_2009,
  ids = {pearl2000},
  author = {Pearl, Judea},
  title = {Causality: Models, Reasoning, and Inference},
  edition = {2nd},
  year = {2009},
  publisher = {Cambridge University Press}
}
"""
        parsed = parse_bibtex(bib)
        self.assertIn("Hajek_2003", parsed)
        self.assertEqual(parsed["Hajek_2003"]["author"], "Hájek, Alan")
        self.assertEqual(parsed["Hajek_2003"]["pages"], "273–323")
        self.assertIn("pearl2000", parsed)
        self.assertEqual(parsed["pearl2000"]["_key"], "Pearl_2009")

    def test_build_section_filters_cited_and_highlights_new(self) -> None:
        old_tex = r"\begin{document}\section{Intro}See \cite{Lewis_1973}.\bibliography{refs}\end{document}"
        new_tex = r"\begin{document}\section{Intro}See \cite{Lewis_1973, Floridi_2025}.\bibliography{refs}\end{document}"
        bib = r"""
@article{Lewis_1973,
  author = {Lewis, David},
  title = {Causation},
  journal = {The Journal of Philosophy},
  year = {1973},
  volume = {70},
  number = {17},
  pages = {556--567}
}
@article{Floridi_2025,
  author = {Floridi, Luciano},
  title = {{AI} as Agency without Intelligence},
  journal = {Philosophy \& Technology},
  year = {2025},
  volume = {38},
  number = {1},
  pages = {30}
}
@book{Uncited_1999,
  author = {Nobody, Alice},
  title = {Should Not Appear},
  year = {1999}
}
"""
        sec = build_tex_bibliography_section(old_tex, new_tex, [], [bib])
        self.assertIsNotNone(sec)
        heading, old_body, new_body = sec  # type: ignore[misc]
        self.assertEqual(heading, "References")
        self.assertIn("Lewis, David (1973).", old_body)
        self.assertNotIn("Floridi", old_body)
        self.assertIn("Floridi, Luciano (2025).", new_body)
        self.assertIn("AI as Agency without Intelligence", new_body)
        self.assertNotIn("Should Not Appear", new_body)

    def test_cli_generates_references_card_with_ins_highlight(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            old_tex = tmp / "old.tex"
            new_tex = tmp / "new.tex"
            old_bib = tmp / "old.bib"
            new_bib = tmp / "refs.bib"
            out_html = tmp / "diff.html"

            old_tex.write_text(
                "\\renewcommand{\\refname}{参考文献}\n"
                "\\begin{document}\n"
                "\\section{引言}\n"
                "见 \\cite{Lewis_1973}。\n"
                "\\bibliography{refs}\n"
                "\\end{document}\n",
                encoding="utf-8",
            )
            new_tex.write_text(
                "\\renewcommand{\\refname}{参考文献}\n"
                "\\begin{document}\n"
                "\\section{引言}\n"
                "见 \\cite{Lewis_1973, Floridi_2025}。\n"
                "\\bibliography{refs}\n"
                "\\end{document}\n",
                encoding="utf-8",
            )
            old_bib.write_text(
                "@article{Lewis_1973, author={Lewis, David}, title={Causation}, journal={JPhil}, year={1973}}\n",
                encoding="utf-8",
            )
            new_bib.write_text(
                "@article{Lewis_1973, author={Lewis, David}, title={Causation}, journal={JPhil}, year={1973}}\n"
                "@article{Floridi_2025, author={Floridi, Luciano}, title={{AI} as Agency without Intelligence}, journal={Philosophy \\& Technology}, year={2025}}\n",
                encoding="utf-8",
            )

            proc = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "generate_diff.py"),
                    "--old",
                    str(old_tex),
                    "--new",
                    str(new_tex),
                    "--old-bib",
                    str(old_bib),
                    "--no-update-check",
                    "-o",
                    str(out_html),
                ],
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("2 sections", proc.stdout)
            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn('id="sec-references"', html_out)
            self.assertIn("<h2>参考文献</h2>", html_out)
            self.assertIn("mp-block-ins", html_out)
            self.assertIn("Floridi, Luciano", html_out)


if __name__ == "__main__":
    unittest.main()

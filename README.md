<p align="right"><strong>English</strong> | <a href="README.zh-CN.md">简体中文</a></p>

# AI Doc Diff: Keep AI Writing Out of the Black Box

> **Created by**: [Eunofield](https://eunofield.com) · **Website**: [diff.eunofield.com](https://diff.eunofield.com) · **License**: [PolyForm Noncommercial 1.0.0](LICENSE) (Free for personal & noncommercial use; contact `hello@eunofield.com` for commercial use)

AI edits do not always match what you intended—and can alter phrasing, terminology, or structure you wanted to keep. **AI Doc Diff** is a zero-dependency local review tool that turns before-and-after manuscripts into a single self-contained HTML review page you can open directly in any browser, pairing word-level edits with structured margin reasons linked by revision thread so you can quickly judge whether each round meets your expectations. Approve what works so it fades to light gray, flag what needs another pass with inline comments, and copy a self-contained handoff prompt back to your AI assistant. Once a round is approved, a local checkpoint locks it in as the next comparison baseline—keeping multi-round AI revisions steady and under your control.

Supports **Word (`.docx` / `.doc`), OpenDocument (`.odt`), RTF (`.rtf`), HTML (`.html` / `.htm`), EPUB (`.epub`), Markdown / Quarto (`.md` / `.qmd` / `.rmd`, including `_quarto.yml` multi-file book numbering), LaTeX (`.tex`, including BibTeX citation parsing and diffs), reST / AsciiDoc / Org (`.rst` / `.adoc` / `.org`), Plain Text (`.txt`, auto-detecting UTF-8 / UTF-16 / GB18030), and text-based PDF (`.pdf`)**—including cross-format comparisons (e.g., `.docx` vs. `.md`) and multi-file combined reviews (repeating `--file`).

- **Current Version**: `v1.3.0` (full history in [`CHANGELOG.md`](CHANGELOG.md))
- **Homepage**: [diff.eunofield.com](https://diff.eunofield.com)
- **Live Interactive Demos**:
  - Long-Form Essay (Markdown, with multi-target `jumpToNotes` splits and inherited approved state): [diff.eunofield.com/demo.html](https://diff.eunofield.com/demo.html)
  - Word Business Proposal (`.docx` native tables, lists, Track Changes final text, and pre-loaded review notes): [diff.eunofield.com/demo-business.html](https://diff.eunofield.com/demo-business.html)
  - Academic LaTeX Paper (equations, regression tables, and cross-section moves): [diff.eunofield.com/demo-academic.html](https://diff.eunofield.com/demo-academic.html)

## Supported Formats

| Category | Extensions | Parsing & Capabilities |
| :--- | :--- | :--- |
| **Microsoft Word** | `.docx` / `.doc` | Native Python stdlib `.docx` parser preserving headings, bold/italic, lists, tables, and final Track Changes text (`w:ins` kept, `w:del` excluded); `.doc` converts via macOS `textutil`, LibreOffice, or `antiword` |
| **OpenDocument & Rich Text** | `.odt` / `.rtf` | Native stdlib `.odt` parser; stdlib `.rtf` parser with CJK `\uN` / `\ansicpg936` decoding (and macOS `textutil` fallback) |
| **Web Pages & E-books** | `.html` / `.htm` / `.xhtml` / `.epub` | Strips scripts/styles and extracts headings, lists, quotes, and tables; `.epub` follows OPF `spine` reading order |
| **Markdown, Quarto & LaTeX** | `.md` / `.qmd` / `.rmd` / `.mdx` / `.tex` / `.ltx` | `.md`/`.qmd` supports nested headings, lists, blockquotes, pipe tables, protected math, and `_quarto.yml` book numbering; `.tex` renders BibTeX citations & citation diffs, figures, tables, lists, and MathJax equations |
| **Technical Docs** | `.rst` / `.adoc` / `.asciidoc` / `.org` | Normalizes section headings into structured diff sections |
| **Plain Text & PDF** | `.txt` / `.pdf` | Auto-detects UTF-8 (with BOM), UTF-16, and GB18030/GBK (auto-splitting long headingless drafts every 10 paragraphs); `.pdf` compares text-based PDFs when `pdftotext` (poppler) or `pypdfium2` is available |
| **Cross-Format & Multi-File** | Any pair / multiple files | Compare different formats directly (`--old draft.docx --new draft.md`) or merge multiple chapter files into one review page via repeated `--file` |

## Key Features

- **Fade-on-Approve, Content-Hash Re-Review & Batch Decisions**: Mark each margin note **✓ Approve**, **✎ Revise** (with comments), or **✕ Reject**, or decide in batches with Multi-select (`Shift`-click range selection and shared comments) and thread/round group actions. Approved highlights and cards fade to light gray and record a content hash—if the same passage changes again in a later round, it automatically resets to pending so nothing slips past review. All decisions auto-save in local browser storage; use **Export Copy** whenever you want a standalone annotated file.
- **Bidirectional SVG Guide Lines & `1 / 2 / 3` Jump Badges**: Selecting any margin note or body highlight draws visual guide lines pointing to every linked edit or note, including clickable `1 / 2 / 3` jump badges for off-screen targets so multi-paragraph changes are never missed on smaller viewports.
- **Self-Contained AI Handoff Prompt & Milestone History**: Click **AI Handoff** in the top bar to copy a prompt that automatically embeds all Revise notes, custom drag-select annotations, and exact progress counts—instructing your AI to leave approved passages untouched. Once a round is finalized, archive snapshots via `--archive-milestone` to browse past rounds and copy cross-version diff or single-item restore prompts from the top-bar **History** menu.
- **Inline Figure, Vector Diagram & BibTeX Diffs**: Embeds LaTeX vector diagrams (`tikzpicture`, `pgfpicture`, `circuitikz`) and local images (PNG, JPG, WebP, GIF, SVG, PDF) directly into the single HTML file with Highlight, Side-by-Side, and Slider modes, full-screen lightbox, and word-level caption diffs (`--no-render-figures` for lightweight mode). LaTeX manuscripts also parse `.bib` files and highlight citation changes.
- **Three Diff Layouts, Eye-Care Paper Mode & Resizable Rail**: Switch between **Inline**, **Side-by-Side** (always respected at any viewport width), and **Top-Bottom** views, toggle warm-paper Eye-Care mode, and adjust body and margin font sizes independently. Drag to resize the right margin rail on desktop or the bottom-docked rail height on narrow viewports.
- **6-Color Margin Notes, Unified Top-Bar Search & Drag-Select Annotations**: Six alternating highlight hues pair body edits with margin explanations. Search lives in one top-bar box (switching between Body and Notes), while the margin rail header fits View, Status (defaulting to Pending), and Thread filters into a single row. Selecting any body text pops up quick actions for **Add Note / Rewrite** or **Consider Deleting**, paired with a Human-First Evaluation Gate before AI applies changes.
- **Cross-Section Move Verification & Built-in `--strict` Audit**: Large deletions, insertions, and cross-section moves state where text came from or went, with one-click bidirectional jump links (`jumpToNote` / `jumpToNotes`) and a floating **↩ Return** button. Built-in `--strict` validation catches duplicate reasons, broken jump targets, missing provenance, and generic fallback cards.

## Privacy & Open-Source Audit

**AI Doc Diff** runs locally so your drafts stay on your machine:

- **100% local execution**: Diffing, HTML generation, review state, and copy exports run entirely on your computer. Local directory paths are omitted by default, and generated review pages work offline.
- **Only two read-only network requests**: (1) loading MathJax on demand when a document contains math formulas; (2) a read-only check against `version.json` for newer releases (24-hour throttle, carries no user or document data, and can be disabled via `--no-update-check` or `AI_DOC_DIFF_NO_UPDATE_CHECK=1`).
- **Auditable tool source code**: All of this tool's own source code is publicly hosted on GitHub. Even if you do not read code, you can send this tool repository URL to your AI assistant and ask it to audit every file:

> Please inspect all source code in `https://github.com/eunofield/ai-doc-diff` (Python scripts and frontend HTML/JS): verify whether it uploads, collects, or leaks manuscript content, local file paths, or personal data, whether there are any undeclared network requests, analytics, or backdoors, and list every place where network access occurs and why.

## One-Message Setup for AI Agents

This repository ships with [`SKILL.md`](SKILL.md), a standard protocol for file-capable AI assistants (Claude Code, Cursor, Codex, Antigravity, WorkBuddy, Trae, etc.). Paste this single message right inside your writing chat—it installs to a standalone tool directory if missing, reuses and checks for updates if already installed, and generates a review page immediately if edits already exist:

> Please enable ai-doc-diff for this writing project (protocol: https://diff.eunofield.com/SKILL.md): 1) Install, reuse, and keep updated: first check for an existing standalone tool directory (such as ~/.tools/ai-doc-diff; never mix tool files into my manuscript folder, and if access is blocked, ask me to grant permission or use another standalone directory). If installed, reuse it, check for updates, upgrade when a newer release exists, and re-read the local SKILL.md (if offline or if upgrading fails, keep using the local copy and let me know). If missing, clone https://github.com/eunofield/ai-doc-diff into the standalone tool directory and run the environment check (if GitHub is unreachable, download and extract https://diff.eunofield.com/ai-doc-diff.zip instead, or if network access is restricted, ask me to download and extract it manually and point to the folder). 2) Local version archiving & continuous collaboration: on first intake, if the manuscript is not yet inside a local Git repository, automatically initialize local-only Git archiving with .gitignore and save the initial baseline (never push to any remote; fall back to local snapshots if Git is unavailable). Follow the local SKILL.md strictly to verify sections and pass strict quality checks: if revised text already exists, generate the standalone HTML review page right away (reloading the open tab in place on macOS); otherwise confirm briefly that it is ready. After every future edit, auto-regenerate the review page carrying prior review progress forward, evaluate risks before applying notes, leave approved passages untouched, and once a round is fully approved, automatically save a local stage checkpoint, archive the review page, and advance the next comparison baseline.

## Everyday Prompts

1. **Generate a review page after AI edits**
   > Please polish/revise `<filename>`, then use `ai-doc-diff` to create a review web page with clear margin reasons and revision threads.
2. **Review cumulative changes across multiple rounds (with Git)**
   > Use `ai-doc-diff` to combine all changes made to `<filename>` since the last milestone into one review page organized by revision round and theme.
3. **Compare two files to share with a colleague or advisor (no Git needed)**
   > Use `ai-doc-diff` to compare `<old.docx>` and `<new.docx>`, explain the main changes in margin notes, and output a single HTML file I can share.
4. **Apply feedback from the review page**
   > Click **AI Handoff** in the review page's top bar to copy the self-contained prompt and paste it back into your AI chat (or pass an exported HTML copy to `--read-review` and `--prev-review`).

## Checking Version & Updating

- **In any HTML review page**: Click `AI Doc Diff ▾` in the top-left corner to check the installed version or check for updates; when a newer version is available online, a non-blocking notice lets you copy a one-click AI upgrade prompt.
- **In the terminal**:
  ```bash
  # Check current version
  python3 generate_diff.py --version

  # Check latest online release (bypassing 24h cache)
  python3 generate_diff.py --check-update

  # Safely update the standalone ai-doc-diff directory (git pull --ff-only)
  python3 generate_diff.py --upgrade

  # Disable update checks for a single run (or set AI_DOC_DIFF_NO_UPDATE_CHECK=1)
  python3 generate_diff.py --old a.md --new b.md --no-update-check -o review.html
  ```

## Quick Start (CLI)

Requires Python 3.9+ (standard library only, no `pip install` needed).

### 1. Compare Word Documents (`.docx` / `.doc`)

```bash
# Optional: inspect auto-detected section IDs before authoring notes.json
python3 generate_diff.py --old draft_v1.docx --new draft_v2.docx --list-sections

# Generate a strict-audited standalone HTML review page (cross-format .docx vs .md also works)
python3 generate_diff.py \
  --old draft_v1.docx \
  --new draft_v2.docx \
  --notes my_notes.json \
  --strict \
  -o review.html
```

### 2. Compare Local Markdown / LaTeX / Text Files

```bash
python3 generate_diff.py \
  --old examples/sample_old.md \
  --new examples/sample_new.md \
  --notes examples/sample_notes.json \
  --rules examples/sample_rules.json \
  --strict \
  --title "Sample Review | Public Libraries & Digital Reading" \
  -o review.html
```

### 3. Read Review State & Carry Progress into the Next Round

```bash
# Extract structured review summary from an annotated HTML file
python3 generate_diff.py --read-review review.html

# Build the next round's review page while inheriting approved items (--reload-tab refreshes in place on macOS)
python3 generate_diff.py \
  --old draft_v1.docx \
  --new draft_v3.docx \
  --notes my_notes_r2.json \
  --prev-review review.html \
  --strict \
  --reload-tab \
  -o review_r2.html
```

### 4. Compare Git Revisions (or Working Tree) & Archive Milestones

```bash
python3 generate_diff.py \
  --repo /path/to/your/repo \
  --git-range HEAD~1..WORKTREE \
  --baseline-label "Tightened introduction and abstract" \
  --file docs/chapter1.tex \
  --notes my_notes.json \
  --rules my_rules.json \
  --strict \
  -o review.html

# Archive a finalized round into review.history/ (automatically shown in the top-bar History menu)
python3 generate_diff.py \
  --archive-milestone review.html \
  --milestone-label "Tightened introduction and abstract" \
  --repo /path/to/your/repo
```

## Repository Structure

- `VERSION` / `CHANGELOG.md`: Single source of truth for semantic versioning and release notes
- `SKILL.md`: Agent-facing protocol for setup, workflows, upgrades, and `--notes` / `--rules` / `--read-review` / `--prev-review`
- `ai_doc_diff/`: Modular stdlib-only Python package (`version.py`, `updates.py`, `audit.py`, `review_state.py`, `history.py`, `git_ops.py`, `figures.py`, `render_md.py`, `render_tex.py`, `parsers.py`, `diff_engine.py`, `cli.py`)
- `generate_diff.py`: Backward-compatible CLI entry point
- `frontend/`: Modular frontend source (`base.html`, `css/01-tokens.css`..`08-guide-lines.css`, `js/01-bootstrap.js`..`17-guide-lines.js`)
- `template.html`: Single-file frontend template compiled by `scripts/build_template.py`
- `scripts/`: Build and release helpers (`build_template.py`, `build_demos.py`, `bump_version.py`)
- `docs/`: Static homepage (`diff.eunofield.com`), `version.json`, `_headers`, and three interactive demos (`demo.html`, `demo-business.html`, `demo-academic.html`)
- `examples/`: Anonymized Markdown, Word, and LaTeX sample manuscripts and notes
- `tests/`: Stdlib regression tests (`smoke_test.py`, `test_formats.py`, `test_bibtex.py`, `test_feedback.py`) and zero-dependency headless Chrome E2E suite (`test_browser_e2e.mjs`)
- `LICENSE`: PolyForm Noncommercial 1.0.0

## License & Commercial Use

This tool's own source code is publicly available under the [PolyForm Noncommercial License 1.0.0](LICENSE) (`PolyForm-Noncommercial-1.0.0`):

- **Free for personal & noncommercial use**: Individual writing, academic research, education, and noncommercial use are free (retaining the copyright notice and license link).
- **Commercial use**: For enterprise deployment, commercial product integration, or other commercial licensing, please contact `hello@eunofield.com`.

## Support

If **AI Doc Diff** helps your writing and review workflow:

1. **Star on GitHub**: Click **☆ Star** in the top-right corner to help others discover the project.
2. **Voluntary Support**: Visit [Eunofield Support](https://eunofield.com/support) or use the **Sponsor** button at the top of this repository. Explore more projects at [Eunofield](https://eunofield.com).

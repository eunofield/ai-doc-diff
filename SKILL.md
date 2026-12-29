---
name: ai-doc-diff
description: Generate a standalone HTML diff and margin-note review panel for AI-assisted editing across Word (.docx/.doc), ODT, RTF, HTML, EPUB, Markdown/Quarto, LaTeX, RST/AsciiDoc/Org, plain text (UTF-8/UTF-16/GB18030), and optional PDF (.pdf), with strict note/rule auditing, single-file HTML self-saving review state, and multi-round inheritance (--read-review / --prev-review).
---

# AI Doc Diff — Agent Operation Protocol

Use this skill whenever the user asks you to configure `ai-doc-diff`, revise or polish a document in any supported format (**Word `.docx`/`.doc`**, `.odt`, `.rtf`, `.html`/`.htm`/`.xhtml`, `.epub`, `.md`/`.qmd`/`.rmd`/`.mdx`, `.tex`/`.ltx`, `.rst`, `.adoc`, `.org`, `.txt` in UTF-8/UTF-16/GB18030, optional `.pdf`, or **cross-format pairs** like `.docx` vs `.md`) and present changes in an interactive HTML diff + margin-note review panel, or read saved review feedback from an HTML review file for the next round.

## 1. Universal Setup, New-Project Intake & Auto-Update (Idempotent)

Works with **any AI assistant that can read/write local files and run Python 3.9+** (including WorkBuddy, CodeBuddy, Trae, Tongyi Lingma, Wenxin Comate, Cursor, Claude Code, Codex, Antigravity, etc.). No platform-specific skill loader is required, and users do **not** need a separate setup session—they can paste the universal enable prompt directly inside any active writing conversation.

Whenever the user asks to set up, enable, or update `ai-doc-diff`, follow this deterministic 4-step idempotent routine:

1. **Detect an existing local installation first (never re-clone)**:
   - Check the canonical standalone tool directory `~/.tools/ai-doc-diff` first, then common standalone paths (`~/Projects/ai-doc-diff`, `~/dev_projects/ai-doc-diff`) or any path already saved in your rules/memory.
   - If your environment or sandbox cannot access `~/.tools/ai-doc-diff`, ask the user to grant folder access or use another available standalone directory—**never** copy `generate_diff.py` or `template.html` into the user's manuscript repository unless explicitly requested.
2. **Install or safely upgrade**:
   - **If not installed**: Clone `https://github.com/eunofield/ai-doc-diff` into `~/.tools/ai-doc-diff`. If GitHub is unreachable (e.g., restricted networks), download and extract the lightweight runtime archive directly from `https://diff.eunofield.com/ai-doc-diff.zip` into the standalone tool directory (or ask the user to download and share the extracted folder path if all network access is blocked). Then run:
     ```bash
     python3 <tool_dir>/generate_diff.py --check-env
     ```
     - **If `python3` is missing or `< 3.9`**: Explain briefly in plain language (no technical jargon) and offer to help install Python 3.9+ after user confirmation.
     - **If optional tools are missing** (e.g., `pdftotext` for `.pdf` comparison): **Do not** interrupt setup to force-install them. Core formats (Word `.docx`, Markdown, LaTeX, HTML, EPUB, RTF, TXT, etc.) work right away; only offer to install `pdftotext` on demand when the user actually compares a `.pdf` file.
   - **If already installed**: Reuse `<tool_dir>` directly and run `python3 <tool_dir>/generate_diff.py --check-update`. If a newer version is available, run `python3 <tool_dir>/generate_diff.py --upgrade` (supports **both** Git clones via `git pull --ff-only` and non-Git mirror-ZIP installs by downloading `https://diff.eunofield.com/ai-doc-diff.zip` in place, strictly inside `<tool_dir>`) and re-read `<tool_dir>/SKILL.md` so new flags and rules take effect immediately. If offline, already up to date, or if upgrading fails (e.g., network restriction), continue directly with the local copy and notify the user briefly instead of retrying in a loop.
3. **Bind to the current writing project & auto-configure local archiving**:
   - Run `python3 <tool_dir>/generate_diff.py --init-baseline <manuscript_dir>` (optionally passing `--file <rel_path>`):
     - Checks upward via `git rev-parse --show-toplevel` so it **never** creates a nested Git repo inside an existing parent repository. If the manuscript is not yet inside a local Git repository, this **automatically** initializes a purely local Git repository (never adds remotes or pushes), writes `.gitignore` for temporary review files, and commits the initial baseline (`初始版本存档`)—or falls back automatically to `.review-baselines/` snapshots if `git` is unavailable.
     - If the manuscript is already inside a Git repository, it reports `already_initialized` plus any `dirty_files` without touching uncommitted edits; if dirty files exist, briefly ask the user in plain language whether to save them as a starting archive first.
   - Once all items in a review round are confirmed accepted, run `python3 <tool_dir>/generate_diff.py --checkpoint <review.html> --milestone-label "<4–8 chars>" --repo <manuscript_dir> --file <edited_file>` to atomically commit **only** the edited manuscript file(s) locally, archive the review HTML into `<stem>.history/`, and advance the next round's comparison baseline.
   - Optional: record `<tool_dir>` in local rules, memory, or custom instructions so future sessions reuse it automatically.
4. **Act immediately inside the current conversation**:
   - If the user has already revised a document in this conversation (or uncommitted edits / a before-and-after pair already exist in the workspace), **immediately** run `--list-sections`, author `notes.json`, pass `--strict`, and generate the standalone HTML review panel rather than stopping at a bare "setup complete" message.
   - If no edit has happened yet, confirm in one brief sentence that `ai-doc-diff` (with version number) is ready, and proceed directly with the user's writing or revision task.

## 2. Standard Editing & Multi-Round Review Loop

Follow this end-to-end workflow for every document revision task:

1. **Preserve a baseline before editing**:
   - If the manuscript is in a Git repository, ensure the pre-edit state is committed (or note the base commit SHA) so you can use `--repo <repo> --git-range <base>..HEAD --file <rel_path>`, OR keep a pre-edit copy (`--old` vs `--new`).
2. **Edit the manuscript** cleanly according to the user's instructions.
   - *Optional Pre-Edit Skeleton Diagnosis (for substantial abstract/introduction or structural rewrites)*: before rewriting, unpack the draft's argumentative skeleton (problem, gap, core claim, evidence/mechanism, scope), flag missing or vague slots once if needed, and in `notes.json` record both the concrete edit and the specific structural or stylistic rationale (`原句逻辑问题 → 改法依据`) for each card.
3. **Inspect exact `section` IDs with `--list-sections` (Recommended for Word/HTML/EPUB/LaTeX)**:
   ```bash
   python3 <tool_dir>/generate_diff.py --old <before_file> --new <after_file> --list-sections
   ```
   *(Or with `--repo ... --git-range ... --file ... --list-sections`.)* Use the returned JSON `section` IDs directly so `notes.json` never points to a missing section.
4. **Author `notes.json` (and optional `rules.json`)**:
   - Write concrete margin notes covering every meaningful edit, section deletion, new paragraph, or cross-section move.
   - Save temporary `notes.json` / `rules.json` / output `.html` outside clean manuscript commits (or in a scratch/review directory) unless the user wants them tracked.
5. **Generate with `--strict` validation (MANDATORY)**:
   ```bash
   python3 <tool_dir>/generate_diff.py \
     --old <before_file> \
     --new <after_file> \
     --notes <notes.json> \
     --rules <rules.json> \
     --strict \
     --title "<Document Review Title>" \
     -o <review.html>
   ```
   *(Or use `--repo <repo_dir> --git-range <old_ref>..<new_ref> --file <rel_path>` instead of `--old`/`--new` — use `<old_ref>..WORKTREE` to diff a baseline commit directly against uncommitted working-tree edits; repeat `--file` to merge multiple files—even mixed formats like `.tex` + `.qmd`—into one unified review HTML, where the first file keeps its `sec-*` IDs and additional files receive `f2-sec-*`, `f3-sec-*` prefixes. Sibling chapters belonging to the same Quarto book (`_quarto.yml`) are automatically ordered by book chapter order and numbered `第 N 章` / `N.M`. For order-independent multi-file notes, you may specify `"file": "<rel_path_or_filename>"` alongside the file-relative `"section": "sec-N"` instead of hardcoding positional `f2-`/`f3-` prefixes. Use `--lang auto|zh|en` to match or override the UI language. **Plain-Language Header & Baseline Rule (MANDATORY)**: Never leave raw temp filenames (e.g. `monograph_7ch_old.qmd`) or bare Git fallbacks (`2026-12-24 基线 (deeeab1)`) in user-facing headers—always pass `--baseline-label "<4–8 char natural-language memory anchor>"` in the user's language whenever the baseline Git commit message is in another language/technical or when comparing `--old`/`--new` files, and always pass a human-readable `--title` (plus `--subtitle` if needed) when comparing temporary or concatenated files. On macOS, add optional `--reload-tab` to reload an already-open matching tab in Chrome/Safari/Arc/Brave in place without launching closed browsers.)*
6. **Fix any `--strict` errors before finishing**:
   - If `--strict` exits non-zero, read every `[audit warning]` line on `stderr`, fix the offending entries in `notes.json`/`rules.json`, and re-run until exit code is `0` with zero warnings.
7. **Hand off to the user**:
   - Tell the user the exact path to `<review.html>` so they can open it in any browser, switch diff layouts (`对照：行内 ▾` → `行内标改` / `左右分栏` / `上下对照`) and right-rail views (`按章节 ▾` → `按章节` / `按脉络` / `按时间`), filter margin notes via the compact single-row rail (default `未审`, plus `需修改` / `已拒绝` / `已接受` / `全部`, along with thread and `修订范围` filters), and mark each card as `✓ 接受` (turns body & card highlights into a subtle light-gray tint), `✎ 需修改` (with inline revision comments), or `✕ 拒绝`. Users can also accept or comment on an entire module directly (`✓ 接受本脉络` / `✎ 修改本脉络` in `按脉络` view, `✓ 接受本轮` / `✎ 修改本轮` in `按时间` view), or toggle `☑ 多选` (supporting `Shift+click` range selection and `全选本脉络`) to batch-apply decisions across any subset of cards. Every click and comment auto-saves immediately in local browser storage; when ready to continue editing, users click `AI 交接指令` in the top bar to copy a self-contained prompt with all revision notes and counts (or click `导出副本` whenever they want a standalone annotated HTML file to archive or share).
8. **Read saved HTML feedback & run the next round (Zero Markdown Export)**:
   - When the user says they have finished reviewing and synced `<review.html>`, run:
     ```bash
     python3 <tool_dir>/generate_diff.py --read-review <review.html>
     ```
   - Inspect the returned JSON summary:
     - **`approved` items**: Treat these passages as **confirmed/locked** — do not casually rewrite or alter them in the next round unless explicitly instructed.
     - **`revise` items**: Address every `✎ 需修改` item and its `comment`.
     - **`batch_revise_groups`**: When the user applied a shared revision comment across multiple related cards, treat each group as a single coordinated edit batch across all listed `note_ids`.
     - **`custom_notes` (Manual Notes & Pending Edits / 人工批注与待定修改)**:
       - Use `section`, `prefix`, `quote`, and `suffix` together to disambiguate the exact occurrence in the source file before evaluating or editing.
       - **Human-First Evaluation Gate (MANDATORY)**: Treat every `delete_proposal` (**考虑删除**) and `replace` (**考虑改写**) as a human consideration awaiting staff-advisor evaluation—never delete or overwrite blindly.
       - For `kind: "delete_proposal"` (**考虑删除**): First evaluate whether deleting `quote` breaks argument continuity, cross-references, terminology definitions, or sentence grammar. If safe, apply the deletion and explain the check in `notes.json`; if risky, **hold off on deleting**, state the specific risk clearly, and return options for human confirmation.
       - For `kind: "replace"` (**考虑改写**): First evaluate context coherence, terminology alignment, and surrounding syntax (LaTeX/Markdown/code). If sound, apply `replacement` accurately (preserving the human's exact wording without unrequested embellishment) and record it in `notes.json` (using `"round": "人工改写"` or the matching `thread`); if it creates tension with another section, flag the trade-off for human confirmation before overwriting.
       - For `kind: "comment"` (**人工批注**): Revise locally or respond according to `comment`.
       - For `kind: "deleted_ref"` (**引用已删旧文**): Look up `quote` in the pre-edit baseline rather than expecting it in the current file, and restore or revise per `comment` / `replacement`.
       - When regenerating with `--prev-review`, pass `--clear-custom-notes` once all `custom_notes` have been resolved (or `--resolve-custom-note <id>` for individual resolved IDs) so settled notes do not linger into the next round.
   - When generating the next round's HTML review panel, pass `--prev-review <review.html>` so previously `approved` items inherit their subtle light-gray mark automatically (on macOS, optionally pass `--reload-tab` to refresh the open browser tab in place):
     ```bash
     python3 <tool_dir>/generate_diff.py \
       --old <baseline_file> \
       --new <updated_file> \
       --notes <notes_r2.json> \
       --prev-review <review.html> \
       --strict \
       --reload-tab \
       -o <review_r2.html>
     ```

   - **Sidecar notes & anti-regression safeguard**: Store `notes.json` alongside the output HTML as a sidecar file (`<output_stem>.notes.json`, e.g. `review.notes.json`) rather than in `/tmp/`. When `--notes` is omitted, `generate_diff.py` automatically probes `<out>.notes.json` first and otherwise carries over `#margin-notes-data` / `#reusable-rules-data` from `--prev-review` (or an existing `-o` HTML) so curated notes and threads are never silently wiped. Under `--strict`, dropping from non-empty notes to empty notes exits with an error unless `--clear-notes` is explicitly passed.

## 3. Supported Formats & How `section` IDs Are Assigned

Prefer running `--list-sections` before writing `notes.json`. Behind the scenes, `generate_diff.py` normalizes documents via `load_document()` (pure Python 3.9+ stdlib for `.docx`, `.odt`, `.rtf`, `.html`, `.epub`, `.md`, `.tex`, `.rst`, `.adoc`, `.org`, `.txt`) and splits sections via `split_sections()`:

- **Word (`.docx` / `.doc`) & OpenDocument (`.odt`)**:
  - `.docx` is parsed natively via `zipfile` + `xml.etree.ElementTree` (headings from `Title`/`Subtitle`/`Heading 1..4`/`标题 1..4`/outline levels, bold/italic, lists, pipe tables; Word Track Changes `w:ins` kept and `w:del`/`w:moveFrom` excluded).
  - `.doc` (legacy binary) converts automatically via `textutil` (macOS built-in), `soffice`/`libreoffice`, or `antiword`.
  - Headings level 1–2 map to `sec-1`, `sec-2`, ...; content before the first heading is `sec-front`; unheaded long documents chunk every 10 paragraphs (`sec-1`, `sec-2`, ...).
- **Rich Text / Web / E-book (`.rtf`, `.html`, `.htm`, `.xhtml`, `.epub`)**:
  - Parsed into structured headings (`h1`/`h2`), lists, blockquotes, and tables; chapters in `.epub` follow OPF spine order. Sections follow the same `sec-front` / `sec-1`, `sec-2` rule.
- **Markdown / Quarto / Org / AsciiDoc / reST (`.md`, `.qmd`, `.rmd`, `.mdx`, `.org`, `.adoc`, `.rst`)**:
  - Splits on level-1 and level-2 headings (`# ` and `## ` after markup normalization).
  - Content before the first heading (if non-empty) is `sec-front`; headings become `sec-1`, `sec-2`, ...
  - **Watch out**: if the document starts with `# Document Title` followed by `## 1. Intro`, then `# Document Title` is `sec-1` and `## 1. Intro` is `sec-2`!
- **LaTeX (`.tex`, `.ltx`)**:
  - Splits inside `\begin{document}...\end{document}` on both `\section{...}` / `\section*{...}` (level 1, `第 N 节：...`) and `\subsection{...}` / `\subsection*{...}` (level 2, indented as `N.M ...` in the sidebar TOC).
  - Content/abstract before the first `\section` (if non-empty) is `sec-abstract`.
  - Subsequent `\section` and `\subsection` blocks become `sec-1`, `sec-2`, ... in reading order.
- **Plain Text (`.txt`, `.csv`, `.log`, etc.) & Optional PDF (`.pdf`)**:
  - Automatically decodes UTF-8 (`utf-8-sig`/`utf-8`), UTF-16 BOM, and GB18030/GBK. (`.pdf` uses `pdftotext` if installed.)
  - `<= 12` paragraphs -> single `sec-1`; `> 12` paragraphs -> 10-paragraph chunks `sec-1`, `sec-2`, ...
- **Cross-format comparison**: `--old` and `--new` may have different formats (e.g. `draft_v1.docx` vs `draft_v2.md`).

## 4. `--notes` JSON Schema

`notes.json` is a JSON array of note objects. See [`examples/sample_notes.json`](examples/sample_notes.json) for a full working example.

| Field | Required | Type | Description |
| :--- | :--- | :--- | :--- |
| `id` | Yes | `string` | Unique identifier across all notes (e.g. `"s2-style-1"`). Do not start curated IDs with `"rule-"` unless intended as a rule. Keep IDs stable across rounds so `--prev-review` inherits `approved` status cleanly. |
| `section` | Yes | `string` | Exact target `sec_id` (e.g. `"sec-2"`). Must exist in the aligned sections. |
| `file` | No | `string` | Optional file path or filename (e.g. `"dialogue-and-open-questions.qmd"`) for order-independent multi-file binding; resolves file-relative `section` (`"sec-4"`) automatically even if `--file` order changes. |
| `round` | Yes | `string` | Short category badge (e.g. `"语风精修"`, `"结构顺排"`, `"论证补强"`). |
| `kind` | Yes | `string` | One of `"style"`, `"mod"`, `"del"`, `"ins"`, `"move"`, `"method"`, `"data"`. |
| `title` | Yes | `string` | Concise summary of *this specific edit* (1 short line). |
| `anchors` | Yes* | `string[]` | 1–2 short exact substrings present in the rendered paragraph (before or after edit) so the UI binds this note to the exact paragraph. (*Required unless `diffAnchors` is provided.) |
| `diffAnchors` | No | `string[]` | Optional substrings matched strictly against the diff/changed snippet context. |
| `action` | Yes | `string` | Concrete, self-contained description of *original wording → revised wording* so reviewers can evaluate most edits directly from the margin note without repeatedly scanning the full body. **Never use vague boilerplate** (e.g., `局部措辞与衔接微调`). |
| `reason` | Yes | `string` | Specific editorial or argumentative intent behind this exact change. **Must be non-empty, concrete, and unique across all notes.** |
| `destination` | Conditional | `string` | Location status for in-place edits (e.g. `"保留原位"`). |
| `provenance` | **Yes for `del`/`ins`/`move`** | `string` | Explicit origin/destination (e.g. `"整段删除（不再保留）"`, `"全新撰写"`, `"已移入「二、……」"`, `"由「一、……」移入"`). |
| `jumpToNote` | Conditional | `string` | Legacy single target note `id` for cross-section moves. **Must be bidirectional**: if A has `"jumpToNote": "B"`, then B must link back to `"A"`. |
| `jumpToNotes` | **Yes for multi-target `move`/split/merge** | `array` | Array of target objects `[{"noteId": "B", "label": "核实移入：第 X 节 ↗"}]` (or note ID strings) enabling multi-destination verification. **Must be bidirectional**. |
| `thread` | Recommended | `string` | Shared thematic thread ID (e.g. `"thread-structure"`) grouping related edits across sections. **Split by logical edit unit / issue, NOT by AI session**: a single large revision session covering multiple distinct aspects (e.g., domain scope, preemption mechanism, terminology/redline cleanup) MUST be split into separate threads so the `修改脉络` view stays meaningful and scannable (never collapse an entire multi-aspect session into one thread). |
| `threadLabel` | Recommended | `string` | Human-readable name for the thread shown in `修改脉络` view. |
| `threadSummary` | Recommended | `string` | Cross-section synthesis explaining the overall arc of this thread. |

## 5. `--rules` JSON Schema (Optional Reusable Rules)

`rules.json` is a JSON array of rule objects used to classify recurring mechanical edits that do not have a specific curated note. See [`examples/sample_rules.json`](examples/sample_rules.json).

| Field | Required | Type | Description |
| :--- | :--- | :--- | :--- |
| `ruleId` | Yes | `string` | Must start with `"rule-"` (e.g. `"rule-de-jargon"`). **NEVER use `"rule-general-edit"`** (`--strict` rejects it). |
| `round` | Yes | `string` | Category label (e.g. `"语风精修"`). |
| `title` | Yes | `string` | Rule title. |
| `action` | Yes | `string` | What the mechanical pattern replaces/fixes. |
| `destination` | Yes | `string` | Typically `"保留原位"`. |
| `reason` | Yes | `string` | Why this recurring pattern is adjusted. |
| `strictDiffPatterns` | Matching* | `string[]` | Priority 1: substrings matched against the raw diff snippet (`diffText`). |
| `delPatterns` / `insPatterns` | Matching* | `string[]` | Priority 2: substrings matched against deleted text (`delCtx`) and/or inserted text (`insCtx`). |
| `patterns` | Matching* | `string[]` | Priority 3: substrings matched against the local edit window (`winCtx`). |
| `thread` / `threadLabel` / `threadSummary` | No | `string` | Optional thread grouping metadata. |

## 6. `--strict` Audit Rules (Do Not Violate)

`--strict` fails if `audit_notes_and_rules()` detects any of these issues:
1. Duplicate `id` in `notes.json`.
2. `section` points to a non-existent `sec_id`.
3. Missing required note fields (`title`, `round`, `kind`, `action`, or both `anchors` and `diffAnchors`), invalid `kind`, or common legacy/wrong keys (`type` instead of `kind`, `match` instead of `anchors`, non-string `provenance`).
4. Missing `reason` or two notes have identical `reason` text.
5. `kind` is `"del"`, `"ins"`, or `"move"` without a non-empty string `provenance`.
6. `jumpToNote` / `jumpToNotes` points to a missing note `id`, or is one-way (missing the reciprocal link on the target note).
7. Any rule in `rules.json` uses `"rule-general-edit"`, omits `ruleId`/`title`/`action`/`reason`/matching patterns, or uses wrong keys (`id`, `label`, `description`).

## 7. Quick Self-Test

Verify the repository works end-to-end on your machine:
```bash
python3 tests/smoke_test.py
```


### Multi-Target Relocation Verification (`jumpToNotes`)
- For any deletion, split, merge, or relocation affecting multiple locations, use `jumpToNotes: [{"noteId": "...", "label": "核实移入：第 X 节 ↗"}, ...]` on the card so every source and destination can be verified one by one (backward-compatible with single `jumpToNote`). `--strict` validates that all targets exist and form bidirectional links.

### Auto-Regenerate & Synchronize Footnotes/Notes After Every Edit
- **Synchronous footnote & margin-note alignment (MANDATORY)**: Whenever editing manuscript body prose, simultaneously check all in-text footnotes/annotations as well as all entries in `<output_stem>.notes.json`. Update any footnote or margin note that still quotes superseded wording or points to broken anchors before regenerating the diff.
- **Self-contained margin notes**: Each margin note must clearly state *original wording → revised wording → concrete intent* so reviewers can audit most changes directly from the right rail; reserve cross-section synthesis for `threadSummary` and never write vague filler like `局部措辞与衔接微调`.
- **Immediate diff regeneration**: During iterative human-AI collaboration, **immediately regenerate the target diff HTML after completing every edit** (passing `--prev-review <current_review.html>` to inherit review state and `--strict` to validate links), rather than waiting for the user to ask. Because the HTML persists the current view tab, filters, layout mode, right-rail scroll position, and pinned note across reloads, the user only needs to refresh their browser tab to inspect the update smoothly.
- **Optional macOS in-place tab reload (`--reload-tab`)**: Pass `--reload-tab` when regenerating an already-open review HTML on macOS to reload matching `file://` tabs inside already-running `Google Chrome`, `Safari`, `Arc`, or `Brave Browser` via AppleScript (never launches unopened browsers, never touches other tabs, and falls back gracefully with a hint on non-macOS systems or when Automation permission is absent).

### Version Check & Safe Upgrading
- Check the installed version or compare against the latest release:
  ```bash
  python3 <tool_dir>/generate_diff.py --version
  python3 <tool_dir>/generate_diff.py --check-update
  ```
- When the user asks you to update `ai-doc-diff` (for example, by pasting the one-click upgrade prompt from the HTML update reminder):
  1. Run `python3 <tool_dir>/generate_diff.py --upgrade` strictly inside the standalone tool directory—never modify the user's manuscript repository. (`--upgrade` automatically handles both Git clones via `git pull --ff-only` and non-Git ZIP installs via `https://diff.eunofield.com/ai-doc-diff.zip`.)
  2. Re-read `<tool_dir>/SKILL.md` and `<tool_dir>/CHANGELOG.md` so any new CLI flags, schema fields, or workflow changes take effect immediately in subsequent runs.
- Pass `--no-update-check` (or set `AI_DOC_DIFF_NO_UPDATE_CHECK=1`) if the user prefers completely offline runs without background version checks.
- **Privacy & Security Flags**:
  - `--include-local-path`: Embed the absolute local review HTML path inside `#doc-context-data` (omitted by default so shared review HTML files do not leak usernames or local directory structures).
  - `--allow-external-images`: Allow embedding local images outside the manuscript's parent directory (absolute paths or `../` traversal are blocked by default).
  - `--always-mathjax`: Force-load the pinned MathJax 3.2.2 CDN script (with SRI integrity hash) even when no math delimiters are detected (by default, MathJax is injected conditionally only when TeX/math content is present).
- **Visual Figure & Image Rendering**: LaTeX vector graphics (`tikzpicture` / `pgfpicture` / `circuitikz`, standalone or inside `figure`/`table`) and local images (`\includegraphics` in LaTeX, `![alt](path)` in Markdown; PNG/JPG/WebP/GIF/SVG/PDF) are automatically rendered and embedded as base64 data URIs inside the standalone HTML (with side-by-side `修改前` vs `修改后` visual diff when a figure changes, private disk caching under `~/.cache/ai-doc-diff/fig_cache`, and stdlib PDF-to-PNG fallback `pdftoppm` → `gs` → `sips` → optional `pypdfium2`). Pass `--no-render-figures` to disable figure rendering and show lightweight text placeholders instead.

### Version Checkpointing & Baseline Progression (Silent Git / Snapshot Protocol)
Most writers and researchers do not know `git` or `commit`, yet without periodic snapshots the diff baseline grows stale and forces them to re-review already-settled passages. AI assistants using `ai-doc-diff` should manage version checkpointing **silently in the background** using plain writing terminology:

1. **Plain-Language Terminology Rule**: When talking to non-technical users, use everyday writing terms—`本地版本存档` (local version archiving), `阶段存档` (stage archive), and `设为下一轮对比起点` (advance the diff starting point)—instead of exposing jargon like `git`, `commit`, `HEAD`, or commit SHAs (unless the user explicitly asks for technical details).
2. **First-Time Intake Check**: Before the first substantive revision in a manuscript folder, check whether a `.git` directory exists in the folder (or its parent project root):
   - **If `.git` already exists**: Check whether the working tree already has uncommitted user changes. If it does, ask the user in plain language whether to save those existing edits as a starting archive first so prior edits are not mixed into the AI's new round. Otherwise note the current archive as the starting baseline and proceed normally.
   - **If no `.git` exists**: By default, run `python3 <tool_dir>/generate_diff.py --init-baseline <manuscript_dir>` to automatically turn on purely local **本地版本存档** (initializes `.git`, writes `.gitignore`, and saves `初始版本存档`, never pushing to any remote), then briefly inform the user. If `git` is unavailable or the folder is unsuitable for `.git`, fall back to `.review-baselines/` snapshots.
   - **If the user agrees**: Initialize a local Git repository in the manuscript folder, add a `.gitignore` excluding temporary review artifacts (`*_notes*.json`, `*_rules*.json`, `*diff*.html`, `.DS_Store`, `~$*`, `*.aux`, `*.log`, `*.out`, `*.synctex.gz`), and save the pre-edit manuscript as the initial archive (`初始版本存档`). **Never push to any remote repository** unless explicitly asked.
   - **Non-Git Fallback** (e.g., a cloud-synced single Word/Markdown folder where `.git` is undesirable or declined): Copy a timestamped baseline into `.review-baselines/<stem>_<YYYYMMDD_HHMMSS><ext>` and compare rounds via `--old <baseline> --new <current>`.
3. **Stage Checkpointing & Milestone Archiving (Recommended over deletion)**: When the user confirms that a review round is finalized (for instance, by pasting the `阶段定稿 · 本地存档并设为下一轮对比起点` prompt from the review HTML's `AI 交接指令` modal or bottom `复制存档指令` banner):
   - Verify all intended edits are saved in the manuscript file(s).
   - Create a local **阶段存档** by staging **only the specific manuscript files edited in this round** (`git add <file1> <file2>` + `git commit -m "阶段定稿：<简短主题>"`, **never `git add -A`**, and never pushing; or save a new timestamped copy into `.review-baselines/` in non-Git mode).
   - **Archive the finalized review HTML instead of deleting it**: Pick a concise 4–8 character milestone name summarizing this round's changes and run:
     ```bash
     python3 <tool_dir>/generate_diff.py \
       --archive-milestone <review.html> \
       --milestone-label "<4–8 字阶段名称>" \
       --repo <repo_dir>
     ```
     This archives the finalized HTML into `<stem>.history/` (or a custom `--archive-dir`) with a lightweight `history.json` manifest and relative links only. Subsequent review HTMLs generated to `<review.html>` automatically detect `<stem>.history/history.json` and surface the **「历史版本 (N) ▾」** switcher (with cross-milestone comparison prompt generator and one-click `↩ 按此版本恢复` selective rollback inside archived views).
   - Advance the next round's diff starting point to this new archive so subsequent review HTMLs only highlight new edits. Keep a brief note of the original starting baseline so you can still generate a cumulative full-history diff whenever the user wants to review the whole arc.
4. **Review-Anchored Baseline & Cleanup Gate (MANDATORY)**:
   - **Never conflate engineering commits with human review**: A local `git commit` or intermediate snapshot is only a technical savepoint—it does **not** mean the user has read or approved those changes.
   - **Keep the baseline anchored until reviewed**: For any document whose current review HTML has not yet been reviewed and accepted by the user (unchecked, untouched, or still containing `✎ 需修改` / pending notes), **do not advance the comparison baseline**. All subsequent edits must be merged into a single cumulative diff starting from the last baseline the user *actually reviewed and accepted*. Advance the baseline only after the user explicitly confirms all notes are accepted (verified via `--read-review` or explicit confirmation).
   - **Cleanup & archival safety rule**: Only review HTML files (and sidecar `.notes.json`) whose changes have been **explicitly reviewed and accepted by the user** may be archived via `--archive-milestone` (or cleaned up if the user explicitly asks to delete them). Any unreviewed or partially accepted diff file must be preserved and explicitly flagged as unreviewed (`未审阅，保留`) during cleanup checks.

### Tool Feedback & Privacy Confirmation Protocol
Use the built-in anonymous feedback channel (`https://feedback.eunofield.com/api/v1/submit`, zero third-party deps) **only** for genuine tool defects—never for ordinary writing-style preferences or content disagreements.

1. **Precise Trigger Criteria**: Trigger only when the user asks why a diff or comparison document rendered abnormally, or when you determine the issue originates in `ai-doc-diff` itself (diff logic, format parsing, section alignment, layout/CSS, template behavior, or figure/math rendering). Do **not** trigger for wording preferences, editorial disagreements, or normal review comments.
2. **Mandatory 5-Step Sequence**:
   1. **Solve the immediate task first**: Fix or work around the user's issue so their writing workflow is unblocked.
   2. **Ask gently once**: After resolving the issue, briefly ask whether the user would like to submit an anonymized tool-level feedback report to the developer.
   3. **Draft strictly from minimal synthetic examples**: Never include manuscript sentences, document titles, real filenames, local paths, usernames, hostnames, emails, phone numbers, or API keys. Use simple placeholders such as `sample.md` or `table.docx`.
   4. **Always preview verbatim before sending (hard gate)**: Run `--feedback-draft` (never contacts the network) and display the complete JSON preview, `confirm_hash`, and privacy notice to the user verbatim:
      ```bash
      python3 <tool_dir>/generate_diff.py \
        --feedback-draft \
        --feedback-category <bug|layout|parser|template|ux|feature> \
        --feedback-title "<concise tool issue title>" \
        --feedback-summary "<sanitized description>" \
        --feedback-repro "<minimal synthetic example>" \
        --feedback-expected "<expected tool behavior>" \
        --feedback-doc-format <md|tex|docx|...> \
        --feedback-out <draft.json>
      ```
   5. **Submit ONLY after explicit user confirmation**: Only when the user explicitly agrees after viewing the preview, run `--feedback-submit` with the exact 12-char confirmation hash, then report the returned receipt ID (`FB-...`):
      ```bash
      python3 <tool_dir>/generate_diff.py \
        --feedback-submit \
        --feedback-file <draft.json> \
        --feedback-confirm <12-char-hash>
      ```
3. **Anti-Nagging Rule**: If the user declines once, or a similar issue has already been submitted in the current session, do **not** ask again.
4. **Offline / Disabled Fallback**: If `--no-feedback` or `AI_DOC_DIFF_NO_FEEDBACK=1` is set, or the network/server is unavailable, keep the sanitized draft text locally (or point to `https://feedback.eunofield.com/submit?project=ai-doc-diff`) without blocking the user's writing task.
5. **CLI Flags**: `--feedback-url` (or `AI_DOC_DIFF_FEEDBACK_URL`) overrides the endpoint for self-hosted/local testing (HTTPS required except `127.0.0.1`/`localhost`). Review HTML files also include a purely static `反馈建议` link next to the version number that never makes background requests.

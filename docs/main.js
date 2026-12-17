(function () {
  var STORAGE_KEY = "ai_doc_diff_site_lang";
  var PROMPTS = {
    zh: "请阅读 https://github.com/eunofield/ai-doc-diff 中的 SKILL.md，在本机独立工具目录克隆并配置好 ai-doc-diff（不要把工具文件混入我的文章仓库）。以后每次对我改写或润色各类文档（包括 Word .docx/.doc、Markdown、LaTeX、HTML、RTF、EPUB、TXT 等）后，先用 --list-sections 核对章节 ID，再严格按 SKILL.md 的格式生成 notes.json（及可选 rules.json），运行 --strict 质检通过后输出单文件 HTML 审校面板，并引导我打开审阅；收到我导出的 Markdown 审校意见后再按意见做下一轮修改与对照。",
    en: "Please read SKILL.md in https://github.com/eunofield/ai-doc-diff and clone/configure ai-doc-diff in a standalone local tool directory on this machine (do not mix tool files into my manuscript repo). Whenever you revise or polish any document for me (Word .docx/.doc, Markdown, LaTeX, HTML, RTF, EPUB, TXT, etc.), first run --list-sections to inspect exact section IDs, author notes.json (and optional rules.json) per SKILL.md, pass --strict validation to generate a single-file HTML review panel, and share the path so I can review and export Markdown comments for the next round."
  };

  var COPY = {
    zh: {
      page_title: "AI Doc Diff — 面向 AI 协作长文审校的单文件 HTML Diff 面板",
      nav_agent: "AI 接入",
      nav_formats: "支持格式",
      nav_features: "核心能力",
      nav_quickstart: "快速开始",
      hero_kicker: "Python 3.9+ 零第三方依赖 · MIT 开源",
      hero_title: "让 AI 改过的每一处文档，都一眼看清、逐条可核。",
      hero_subtitle: "专为 AI 协作改稿打造的单文件 HTML 审校工作台。全面支持 Word（.docx/.doc）、Markdown、LaTeX、HTML、RTF、EPUB 与纯文本，自动呈现在地左文右注、6 色意图荧光与去向由来跳转。",
      cta_demo: "在线体验交互 Demo ↗",
      cta_agent: "复制给 AI Agent",
      cta_template: "Use this template",
      preview_label: "示例审校面板 · 点击打开完整交互 Demo",
      mock_tag_1: "语风精修",
      mock_title_1: "去工程与几何隐喻",
      mock_prov_1: "位置：保留原位",
      mock_tag_2: "结构顺排",
      mock_title_2: "移入第二节统一讨论",
      mock_prov_2: "由来：由「一、变迁」移入 · 双向跳转 ↗",
      preview_footer_l: "行内标改 · 左右分栏 · 上下对照 · 按脉络顺序",
      preview_footer_r: "打开 Demo ↗",
      agent_eyebrow: "Agent-Native Setup",
      agent_title: "给 AI Agent 一键配置：把链接和指令发给它即可",
      agent_lead: "仓库根目录内置面向 Antigravity、Claude Code、Cursor、Codex 等工具的 SKILL.md 标准协议。对方无需手动学命令行参数，直接把下面的指令粘贴给自己的 AI Agent 即可完成独立部署与自动生成。",
      prompt_label: "发给 AI Agent 的标准配置指令",
      btn_copy: "复制指令",
      btn_copy_short: "复制",
      copied: "已复制 ✓",
      step1_title: "独立克隆、零依赖即用",
      step1_desc: "Agent 仅使用系统自带 Python 3.9+ 标准库即可运行，不污染用户自己的文章仓库。",
      step2_title: "先对齐章节，再严格质检",
      step2_desc: "先用 --list-sections 读取精准章节 ID，生成旁批后经 --strict 排查断链、重复理由或缺失去向。",
      step3_title: "逐条批注、一键回传闭环",
      step3_desc: "审阅者在浏览器勾选「符合意图 / 待调整」并写备注，导出 Markdown 发回 AI 进入下一轮修订。",
      formats_eyebrow: "Universal Input",
      formats_title: "容纳所有常见文档与文本形式",
      formats_lead: "不限于 Markdown：从 Microsoft Word 到学术 LaTeX、网页、电子书与多编码纯文本均可直接对照，甚至支持不同格式之间的跨格式比较。",
      fmt_word_t: "Microsoft Word",
      fmt_word_d: ".docx 纯标准库原生解析标题层级、加粗斜体、列表与表格，并按修订定稿语义保留 w:ins、排除 w:del；.doc 自动调用 textutil / LibreOffice / antiword。",
      fmt_odt_t: "开放文档与富文本",
      fmt_odt_d: ".odt 纯标准库解析；.rtf 内置中文 \\uN 与 \\ansicpg936 (GB18030) 解码，macOS 下亦可走 textutil 高保真提取。",
      fmt_web_t: "网页与电子书",
      fmt_web_d: ".html/.htm/.xhtml 自动剥离脚本样式并提取正文结构；.epub 按 OPF spine 章节顺序抽取全书正文。",
      fmt_md_t: "Markdown 与 LaTeX",
      fmt_md_d: ".md/.qmd 支持子标题、引用、列表、表格与公式保护；.tex 完整渲染参考文献引用、图表、表格、列表与 MathJax。",
      fmt_tech_t: "技术文档标记",
      fmt_tech_d: "自动识别 reStructuredText、AsciiDoc 与 Org-mode 标题并映射为统一结构化分节。",
      fmt_txt_t: "纯文本、PDF 与跨格式",
      fmt_txt_d: "纯文本自动兼容 UTF-8 / UTF-16 / GB18030（无标题长文自动每 10 段分节）；安装 pdftotext 可对照 .pdf；支持 .docx 与 .md 跨格式对照。",
      feat_eyebrow: "Review Workbench",
      feat_title: "为长文深度审校设计的符号与交互体系",
      feat1_b: "三视图对照",
      feat1_t: "连续手稿排版，不把文章切碎",
      feat1_d: "支持「行内标改」「左右分栏」「上下对照」切换；保持连续阅读体验，精确高亮发生增删改的字词句（同节纯移位段落不误标亮）。",
      feat2_b: "6 色荧光 + 双轨旁批",
      feat2_t: "「按文章顺序」与「按脉络顺序」",
      feat2_d: "冷暖交替 6 色序列一一绑定高亮正文与右栏卡片；可按修改脉络重排旁批（附跨章 threadSummary 总述），用 ↑/↓ 或 [/] 快速巡检。",
      feat3_b: "去向与由来",
      feat3_t: "大段删改与跨节移位双向跳转",
      feat3_d: "整段删除明确写清去向，全新撰写写明由来；跨节移位双方互填 jumpToNote 后支持一键直达核实，并弹出「↩ 返回原处」按钮。",
      feat4_b: "--strict 质检",
      feat4_t: "堵死 AI 敷衍、漏项与断链",
      feat4_d: "自动拦截重复旁注 ID、无效 section、空理由或重复理由、大段增删移位缺 provenance、单向断链跳转以及 rule-general-edit 兜底卡。",
      qs_eyebrow: "CLI Reference",
      qs_title: "三行命令快速上手",
      cmd1_t: "Word (.docx / .doc)",
      cmd2_t: "Markdown / 跨格式",
      cmd3_t: "Git 提交区间对照",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (MIT License)",
      footer_demo: "在线 Demo"
    },
    en: {
      page_title: "AI Doc Diff — Single-File HTML Diff & Margin-Note Review Panel",
      nav_agent: "AI Setup",
      nav_formats: "Formats",
      nav_features: "Features",
      nav_quickstart: "Quickstart",
      hero_kicker: "Python 3.9+ Stdlib Only · MIT License",
      hero_title: "See every AI edit clearly, verified line by line.",
      hero_subtitle: "A single-file HTML review workbench built for AI-assisted editing. Supports Word (.docx/.doc), Markdown, LaTeX, HTML, RTF, EPUB, and plain text with margin notes, 6-color intent highlights, and provenance jumps.",
      cta_demo: "Open Interactive Demo ↗",
      cta_agent: "Copy AI Agent Prompt",
      cta_template: "Use this template",
      preview_label: "Sample Review Panel · Click to open live interactive demo",
      mock_tag_1: "Style Polish",
      mock_title_1: "Remove AI metaphors",
      mock_prov_1: "Location: In-place",
      mock_tag_2: "Structure",
      mock_title_2: "Moved into Section 2",
      mock_prov_2: "Origin: From Section 1 · Two-way jump ↗",
      preview_footer_l: "Inline Diff · Side-by-Side · Top-Bottom · Thread Order",
      preview_footer_r: "Launch Demo ↗",
      agent_eyebrow: "Agent-Native Setup",
      agent_title: "One-prompt AI Agent setup: share the link and let your agent configure it",
      agent_lead: "The repository includes SKILL.md for Antigravity, Claude Code, Cursor, Codex, and similar agents. Recipients never need to memorize CLI flags—just paste the prompt below to their AI Agent.",
      prompt_label: "Copyable prompt for your AI Agent",
      btn_copy: "Copy Prompt",
      btn_copy_short: "Copy",
      copied: "Copied ✓",
      step1_title: "Isolated clone, zero pip install",
      step1_desc: "Runs on Python 3.9+ standard library alone without polluting the user's manuscript repository.",
      step2_title: "Inspect sections, pass --strict",
      step2_desc: "Runs --list-sections to lock exact section IDs, then validates notes/rules against --strict before output.",
      step3_title: "Review in browser, export loop",
      step3_desc: "Reviewers mark cards Approved / Needs Revision, add notes, and export Markdown back to the AI for the next pass.",
      formats_eyebrow: "Universal Input",
      formats_title: "Supports every common document & text format",
      formats_lead: "Beyond Markdown: compare Microsoft Word, LaTeX, HTML, EPUB, RTF, ODT, technical markup, and multi-encoding plain text—even across different formats.",
      fmt_word_t: "Microsoft Word",
      fmt_word_d: "Native stdlib .docx parser extracts headings, bold/italic, lists, tables, and Track Changes (w:ins kept, w:del excluded); .doc converts via textutil / LibreOffice / antiword.",
      fmt_odt_t: "ODT & Rich Text",
      fmt_odt_d: "Native stdlib .odt parser; .rtf handles Unicode \\uN and codepages (incl. GB18030) or macOS textutil.",
      fmt_web_t: "Web & E-books",
      fmt_web_d: ".html/.htm/.xhtml strips scripts/styles and preserves clean structure; .epub reads chapters in OPF spine order.",
      fmt_md_t: "Markdown & LaTeX",
      fmt_md_d: ".md/.qmd renders subheadings, quotes, lists, pipe tables, and math; .tex renders refs, citations, figures, tables, lists, and MathJax.",
      fmt_tech_t: "Technical Markup",
      fmt_tech_d: "Normalizes reStructuredText (.rst), AsciiDoc (.adoc), and Org-mode (.org) headings into structured sections.",
      fmt_txt_t: "Plain Text, PDF & Cross-Format",
      fmt_txt_d: "Auto-decodes UTF-8, UTF-16 BOM, and GB18030 (auto-chunks long unheaded text every 10 paragraphs); supports .pdf via pdftotext and cross-format diffs like .docx vs .md.",
      feat_eyebrow: "Review Workbench",
      feat_title: "Built for deep long-form editorial verification",
      feat1_b: "Three Diff Views",
      feat1_t: "Continuous manuscript reading",
      feat1_d: "Switch between Inline, Side-by-Side, and Top-Bottom views without shattering paragraphs; highlights exact token-level changes.",
      feat2_b: "6-Color Highlights & Dual Rail",
      feat2_t: "Document Order vs. Thread Order",
      feat2_d: "Alternating warm/cool 6-color sequence binds highlights to margin cards; reorder by cross-section threadSummary and navigate with ↑/↓ or [/].",
      feat3_b: "Provenance & Two-Way Jumps",
      feat3_t: "Track deletions, new paragraphs, and moves",
      feat3_d: "Every deletion, insertion, and cross-section move states where it came from or went, with bidirectional jumpToNote links and a floating Return button.",
      feat4_b: "--strict Audit Gate",
      feat4_t: "Zero broken links or vague notes",
      feat4_d: "Rejects duplicate IDs, unknown sections, empty/repeated reasons, missing provenance, one-way jumpToNote links, and rule-general-edit fallbacks.",
      qs_eyebrow: "CLI Reference",
      qs_title: "Quickstart commands",
      cmd1_t: "Word (.docx / .doc)",
      cmd2_t: "Markdown / Cross-Format",
      cmd3_t: "Git Commit Range",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (MIT License)",
      footer_demo: "Live Demo"
    }
  };

  var currentLang = "zh";

  function applyLang(lang) {
    if (!COPY[lang]) lang = "zh";
    currentLang = lang;
    var dict = COPY[lang];
    document.documentElement.lang = lang === "zh" ? "zh-Hans" : "en";
    document.title = dict.page_title;

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      if (key && dict[key] !== undefined) {
        nodes[i].textContent = dict[key];
      }
    }

    var promptEl = document.getElementById("agent-prompt-text");
    if (promptEl) promptEl.textContent = PROMPTS[lang];

    var btns = document.querySelectorAll(".lang-option");
    for (var j = 0; j < btns.length; j++) {
      var active = btns[j].getAttribute("data-lang") === lang;
      btns[j].classList.toggle("is-active", active);
      btns[j].setAttribute("aria-pressed", active ? "true" : "false");
    }

    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (_) {}
  }

  function initLang() {
    var params = new URLSearchParams(window.location.search);
    var qLang = params.get("lang");
    var saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch (_) {}
    var initial = (qLang === "en" || qLang === "zh") ? qLang : ((saved === "en" || saved === "zh") ? saved : "zh");
    applyLang(initial);

    var btns = document.querySelectorAll(".lang-option");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        applyLang(this.getAttribute("data-lang"));
      });
    }
  }

  function copyText(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone, function () {
        fallbackCopy(text, onDone);
      });
    } else {
      fallbackCopy(text, onDone);
    }
  }

  function fallbackCopy(text, onDone) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      onDone();
    } catch (_) {}
    document.body.removeChild(ta);
  }

  function initCopyButtons() {
    var buttons = document.querySelectorAll("[data-copy-target]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function () {
        var btn = this;
        var target = document.getElementById(btn.getAttribute("data-copy-target"));
        if (!target) return;
        var key = btn.getAttribute("data-i18n") || "btn_copy";
        copyText(target.textContent, function () {
          btn.textContent = COPY[currentLang].copied;
          setTimeout(function () {
            btn.textContent = COPY[currentLang][key] || COPY[currentLang].btn_copy;
          }, 1600);
        });
      });
    }
  }

  initLang();
  initCopyButtons();
})();

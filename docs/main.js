(function () {
  var STORAGE_KEY = "ai_doc_diff_site_lang";
  var PROMPTS = {
    zh: "请阅读 https://github.com/eunofield/ai-doc-diff 中的 SKILL.md，在本机独立工具目录克隆并配置好 ai-doc-diff（不要把工具文件混入我的文章仓库）。以后每次对我改写或润色各类文档（包括 Word .docx/.doc、Markdown、LaTeX、HTML、RTF、EPUB、TXT 等）后，先用 --list-sections 核对章节 ID，再严格按 SKILL.md 的格式生成 notes.json（及可选 rules.json），运行 --strict 质检通过后输出单文件 HTML 审校面板，并引导我打开审阅；当我在网页中标记「✓ 已认可」/「✎ 待调整」并点击「💾 保存」后，请用 --read-review 读取这份 HTML 中的审阅意见（不要随意改动已认可段落），修改完成后通过 --prev-review 继承审阅状态生成新一轮审校页。",
    en: "Please read SKILL.md in https://github.com/eunofield/ai-doc-diff and clone/configure ai-doc-diff in a standalone local tool directory on this machine (do not mix tool files into my manuscript repo). Whenever you revise or polish any document for me (Word .docx/.doc, Markdown, LaTeX, HTML, RTF, EPUB, TXT, etc.), first run --list-sections to inspect exact section IDs, author notes.json (and optional rules.json) per SKILL.md, pass --strict validation to generate a single-file HTML review panel, and share the path so I can review it. After I mark notes as Approved or Needs Revision and click Save inside the HTML file, run --read-review on that saved HTML to read my feedback (keeping approved passages intact), then pass --prev-review when generating the next round."
  };

  var SCENARIOS = {
    zh: [
      "请帮我润色/修改《文件名》，改完后用 ai-doc-diff 生成带修改理由和修改脉络的 HTML 审校页发给我。",
      "请用 ai-doc-diff 把《文件名》从上次定稿节点到当前最新草稿的累计改动生成一份审校页，按修订轮次与修改脉络整理好。",
      "请用 ai-doc-diff 对比《原稿.docx》和《新稿.docx》，为主要改动写清修改理由和跨节脉络，输出单个 HTML 文件方便我发给同事/导师审阅。",
      "我已经在审校页里标记了「✓ 已认可」和「✎ 待调整」意见并保存了 HTML，请用 --read-review 读取这份审校页，保留已认可段落不变、只按待调整意见继续修改，并用 --prev-review 生成新一轮审校页。"
    ],
    en: [
      "Please polish/revise <filename>, then use ai-doc-diff to generate a single-file HTML review page with clear margin reasons and revision threads.",
      "Use ai-doc-diff to generate a cumulative review page for <filename> from our last committed milestone to the current draft, organized by revision rounds and threads.",
      "Use ai-doc-diff to compare <old.docx> and <new.docx>, explain the key changes and cross-section themes in margin notes, and export a single HTML file I can share with colleagues or my advisor.",
      "I have marked Approved / Needs Revision notes and saved the HTML review file. Please run --read-review on it, keep approved passages untouched, revise only the items needing adjustment, and pass --prev-review for the next round."
    ]
  };

  var COPY = {
    zh: {
      page_title: "AI Doc Diff：让 AI 改过的每一处文档都清晰可核",
      nav_howto: "怎么用",
      nav_features: "审校体验",
      nav_formats: "支持格式",
      nav_handoff: "协作交接",
      nav_developers: "命令行",
      hero_title: "让 AI 改过的每一处文档，都一眼看清、逐条可核。",
      hero_subtitle: "把修改前后的 Word、Markdown、LaTeX、网页或 PDF 变成一份双击即看的单文件 HTML：左边对照正文，右边看清理由，审完直接存回同一份网页。",
      cta_demo: "打开完整交互示例 ↗",
      cta_howto: "30 秒交给 AI 配好 ↓",
      wb_filename: "draft_review.html",
      wb_hint: "试试点击右侧「✓ 已认可」或「✎ 待调整」",
      wb_saved: "💾 已保存",
      wb_dirty: "💾 有未保存改动 ●",
      wb_open_full: "体验完整演示 ↗",
      wb_sec_heading: "一、城市公共图书馆与数字阅读",
      wb_p1_del: "在信息洪流的持续冲击下，城市公共图书馆作为知识存储与文化传承的底层引擎",
      wb_p1_ins: "随着数字媒介的普及，城市公共图书馆在知识积累与公共文化服务中的定位正在发生变化。",
      wb_p2_ins: "然而，算法推送与碎片化界面也使深度阅读变得愈发困难，这恰恰凸显了安静公共空间的价值。",
      mock_title_1: "去掉生硬的比喻说法",
      mock_reason_1: "「底层引擎」带有明显的 AI 套话感，改为直白平实的表述更贴合原文语风。",
      mock_title_2: "移入第二节统一讨论",
      mock_reason_2: "由来：由「一、变迁」移入。该段聚焦注意力分散，与第二节的安静空间论证衔接更紧。",
      wb_btn_approve: "✓ 已认可",
      wb_btn_revise: "✎ 待调整",
      wb_memo_ph: "写下修改意见，保存后由 AI 直接读取…",
      howto_title: "不需要懂代码，把下面这段话发给你的 AI 助手就行",
      howto_lead: "只要你使用的是能读写本地文件的 AI 助手（Antigravity、Claude Code、Cursor、Codex 等），把下面这段指令发给它即可自动完成配置。",
      prompt_label: "首次配置指令（发给 AI 助手一次即可）",
      prompt_hint: "工具会独立装在专用目录，零第三方依赖，不会弄乱你的文章仓库。无需看懂其中的参数名，原样复制发给 AI 助手即可。",
      btn_copy: "复制指令",
      btn_copy_short: "复制",
      copied: "已复制 ✓",
      loop_title: "配好之后，日常怎样在网页里和 AI 持续配合？",
      loop_lead: "长文改稿往往不止一轮。整个审阅与反馈过程都在同一份 HTML 里完成，不需要来回复制粘贴，也不用另行导出 Markdown。",
      loop1_title: "AI 改稿并生成审校页",
      loop1_desc: "照常让 AI 润色或修改文稿，改完后它会交给你一份单文件 HTML。双击用浏览器打开，左边看正文标改，右边看每一处的修改理由与跨节脉络。",
      loop2_title: "在网页里逐条表态",
      loop2_desc: "满意的改动点「✓ 已认可」，正文和卡片会自动变为极浅的灰底，既留着确认印记，又让视线集中在还没审完的彩色高亮上；不满意的点「✎ 待调整」，直接在卡片里写意见。",
      loop3_title: "点「💾 保存」写回同一份 HTML",
      loop3_desc: "审完一轮（或先审完一部分）后，点顶栏的「💾 保存」，全部表态与批注会直接存入这份网页本身。你可以把它交给 AI，也可以直接发给合作者或导师查看。",
      loop4_title: "交给 AI 续改，多轮延续不返工",
      loop4_desc: "告诉 AI 读取这份已保存的 HTML。AI 会保留你已认可的段落不轻易重改，只按待调整意见继续修改；新一轮审校页也会继承上一轮的浅灰印记，只需复核新改动的彩色部分。",
      usage_title: "配置好以后，按场景直接这样吩咐 AI",
      use1_tab: "改稿出审校页",
      use2_tab: "多轮累计复盘",
      use3_tab: "两份文件交接",
      use4_tab: "读意见续改",
      feat_title: "打开一个网页，像审阅纸质清样一样专注",
      feat_lead: "为长文多轮修改设计，减少界面干扰，把取舍交给作者。",
      feat1_t: "连续手稿与三种对照视图",
      feat1_d: "随时在「行内标改」「左右分栏」「上下对照」间切换，不把正文切碎成零散卡片；仅高亮真正改动的字词句，删除统一采用红色删除线，同节纯移位段落不误报。",
      feat2_t: "6 色荧光旁注，已认可的自动变浅灰",
      feat2_d: "6 种高辨识荧光色把正文改动与右栏理由一一对应，搜索、修改阶段筛选与三视角切换全部收进单行顶栏；标记「✓ 已认可」后正文与卡片同步变为浅灰，多轮修改时只盯剩余彩色高亮即可。",
      feat3_t: "整段增删与跨节移位双向跳转",
      feat3_d: "凡涉及整段删除、全新撰写或跨节挪动，卡片都会明确标出去向与由来；点击直达目标段落核实，并自动弹出「↩ 返回原处」按钮，长文对照不迷路。",
      feat4_t: "单文件自保存与严格质检",
      feat4_d: "点「💾 保存」将全部状态与意见写回同一份 HTML，下一轮通过 --read-review 提取意见、--prev-review 继承已认可印记；生成前默认支持 --strict 质检，查出空泛理由与失效跳转。",
      formats_title: "平时写文章用的文件，几乎都能直接对照",
      formats_lead: "纯 Python 标准库解析，无需安装复杂依赖；也支持把 Word 原稿和 Markdown 改稿放在一起跨格式比较。",
      fmt_word_t: "Microsoft Word",
      fmt_word_d: "原生解析标题层级、加粗斜体、列表和表格，自动按修订定稿读取内容（保留插入、排除已删）。",
      fmt_md_t: "笔记与学术论文",
      fmt_md_d: "完整支持 Markdown / Quarto 与 LaTeX，保留公式（MathJax 渲染）、图表、表格与交叉引用。",
      fmt_odt_t: "其他办公与富文本",
      fmt_odt_d: "兼容 LibreOffice、WPS 与 Mac 文本编辑导出的文件，自动处理中文编码不乱码。",
      fmt_web_t: "网页与电子书",
      fmt_web_d: "自动剥离脚本与样式噪音，按章节顺序提取干净正文进行对照。",
      fmt_tech_t: "技术文档与知识库",
      fmt_tech_d: "自动识别章节结构并规范化分节，支持与任意其他格式交叉对照。",
      fmt_txt_t: "纯文本、PDF 与跨格式",
      fmt_txt_d: "自动识别 UTF-8、UTF-16 与 GB18030，无标题长文自动分段；本机有 pdftotext 时可直接对比 PDF。",
      handoff_title: "不只审校 AI 改稿，也适合发给合作者、导师或编辑",
      handoff_lead: "不必配置 Git，也不必另写长篇交接邮件。把两份文稿打包成一份自包含 HTML 发给对方，双击就能看到正文标改、修改理由与你的全部审阅批注。",
      ho1_t: "不依赖 Git，拿到两份文件就能比",
      ho1_d: "日常写作可结合 Git 追踪多轮历史，临时交接直接放入新旧两份文件即可生成。",
      ho2_t: "发过去就能直接打开",
      ho2_d: "对方无需安装任何软件或插件，浏览器双击即可查看，审阅后点「💾 保存」原文件发回即可。",
      ho3_t: "改动、理由与评审意见合在一处",
      ho3_d: "哪些已认可、哪些待调整一目了然，既能逐段核对，也能切到「修改脉络」快速把握整体意图。",
      dev_title: "开发者参考：手动命令行用法",
      dev_lead: "普通用户把上方配置指令发给 AI 助手即可，无需手动敲命令。需要 Python 3.9+，零第三方依赖。",
      dev_toggle: "展开查看命令行示例（含读取审阅意见与延续上一轮状态）",
      cmd1_t: "Word / 本地文件对照",
      cmd2_t: "读取已保存意见并进入下一轮",
      cmd3_t: "Git 提交区间对照",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (MIT 开源)",
      footer_demo: "在线交互示例",
      footer_skill: "AI 使用协议 (SKILL.md)"
    },
    en: {
      page_title: "AI Doc Diff: Verify Every AI Edit in One Standalone HTML",
      nav_howto: "How to Use",
      nav_features: "Experience",
      nav_formats: "Formats",
      nav_handoff: "Handoff",
      nav_developers: "CLI",
      hero_title: "See every AI edit clearly, verified line by line.",
      hero_subtitle: "Turn any before-and-after Word, Markdown, LaTeX, web page, or PDF into one double-click HTML proofsheet: inline diffs on the left, margin reasons on the right, saved right back into the same file.",
      cta_demo: "Open Interactive Demo ↗",
      cta_howto: "Set up with AI in 30 seconds ↓",
      wb_filename: "draft_review.html",
      wb_hint: "Try clicking Approved or Revise on the right",
      wb_saved: "💾 Saved",
      wb_dirty: "💾 Unsaved edits ●",
      wb_open_full: "Full Demo ↗",
      wb_sec_heading: "1. Public Libraries & Digital Reading",
      wb_p1_del: "Under the relentless tide of information, public libraries serve as the foundational engine of knowledge",
      wb_p1_ins: "As digital media spreads, the role of public libraries in knowledge preservation and civic culture is shifting.",
      wb_p2_ins: "Yet algorithmic feeds and fragmented screens make deep reading harder, highlighting the value of quiet public space.",
      mock_title_1: "Replace stiff AI metaphor",
      mock_reason_1: "Swapped the generic 'foundational engine' phrasing for direct prose that matches the manuscript's tone.",
      mock_title_2: "Moved into Section 2",
      mock_reason_2: "Origin: Moved from Section 1. Focuses on attention fragmentation, fitting the quiet-space argument in Section 2.",
      wb_btn_approve: "✓ Approved",
      wb_btn_revise: "✎ Revise",
      wb_memo_ph: "Add feedback for your AI or collaborator…",
      howto_title: "No coding required: send this one prompt to your AI assistant",
      howto_lead: "If your AI assistant can read and write local files (Antigravity, Claude Code, Cursor, Codex, etc.), paste the prompt below once to set everything up automatically.",
      prompt_label: "One-time setup prompt for your AI assistant",
      prompt_hint: "The tool installs into an isolated local directory with zero third-party packages, keeping your manuscript repo clean. Copy and send as-is.",
      btn_copy: "Copy Prompt",
      btn_copy_short: "Copy",
      copied: "Copied ✓",
      loop_title: "How you and your AI work together across rounds",
      loop_lead: "Long-form editing rarely finishes in one pass. Your review decisions and revision notes stay inside the same HTML file from round to round, with no Markdown export or copy-paste.",
      loop1_title: "AI revises and builds the review page",
      loop1_desc: "Ask your AI to edit your draft as usual. It hands you a single HTML file: double-click to inspect highlighted edits on the left and margin reasons on the right.",
      loop2_title: "Mark each edit inside the page",
      loop2_desc: "Click Approved on edits you like and both the text highlight and card fade to subtle light gray, keeping your focus on remaining colored edits. Click Revise to jot down feedback inline.",
      loop3_title: "Click Save to write back into the same HTML",
      loop3_desc: "When you finish a pass (or pause partway), click Save in the top bar. All statuses and comments save right into the HTML file, ready for your AI or a colleague.",
      loop4_title: "Continue to the next round without losing progress",
      loop4_desc: "Tell your AI to read the saved HTML. It keeps approved passages untouched and revises only flagged items, while the next review page inherits your light-gray approval marks.",
      usage_title: "Everyday prompts once set up",
      use1_tab: "Review AI Edits",
      use2_tab: "Cumulative Git Diff",
      use3_tab: "Two-File Handoff",
      use4_tab: "Apply Saved Feedback",
      feat_title: "Open one page and review like a clean paper proof",
      feat_lead: "Built for multi-round long-form revision, keeping full control in the author's hands.",
      feat1_t: "Continuous manuscript across three views",
      feat1_d: "Switch freely between Inline, Side-by-Side, and Top-Bottom views without breaking paragraphs into disconnected cards. Only real word-level edits are highlighted, with red strikethrough for deletions.",
      feat2_t: "Six-color margin notes; approved edits fade to gray",
      feat2_d: "Six distinct highlight colors pair body edits with right-rail reasons while search, stage filters, and view switches live cleanly in one top bar. Marking an edit Approved fades both body and card to subtle gray.",
      feat3_t: "Two-way jump verification for moves & large edits",
      feat3_d: "Whole-paragraph deletions, new additions, and cross-section moves state their exact origin or destination. Click to jump directly to the target paragraph and return with one click.",
      feat4_t: "Single-file self-save & strict note auditing",
      feat4_d: "Click Save to embed all review state right into the HTML file. Use --read-review for AI parsing, --prev-review to carry light-gray approvals into the next round, and --strict to catch vague notes or broken links.",
      formats_title: "Compare almost any document you already write in",
      formats_lead: "Pure Python standard library with zero external packages, including cross-format comparisons like Word vs. Markdown.",
      fmt_word_t: "Microsoft Word",
      fmt_word_d: "Native parsing for headings, bold/italic, lists, tables, and final Track Changes text.",
      fmt_md_t: "Notes & Academic Papers",
      fmt_md_d: "Full Markdown / Quarto and LaTeX support with MathJax equations, figures, tables, and cross-references.",
      fmt_odt_t: "Office & Rich Text",
      fmt_odt_d: "Reads LibreOffice, WPS, and Apple TextEdit documents cleanly with full Unicode and Chinese support.",
      fmt_web_t: "Web Pages & E-books",
      fmt_web_d: "Strips scripts and layout noise, keeping clean chapter structure in spine order.",
      fmt_tech_t: "Technical Docs & Wikis",
      fmt_tech_d: "Normalizes reStructuredText, AsciiDoc, and Org headings into aligned sections.",
      fmt_txt_t: "Plain Text, PDF & Cross-Format",
      fmt_txt_d: "Auto-detects UTF-8, UTF-16, and GB18030 (auto-chunking long unheaded drafts); compares PDF when pdftotext is available.",
      handoff_title: "Not just for AI drafts: a clean handoff file for any team",
      handoff_lead: "No Git setup and no long handoff email. Package old and new drafts plus every rationale and review comment into one self-contained HTML file.",
      ho1_t: "No Git required for quick comparisons",
      ho1_d: "Works with Git commit ranges for multi-round history, or standalone with any two files.",
      ho2_t: "Zero-setup double-click review",
      ho2_d: "Reviewers need no plugins or software. Open in any browser, mark feedback, click Save, and send the same file back.",
      ho3_t: "Edits, reasons, and decisions in one place",
      ho3_d: "Approved and pending items are visible at a glance, whether reading in document order or by revision thread.",
      dev_title: "For developers: manual command-line usage",
      dev_lead: "Skip this section if you sent the setup prompt to your AI assistant. Requires Python 3.9+ with zero third-party packages.",
      dev_toggle: "Show CLI examples (including --read-review & --prev-review)",
      cmd1_t: "Word / Local Files",
      cmd2_t: "Read Saved Review & Next Round",
      cmd3_t: "Git Commit Range",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (MIT License)",
      footer_demo: "Interactive Demo",
      footer_skill: "AI Protocol (SKILL.md)"
    }
  };

  var currentLang = "zh";
  var currentScenario = 0;
  var wbDirty = false;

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

    var phNodes = document.querySelectorAll("[data-i18n-placeholder]");
    for (var p = 0; p < phNodes.length; p++) {
      var pKey = phNodes[p].getAttribute("data-i18n-placeholder");
      if (pKey && dict[pKey] !== undefined) {
        phNodes[p].setAttribute("placeholder", dict[pKey]);
      }
    }

    var promptEl = document.getElementById("agent-prompt-text");
    if (promptEl) promptEl.textContent = PROMPTS[lang];

    var scEl = document.getElementById("scenario-prompt-text");
    if (scEl) scEl.textContent = SCENARIOS[lang][currentScenario] || SCENARIOS[lang][0];

    var savePill = document.getElementById("wb-save-pill");
    if (savePill) {
      savePill.textContent = wbDirty ? dict.wb_dirty : dict.wb_saved;
    }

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

  function initHeaderScroll() {
    var header = document.getElementById("site-header");
    if (!header) return;
    function sync() {
      header.classList.toggle("is-scrolled", window.scrollY > 12);
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
  }

  function initWorkbenchPreview() {
    var state = { "1": "", "2": "" };
    var savePill = document.getElementById("wb-save-pill");

    function markDirty() {
      wbDirty = true;
      if (savePill) {
        savePill.classList.add("is-dirty");
        savePill.textContent = COPY[currentLang].wb_dirty;
      }
    }

    function renderTarget(id) {
      var st = state[id] || "";
      var scope = document.querySelector('[data-wb-scope="' + id + '"]');
      var note = document.querySelector('[data-wb-note="' + id + '"]');
      var memo = document.querySelector('[data-wb-memo="' + id + '"]');
      if (scope) scope.classList.toggle("is-approved", st === "approved");
      if (note) {
        note.classList.toggle("is-approved", st === "approved");
        note.classList.toggle("is-revise", st === "revise");
        var okBtn = note.querySelector('[data-wb-act="approve"]');
        var revBtn = note.querySelector('[data-wb-act="revise"]');
        if (okBtn) okBtn.classList.toggle("is-approved-on", st === "approved");
        if (revBtn) revBtn.classList.toggle("is-revise-on", st === "revise");
      }
      if (memo) memo.classList.toggle("is-open", st === "revise");
    }

    var actBtns = document.querySelectorAll("[data-wb-act]");
    for (var i = 0; i < actBtns.length; i++) {
      actBtns[i].addEventListener("click", function () {
        var id = this.getAttribute("data-wb-target");
        var act = this.getAttribute("data-wb-act");
        var next = act === "approve" ? "approved" : "revise";
        state[id] = state[id] === next ? "" : next;
        renderTarget(id);
        markDirty();
        if (state[id] === "revise") {
          var input = document.querySelector('[data-wb-memo="' + id + '"] input');
          if (input) input.focus();
        }
      });
    }
  }

  function initScenarioTabs() {
    var tabs = document.querySelectorAll(".scenario-tab");
    var out = document.getElementById("scenario-prompt-text");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () {
        var idx = parseInt(this.getAttribute("data-scenario"), 10) || 0;
        currentScenario = idx;
        for (var j = 0; j < tabs.length; j++) {
          var active = j === idx;
          tabs[j].classList.toggle("is-active", active);
          tabs[j].setAttribute("aria-selected", active ? "true" : "false");
        }
        if (out) out.textContent = SCENARIOS[currentLang][idx] || SCENARIOS[currentLang][0];
      });
    }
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

  initHeaderScroll();
  initWorkbenchPreview();
  initScenarioTabs();
  initLang();
  initCopyButtons();
})();

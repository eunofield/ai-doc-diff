(function () {
  var STORAGE_KEY = "ai_doc_diff_site_lang";
  var PROMPTS = {
    zh: "请阅读 https://github.com/eunofield/ai-doc-diff 中的 SKILL.md，在本机独立工具目录克隆并配置好 ai-doc-diff（不要把工具文件混入我的文章仓库）。以后每次对我改写或润色各类文档（包括 Word .docx/.doc、Markdown、LaTeX、HTML、RTF、EPUB、TXT 等）后，先用 --list-sections 核对章节 ID，再严格按 SKILL.md 的格式生成 notes.json（及可选 rules.json），运行 --strict 质检通过后输出单文件 HTML 审校面板，并引导我打开审阅；收到我导出的 Markdown 审校意见后再按意见做下一轮修改与对照。",
    en: "Please read SKILL.md in https://github.com/eunofield/ai-doc-diff and clone/configure ai-doc-diff in a standalone local tool directory on this machine (do not mix tool files into my manuscript repo). Whenever you revise or polish any document for me (Word .docx/.doc, Markdown, LaTeX, HTML, RTF, EPUB, TXT, etc.), first run --list-sections to inspect exact section IDs, author notes.json (and optional rules.json) per SKILL.md, pass --strict validation to generate a single-file HTML review panel, and share the path so I can review and export Markdown comments for the next round."
  };

  var COPY = {
    zh: {
      page_title: "AI Doc Diff — 让 AI 改过的每一处文档都清晰可核",
      nav_howto: "怎么用",
      nav_formats: "支持哪些文件",
      nav_features: "审校体验",
      nav_handoff: "协作交接",
      nav_developers: "开发者参考",
      hero_kicker: "免费开源 · 无需懂代码 · 本地浏览器直接打开",
      hero_title: "让 AI 改过的每一处文档，都一眼看清、逐条可核。",
      hero_subtitle: "把任意两份「修改前」和「修改后」的文稿变成一个双击就能打开的审校网页：左边看正文改动痕迹，右边看每一条修改理由与脉络。不仅适合审校 AI 改稿，也适合团队协作与版本交接，支持 Word、纯文本、网页、PDF 等常见文件，不用安装复杂软件。",
      cta_demo: "先看实际效果 ↗",
      cta_howto: "30 秒开始使用",
      preview_label: "审校网页示例 · 点击体验完整交互效果",
      mock_tag_1: "语风精修",
      mock_title_1: "去掉生硬的比喻说法",
      mock_prov_1: "位置：保留原位",
      mock_tag_2: "结构顺排",
      mock_title_2: "移入第二节统一讨论",
      mock_prov_2: "由来：由「一、变迁」移入 · 点击直达核实 ↗",
      preview_footer_l: "三种对照视图 · 彩色高亮 · 逐条勾选意见",
      preview_footer_r: "点此试用 ↗",
      howto_eyebrow: "零基础使用指南",
      howto_title: "不需要懂代码：把下面这段话发给你的 AI 助手就行",
      howto_lead: "只要你平时使用的是能够读写电脑文件的 AI 助手（例如 Antigravity、Claude Code、Cursor、Codex 等），你完全不需要自己下载程序或敲任何命令。复制下面方框里的话发给它，剩下的安装、核对和生成审校网页，它都会自动替你做好。",
      prompt_label: "复制下面这段话，直接粘贴发给你的 AI 助手",
      prompt_hint: "提示：你完全不需要看懂上面方框里的英文名词，那是写给 AI 助手看的工作说明书，原样复制发给它即可。",
      btn_copy: "一键复制这段话",
      btn_copy_short: "复制",
      copied: "已复制 ✓",
      step1_num: "第 1 步",
      step1_title: "发一句话，让 AI 自动装好",
      step1_desc: "把上面的话发给 AI 助手，它会自动在电脑里准备好审校工具，不会弄乱你的任何文章和文件夹。",
      step2_num: "第 2 步",
      step2_title: "照常让 AI 改稿，自动出审校网页",
      step2_desc: "以后每次你让 AI 润色或修改文档，它改完后会交给你一个网页文件，双击就能在浏览器里打开看。",
      step3_num: "第 3 步",
      step3_title: "在网页里打勾写意见，发回 AI",
      step3_desc: "逐条查看每处改动和理由，点选「符合意图」或「待调整」并写下想法，一键导出意见发回 AI 即可继续改。",
      usage_eyebrow: "配置后的日常使用指南",
      usage_title: "装好以后，不同场景怎么给 AI 发指令？",
      usage_lead: "配置一次就够了。以后遇到下面 4 种常见情况，直接复制对应一句话、换上你的文件名发给 AI 助手即可。",
      use1_t: "场景 1 · AI 改稿后出审校页",
      use1_p: "请帮我润色/修改《文件名》，改完后用 ai-doc-diff 生成带修改理由和修改脉络的 HTML 审校页发给我。",
      use2_t: "场景 2 · 多轮修改累计复盘（结合 Git）",
      use2_p: "请用 ai-doc-diff 把《文件名》从上次定稿节点到当前最新草稿的累计改动生成一份审校页，按修订轮次与修改脉络整理好。",
      use3_t: "场景 3 · 两份文件协作交接（不依赖 Git）",
      use3_p: "请用 ai-doc-diff 对比《原稿.docx》和《新稿.docx》，为主要改动写清修改理由和跨节脉络，输出单个 HTML 文件方便我发给同事/导师审阅。",
      use4_t: "场景 4 · 回传审校意见进入下一轮",
      use4_p: "这是我在审校页导出的意见（附内容），请只针对标记为「待调整」的条目继续修改，改完后重新生成新一轮审校页供我复核。",
      formats_eyebrow: "全格式兼容",
      formats_title: "平时写文章用的文件，几乎都能直接对照",
      formats_lead: "不管你的文稿是 Word、纯文本、网页、电子书，还是学术论文和笔记软件导出的文件，都能直接拿来对比；甚至把 Word 原稿和 Markdown 改稿放在一起跨格式对照也没问题。",
      fmt_word_t: "Microsoft Word 文档",
      fmt_word_d: "最常用的办公文档格式，自动保留标题层级、加粗斜体、列表和表格，兼容新版 .docx 与旧版 .doc，并自动按修订定稿读取内容。",
      fmt_odt_t: "其他办公与富文本",
      fmt_odt_d: "支持 WPS、LibreOffice、Mac「文本编辑」等软件保存的文档，中文内容自动正确识别不乱码。",
      fmt_web_t: "网页与电子书",
      fmt_web_d: "直接对比保存下来的网页文章或电子书，自动去掉多余网页代码，只保留干净的正文章节。",
      fmt_md_t: "笔记与学术论文",
      fmt_md_d: "全面支持 Markdown 笔记与学术写作常用的 LaTeX，完整保留公式、图表、表格与参考文献。",
      fmt_tech_t: "专业写作与知识库",
      fmt_tech_d: "兼容常见的专业技术文档与知识库格式，自动识别章节标题并整理成清晰的对照结构。",
      fmt_txt_t: "纯文本、PDF 与跨格式",
      fmt_txt_d: "记事本纯文本自动识别中文编码（很长的文章还会自动分段），支持 PDF 文字对照，也支持不同格式之间互相比较。",
      feat_eyebrow: "网页审校体验",
      feat_title: "打开一个网页，像审阅纸质清样一样轻松",
      feat1_b: "三种查看方式",
      feat1_t: "保持文章连贯，不把内容切碎",
      feat1_d: "可随时切换「在原文里直接标改」「左右并排对照」「上下逐段对照」，只高亮真正改动的字词句，读起来像看完整文章一样流畅。",
      feat2_b: "彩色荧光 + 右侧旁批",
      feat2_t: "每一处修改，都对应一条清楚的理由",
      feat2_d: "6 种柔和荧光色把正文改动和右侧说明卡片一一对应；右栏常驻筛选不遮挡卡片，支持在「文章顺序」「修改脉络」「修改时间」三种视角间一键切换。",
      feat3_b: "跨段挪动一键跳转",
      feat3_t: "删了哪段、挪到哪去，点一下就能核实",
      feat3_d: "AI 删掉一整段、新写了一段，或把某段挪到了后面的章节，卡片上都会写明去向和由来；点一下即可直达对应位置核实，看完还能一键返回原处。",
      feat4_b: "自动防敷衍检查",
      feat4_t: "把关 AI 的每一条说明，不漏项不敷衍",
      feat4_d: "生成网页前会自动检查：有没有写空泛敷衍的理由、有没有漏掉大段增删的说明、跳转链接能不能点通，全部通过才会交给你审阅。",
      handoff_eyebrow: "工作协作与交接审阅",
      handoff_title: "不只审校 AI 改稿，更是顺手的文档协作交接工具",
      handoff_lead: "无论是同事间的方案交接、导师与学生的论文批改，还是作者与编辑的定稿复核，都能把两份文稿的差异与修改理由打包成一个清爽网页直接发给对方。",
      ho1_b: "任意两份文件都能比",
      ho1_t: "不依赖 Git，拿到新旧稿就能直接对照",
      ho1_d: "日常写作可结合 Git 追踪多轮历史，临时协作时也无需配置仓库——直接放入 Word、Markdown、LaTeX、PDF、网页或纯文本的新旧两份文件即可生成。",
      ho2_b: "单文件零门槛交接",
      ho2_t: "发给对方一个网页，双击就能打开审阅",
      ho2_d: "生成结果是完全自包含的单个 .html 文件；发给合作者、导师、编辑或同事后，对方无需安装 Git、Word 插件或专业排版软件，浏览器双击即看。",
      ho3_b: "改动与理由合二为一",
      ho3_t: "省去长篇交接说明，接手方一眼看懂",
      ho3_d: "把正文标改、右栏修改理由与跨节「修改脉络」整合在同一页面，接手人既能按文章顺序逐段核对，也能切到修改脉络快速把握整轮改动的核心意图。",
      dev_eyebrow: "可选 · 开发者参考",
      dev_title: "普通用户无需查看：手动命令行用法",
      dev_lead: "如果你已经按上方「零基础使用指南」把那段话发给了 AI 助手，下面这部分可以完全忽略。以下内容仅提供给习惯自己在终端里运行脚本的技术人员参考。",
      dev_toggle: "展开查看命令行示例（仅技术人员需要）",
      cmd1_t: "Word (.docx / .doc)",
      cmd2_t: "Markdown / 跨格式",
      cmd3_t: "Git 提交区间对照",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (MIT 开源)",
      footer_demo: "查看效果示例",
      footer_skill: "AI 使用协议 (SKILL.md)"
    },
    en: {
      page_title: "AI Doc Diff — See Every AI Edit Clearly, Without Coding",
      nav_howto: "How to Use",
      nav_formats: "Supported Files",
      nav_features: "Review Experience",
      nav_handoff: "Team Handoff",
      nav_developers: "For Developers",
      hero_kicker: "Free & Open Source · No Coding Needed · Opens in Any Browser",
      hero_title: "See every AI edit clearly, verified line by line.",
      hero_subtitle: "Turns any two before-and-after drafts into a single web page you can double-click to open: highlighted edits on the left, clear revision reasons on the right. Built for both AI-assisted drafting and team review handoffs—works with Word, plain text, web pages, PDF, and more.",
      cta_demo: "See Live Example ↗",
      cta_howto: "Start in 30 Seconds",
      preview_label: "Sample Review Page · Click to try the interactive example",
      mock_tag_1: "Style Polish",
      mock_title_1: "Remove stiff AI phrasing",
      mock_prov_1: "Location: Kept in place",
      mock_tag_2: "Structure",
      mock_title_2: "Moved into Section 2",
      mock_prov_2: "Origin: From Section 1 · Click to jump & verify ↗",
      preview_footer_l: "3 View Modes · Color Highlights · Click-to-Approve",
      preview_footer_r: "Try It Now ↗",
      howto_eyebrow: "No-Code Guide",
      howto_title: "No coding required: just send this message to your AI assistant",
      howto_lead: "If you use an AI assistant that can work with files on your computer (such as Antigravity, Claude Code, Cursor, or Codex), you never need to download anything or type a command. Just copy the message below and paste it to your AI—it handles the setup and generates your review page automatically.",
      prompt_label: "Copy this message and paste it to your AI assistant",
      prompt_hint: "Tip: You don't need to understand the technical terms inside the box—those are instructions written for your AI assistant. Just copy and send it as-is.",
      btn_copy: "Copy Message",
      btn_copy_short: "Copy",
      copied: "Copied ✓",
      step1_num: "Step 1",
      step1_title: "Send one message; AI sets it up",
      step1_desc: "Paste the message above to your AI assistant. It sets up the tool neatly on its own without touching or cluttering your document folders.",
      step2_num: "Step 2",
      step2_title: "Edit as usual, get a review page",
      step2_desc: "Whenever your AI revises a draft, it hands you a single web page file—just double-click to open it in your browser.",
      step3_num: "Step 3",
      step3_title: "Check off notes & send feedback back",
      step3_desc: "Mark each edit as Approved or Needs Revision, jot down quick comments, and export them in one click for the next round.",
      usage_eyebrow: "Everyday Usage Guide",
      usage_title: "Once set up, what should you say to your AI in each scenario?",
      usage_lead: "Setup is a one-time step. Afterwards, just copy the matching prompt below, swap in your filename, and send it to your AI assistant.",
      use1_t: "Scenario 1 · Review After AI Edits",
      use1_p: "Please polish/revise <filename>, then use ai-doc-diff to generate a single-file HTML review page with clear margin reasons and revision threads.",
      use2_t: "Scenario 2 · Multi-Round Cumulative Diff (with Git)",
      use2_p: "Use ai-doc-diff to generate a cumulative review page for <filename> from our last committed milestone to the current draft, organized by revision rounds and threads.",
      use3_t: "Scenario 3 · Team Handoff Between Any Two Files (No Git)",
      use3_p: "Use ai-doc-diff to compare <old.docx> and <new.docx>, explain the key changes and cross-section themes in margin notes, and export a single HTML file I can share with colleagues or my advisor.",
      use4_t: "Scenario 4 · Send Review Feedback Back for Next Round",
      use4_p: "Here are my exported review notes (pasted/attached). Please revise only the items marked 'Needs Revision', then generate an updated ai-doc-diff review page for me to verify.",
      formats_eyebrow: "Works With Your Files",
      formats_title: "Compare almost any document you already write in",
      formats_lead: "Whether your draft is a Word file, plain text, a saved web page, an e-book, or an academic paper, you can compare it directly—even across different formats like Word vs. Markdown.",
      fmt_word_t: "Microsoft Word",
      fmt_word_d: "Supports both modern .docx and older .doc files, preserving headings, bold/italic text, lists, tables, and final Track Changes text.",
      fmt_odt_t: "Other Office & Rich Text",
      fmt_odt_d: "Reads documents saved from LibreOffice, WPS, or Apple TextEdit cleanly with proper Chinese and Unicode support.",
      fmt_web_t: "Web Pages & E-books",
      fmt_web_d: "Compare saved web articles (.html) or e-books (.epub) with clutter stripped away so only clean chapters remain.",
      fmt_md_t: "Notes & Academic Papers",
      fmt_md_d: "Full support for Markdown notes and LaTeX papers, keeping equations, figures, tables, and citations intact.",
      fmt_tech_t: "Knowledge-Base & Docs",
      fmt_tech_d: "Understands reStructuredText, AsciiDoc, and Org-mode files and organizes them neatly by section.",
      fmt_txt_t: "Plain Text, PDF & Cross-Format",
      fmt_txt_d: "Handles plain text in common encodings (auto-splitting very long unheaded drafts), supports PDF text comparison, and compares across different formats.",
      feat_eyebrow: "Review Experience",
      feat_title: "Open one page and review edits like a clean paper proof",
      feat1_b: "Three View Modes",
      feat1_t: "Read your whole draft continuously",
      feat1_d: "Switch between Inline, Side-by-Side, and Top-Bottom views without breaking paragraphs apart—only the actual changed words are highlighted.",
      feat2_b: "Color Highlights & Margin Notes",
      feat2_t: "Every change paired with a clear reason",
      feat2_d: "Six soft highlight colors connect each edit directly to its note card on the right. The non-overlapping right rail lets you filter live and switch between Document Order, Revision Threads, and Revision Timeline.",
      feat3_b: "One-Click Move Verification",
      feat3_t: "Track deleted or relocated paragraphs easily",
      feat3_d: "When the AI deletes, adds, or moves a paragraph to another section, the card explains where it went—click to jump right there and return with one click.",
      feat4_b: "Automatic Quality Check",
      feat4_t: "No vague excuses or missing explanations",
      feat4_d: "Before handing you the review page, the tool checks that every major edit has a real reason and every jump link works.",
      handoff_eyebrow: "Collaboration & Review Handoff",
      handoff_title: "More than AI review—a clean handoff artifact for any team",
      handoff_lead: "Whether handing off a proposal to a colleague, sharing thesis revisions with an advisor, or sending final edits to an editor, package both the diff and the rationale into one standalone page.",
      ho1_b: "Compare Any Two Files",
      ho1_t: "No Git required—just drop in old and new drafts",
      ho1_d: "Pairs seamlessly with Git for multi-round history, yet works standalone with any two Word, Markdown, LaTeX, PDF, HTML, or plain-text files.",
      ho2_b: "Zero-Setup Single HTML",
      ho2_t: "Send one file; your reviewer just double-clicks",
      ho2_d: "Outputs a completely self-contained .html file. Collaborators, advisors, or editors need no Git, Word plugins, or special software—any browser opens it instantly.",
      ho3_b: "Edits + Rationale Together",
      ho3_t: "Skip the long handoff email",
      ho3_d: "Combines inline diffs, margin rationales, and cross-section revision threads in one place—reviewers can check paragraph by paragraph or grasp the big picture at a glance.",
      dev_eyebrow: "Optional · For Developers",
      dev_title: "Not needed for everyday users: manual command-line usage",
      dev_lead: "If you already copied the message above to your AI assistant, you can safely skip this section. The examples below are only for developers who prefer running scripts manually in a terminal.",
      dev_toggle: "Show command-line examples (developers only)",
      cmd1_t: "Word (.docx / .doc)",
      cmd2_t: "Markdown / Cross-Format",
      cmd3_t: "Git Commit Range",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (MIT License)",
      footer_demo: "Live Example",
      footer_skill: "AI Protocol (SKILL.md)"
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

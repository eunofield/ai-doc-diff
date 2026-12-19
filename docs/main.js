(function () {
  var STORAGE_KEY = "ai_doc_diff_site_lang";
  var PROMPTS = {
    zh: "请阅读 https://github.com/eunofield/ai-doc-diff 中的 SKILL.md，在本机独立工具目录克隆并配置好 ai-doc-diff（不要把工具文件混入我的文章仓库；如无法直连 GitHub，请提醒我下载压缩包后指定本地目录）。以后每次对我改写或润色各类文档（包括 Word .docx/.doc、Markdown、LaTeX、HTML、RTF、EPUB、TXT 等）后，先用 --list-sections 核对章节 ID，再严格按 SKILL.md 的格式生成 notes.json（及可选 rules.json），运行 --strict 质检通过后自动重生成单文件 HTML 审校面板（macOS 下如浏览器已打开该页可加 --reload-tab 原地刷新），并引导我打开审阅；当我在网页中标记「✓ 接受」/「✎ 需修改」并同步写回同一份 HTML 后，请用 --read-review 读取这份 HTML 中的审阅意见（不要随意改动已接受段落），每次完成修改后立即通过 --prev-review 继承审阅状态自动重生成新一轮审校页。后续如收到新版本提醒，请按 SKILL.md 的更新流程升级工具并重读最新说明。",
    en: "Please read SKILL.md in https://github.com/eunofield/ai-doc-diff and clone/configure ai-doc-diff in a standalone local tool directory on this machine (do not mix tool files into my manuscript repo; if GitHub is unreachable, let me download the ZIP and point you to the folder). Whenever you revise or polish any document for me (Word .docx/.doc, Markdown, LaTeX, HTML, RTF, EPUB, TXT, etc.), first run --list-sections to inspect exact section IDs, author notes.json (and optional rules.json) per SKILL.md, pass --strict validation to auto-regenerate the single-file HTML review panel after every edit (add --reload-tab on macOS to refresh the open browser tab in place), and share the path so I can review it. After I mark notes as Approved or Revise and sync them back to the HTML file, run --read-review on that HTML to read my feedback (keeping approved passages intact), then pass --prev-review to automatically regenerate the next round's review page as soon as edits finish. Whenever an update notice appears, follow SKILL.md to upgrade the tool and re-read the latest instructions."
  };

  var SCENARIOS = {
    zh: [
      "请帮我润色/修改《文件名》，改完后用 ai-doc-diff 生成带修改理由的审校网页发给我。",
      "请用 ai-doc-diff 把《文件名》最近几轮累计改过的内容整理成一份审校网页，按修改阶段和修改脉络排好。",
      "请用 ai-doc-diff 对比《原稿.docx》和《新稿.docx》，把主要改动和修改理由写清楚，生成一个网页文件方便我发给同事或导师看。",
      "我已经在审校网页里标好了「✓ 接受」和「✎ 需修改」意见并写回了网页，请读取这份网页里的意见：已接受的段落不要乱动，只按需修改意见继续修改，改完后生成新一轮审校网页。"
    ],
    en: [
      "Please polish/revise <filename>, then use ai-doc-diff to create a review web page with clear margin reasons for each change.",
      "Use ai-doc-diff to combine all changes made to <filename> over recent rounds into one review web page organized by revision stage and theme.",
      "Use ai-doc-diff to compare <old.docx> and <new.docx>, explain the main changes in margin notes, and create a single web page I can share with a colleague or advisor.",
      "I marked Approved and Revise notes and synced them to the review web page. Please read my saved feedback, leave approved passages alone, revise only the flagged items, and generate the next round's review page."
    ]
  };

  var COPY = {
    zh: {
      page_title: "AI Doc Diff：让 AI 改过的每一处文字都清晰可核",
      nav_demos: "在线演示",
      nav_howto: "怎么用",
      nav_features: "审校体验",
      nav_formats: "支持哪些文件",
      nav_handoff: "发给别人看",
      nav_developers: "技术人员参考",
      hero_title: "让 AI 改过的每一处文字，都一眼看清、逐条可核。",
      hero_subtitle: "把修改前后的 Word、记事本、网页或 PDF 变成一个双击就能打开的网页：左边看正文改了哪里，右边看为什么要改，意见自动写回这份网页。",
      cta_demo: "先看实际效果 ↗",
      cta_howto: "30 秒交给 AI 配好 ↓",
      wb_filename: "文章审校页.html",
      wb_hint: "试试点击右侧「✓ 接受」或「✎ 需修改」",
      wb_saved: "✓ 已自动同步",
      wb_dirty: "✓ 已自动同步（刚更新）",
      wb_open_full: "打开完整演示 ↗",
      wb_sec_heading: "一、城市公共图书馆与数字阅读",
      wb_p1_del: "在信息洪流的持续冲击下，城市公共图书馆作为知识存储与文化传承的底层引擎",
      wb_p1_ins: "随着数字媒介的普及，城市公共图书馆在知识积累与公共文化服务中的定位正在发生变化。",
      wb_p2_ins: "然而，算法推送与碎片化界面也使深度阅读变得愈发困难，这恰恰凸显了安静公共空间的价值。",
      mock_title_1: "去掉生硬的比喻说法",
      mock_reason_1: "「底层引擎」带有明显的 AI 套话感，改为直白平实的表述更贴合原文语风。",
      mock_title_2: "移入第二节统一讨论",
      mock_reason_2: "由来：由「一、变迁」移入。该段聚焦注意力分散，与第二节的安静空间论证衔接更紧。",
      wb_btn_approve: "✓ 接受",
      wb_btn_revise: "✎ 需修改",
      wb_memo_ph: "写下修改意见，自动同步后交给 AI 读取…",
      demos_title: "三类真实文档交互演示，点开直接体验",
      demos_lead: "每份演示都是完全自包含的单个网页，可直接切换三种视图、搜索筛选、点击「✓ 接受 / ✎ 需修改」并测试双向跳转。",
      demo1_t: "综合长文改稿",
      demo1_d: "展示多目标拆分跳转（一段拆入多节逐一核实）、整段删改与上一轮已接受浅灰印记。",
      demo2_t: "Word 商业方案审校",
      demo2_d: "展示原生 Word 标题、列表、预算 KPI 表格、修订定稿，以及「✓ 接受」与「✎ 需修改」预置批注态。",
      demo3_t: "学术论文长文改稿",
      demo3_d: "展示计量公式、实证回归表格、跨节论证拆分跳转与多轮审稿脉络，支持直接核对数值口径。",
      demo_open: "打开交互演示 ↗",
      howto_title: "不用懂任何电脑技术，把下面这段话发给你的 AI 助手就行",
      howto_lead: "只要你用的是能帮你读写电脑文件的 AI 助手，不管是国产还是海外的（例如 WorkBuddy、CodeBuddy、Trae、通义灵码、文心快码、Cursor、Claude Code、Codex、Antigravity 等），复制下面这段话发给它一次，剩下的安装和准备工作它都会自动完成。",
      prompt_label: "首次配置指令（发给 AI 助手一次即可）",
      prompt_hint: "方框里的英文是写给 AI 助手看的工作说明，你完全不用看懂，原样复制发给它就行。如果电脑打不开 GitHub，也可以先下载压缩包解压，直接把文件夹路径告诉 AI。",
      btn_copy: "一键复制这段话",
      btn_copy_short: "复制",
      copied: "已复制 ✓",
      loop_title: "配好之后，日常怎样在网页里和 AI 持续配合？",
      loop_lead: "长文章往往要改好几轮。整个查看、批注和反馈过程都在同一个网页文件里完成，不用来回复制粘贴，也不用额外导出其他文件。",
      loop1_title: "AI 改稿并交给你一个审校网页",
      loop1_desc: "照常让 AI 润色或修改文稿，改完后它会生成一个网页文件。双击用浏览器打开，左边看正文改了哪里，右边看每一处为什么要这样改。",
      loop2_title: "在网页里逐条点选表态",
      loop2_desc: "满意的改动点「✓ 接受」，正文和卡片会自动变为极浅的灰底，既留着确认过的印记，又让视线留在还没处理的彩色高亮上；不满意的点「✎ 需修改」，直接在卡片里写下想法。",
      loop3_title: "即时暂存，绑定文件后自动写回",
      loop3_desc: "每次点击和输入都会立刻暂存；首次点顶栏「绑定自动写回」选定当前网页后，后续改动会自动静默写回同一份文件（Safari/Firefox 可点「导出审阅文件」），直接交给 AI 或发给同事查看。",
      loop4_title: "交给 AI 续改，原地刷新接续审阅",
      loop4_desc: "告诉 AI 你已经标完意见。AI 会直接读取这份网页里的意见，保留你已接受的段落不轻易重改，改完后自动重生成审校页并保留上一轮浅灰印记；浏览器刷新（或 macOS 下使用 --reload-tab 自动刷新标签页）即可原地保留视图、筛选、滚动位置与当前批注，只需看新改动的彩色部分。",
      usage_title: "平时遇到这 4 种情况，直接这样跟 AI 说",
      use1_tab: "改完稿出审校页",
      use2_tab: "看多轮累计改动",
      use3_tab: "对比两份文件",
      use4_tab: "按网页里的意见续改",
      feat_title: "打开一个网页，像看纸质清样一样清楚",
      feat_lead: "为长文多轮修改设计，减少界面干扰，把取舍交给作者。",
      feat1_t: "整篇文章连贯阅读，三种查看方式随时切",
      feat1_d: "可在「原文内直接标改」「左右并排对照」「上下逐段对照」之间一键切换，不把文章拆碎；只高亮真正改动的字词句，删掉的文字统一用红色删除线标出。",
      feat2_t: "6 色荧光旁注，已接受的自动变浅灰",
      feat2_d: "6 种清晰的荧光色把正文改动和右侧理由一一对应，搜索和筛选都收在顶栏不挡内容；点「✓ 接受」后正文与卡片同步变为浅灰，多轮修改时只盯剩余彩色高亮就行。",
      feat3_t: "整段删掉或挪到别处，点一下就能核实",
      feat3_d: "如果 AI 删掉一整段、新写了一段，或把某段挪到了后面的章节，卡片都会写明去向和由来；点一下直接跳过去核实，看完还能一键回到原处。",
      feat4_t: "意见自动写回同一网页，刷新原地续审",
      feat4_d: "每次点选即时暂存，首次绑定后自动静默写回同一份网页，生成前自动核查空泛理由与失效跳转；AI 改完后自动重生成网页，浏览器直接刷新（macOS 支持 --reload-tab 自动原地刷新）即可保留当前视图、筛选、滚动位置与批注。",
      formats_title: "平时写文章用的文件，几乎都能直接对比",
      formats_lead: "不用装额外软件，常见的办公文档、网页、电子书、笔记和论文都能直接对照，不同格式之间也能互相比较。",
      fmt_word_t: "Word 文档",
      fmt_word_d: "自动保留标题、加粗斜体、列表和表格，支持新版与旧版 Word，有修订痕迹时自动按定稿内容对比。",
      fmt_md_t: "笔记与学术论文",
      fmt_md_d: "支持常见笔记软件与学术论文排版文件，完整保留数学公式、图表、表格与参考文献。",
      fmt_odt_t: "其他办公与富文本",
      fmt_odt_d: "兼容 WPS、LibreOffice 和 Mac「文本编辑」保存的文档，中文内容正常显示不乱码。",
      fmt_web_t: "网页与电子书",
      fmt_web_d: "自动去掉网页里的多余代码和广告干扰，按章节顺序提取干净的正文来对比。",
      fmt_tech_t: "知识库与说明文档",
      fmt_tech_d: "自动识别章节标题并整理成清晰的对照结构，也支持和其他格式的文件互相比较。",
      fmt_txt_t: "纯文本与 PDF",
      fmt_txt_d: "记事本纯文本自动识别中文编码不乱码（很长的文章会自动分段），也支持直接对比 PDF 文字。",
      handoff_title: "不只自己审 AI 改稿，也很适合发给同事、导师或编辑",
      handoff_lead: "不用配置任何专业工具，也不用另写长篇修改说明邮件。把新旧两份文稿打包成一个网页文件发给对方，双击就能看到正文改动、修改理由和你的全部审阅意见。",
      ho1_t: "拿到两份文件就能直接比",
      ho1_d: "不需要懂版本管理，把修改前和修改后的两份文件交给 AI 就能生成审校网页。",
      ho2_t: "发过去就能直接打开",
      ho2_d: "对方不用安装任何软件或插件，浏览器双击即看；审完同步写回同一份网页发回即可。",
      ho3_t: "改动、理由和审阅意见都在一起",
      ho3_d: "哪些已经同意、哪些还要再改一目了然，既能逐段核对，也能按修改脉络快速看懂整轮思路。",
      dev_title: "技术人员参考：手动命令行用法",
      dev_lead: "普通用户完全不用看这一节，把上方配置指令发给 AI 助手即可。需要 Python 3.9+，零第三方依赖。",
      dev_toggle: "展开查看命令行示例（含读取审阅意见与延续上一轮状态）",
      cmd1_t: "Word / 本地文件对照",
      cmd2_t: "读取已保存意见并进入下一轮",
      cmd3_t: "Git 提交区间对照",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (MIT 开源)",
      footer_demos: "场景演示集",
      footer_demo: "在线交互示例",
      footer_skill: "AI 使用协议 (SKILL.md)",
      footer_version: "版本清单"
    },
    en: {
      page_title: "AI Doc Diff: Verify Every AI Edit in One Web Page",
      nav_demos: "Demos",
      nav_howto: "How to Use",
      nav_features: "Experience",
      nav_formats: "Supported Files",
      nav_handoff: "Share & Handoff",
      nav_developers: "For Developers",
      hero_title: "See every AI edit clearly, verified line by line.",
      hero_subtitle: "Turn any before-and-after Word doc, text file, web page, or PDF into one double-click web page: see what changed on the left, why it changed on the right, and sync your review right back into the same file.",
      cta_demo: "See Live Example ↗",
      cta_howto: "Set up with AI in 30 seconds ↓",
      wb_filename: "draft_review.html",
      wb_hint: "Try clicking Approved or Revise on the right",
      wb_saved: "✓ Auto-synced",
      wb_dirty: "✓ Auto-synced (updated)",
      wb_open_full: "Open Full Demo ↗",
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
      wb_memo_ph: "Write feedback for your AI or collaborator…",
      demos_title: "Three realistic interactive demos—open and try right away",
      demos_lead: "Each demo is a single self-contained HTML file. Switch between all three diff layouts, filter notes, test Approved / Revise marks, and click bidirectional jump links.",
      demo1_t: "Long-Form Essay Revision",
      demo1_d: "Showcases multi-target split jumps (one paragraph split across sections), full-paragraph edits, and a carried-forward light-gray approval mark.",
      demo2_t: "Word Business Proposal",
      demo2_d: "Showcases native .docx headings, lists, KPI budget table diffs, resolved Track Changes, and pre-loaded Approved + Revise feedback.",
      demo3_t: "LaTeX Academic Paper",
      demo3_d: "Showcases econometric equations, regression tables, cross-section argument splits, and advisor revision notes.",
      demo_open: "Open Interactive Demo ↗",
      howto_title: "No tech background needed: send this one message to your AI assistant",
      howto_lead: "Works with any AI assistant that can read and write files on your computer (WorkBuddy, CodeBuddy, Trae, Tongyi Lingma, Cursor, Claude Code, Codex, Antigravity, and more). Copy and send the message below once, and your AI handles the setup.",
      prompt_label: "One-time setup message (send to your AI assistant once)",
      prompt_hint: "The technical wording inside the box is written for your AI assistant—you don't need to understand it, just copy and send as-is. If GitHub is unreachable, download the ZIP and tell your AI the folder path.",
      btn_copy: "Copy Message",
      btn_copy_short: "Copy",
      copied: "Copied ✓",
      loop_title: "How you and your AI work together across rounds",
      loop_lead: "Long documents rarely finish in one pass. All your approvals and notes stay inside the same web page from round to round, with no copy-pasting or extra export files.",
      loop1_title: "AI revises and gives you a review page",
      loop1_desc: "Ask your AI to edit your document as usual. It creates a single web page file: double-click to see highlighted changes on the left and clear reasons on the right.",
      loop2_title: "Mark each change right inside the page",
      loop2_desc: "Click Approved on edits you like and both the text highlight and card fade to light gray, keeping your focus on remaining colored edits. Click Revise to jot down feedback inline.",
      loop3_title: "Auto-saves locally; auto-writes back once bound",
      loop3_desc: "Every click and comment saves instantly to local storage. Bind the HTML file once in Chrome/Edge/Arc and subsequent edits auto-write back silently to the same file (Safari/Firefox export a single file).",
      loop4_title: "AI edits and refreshes your place seamlessly",
      loop4_desc: "Tell your AI you finished reviewing. It reads your notes straight from the HTML file, leaves approved passages alone, and immediately regenerates the review page with your light-gray approval marks intact. Reloading the tab (or auto-reloading with --reload-tab on macOS) preserves your view, filters, scroll position, and active note.",
      usage_title: "What to say to your AI in 4 everyday situations",
      use1_tab: "Review After Edits",
      use2_tab: "Review Multiple Rounds",
      use3_tab: "Compare Two Files",
      use4_tab: "Apply Review Notes",
      feat_title: "Open one web page and review like a clean paper proof",
      feat_lead: "Designed for multi-round long-form editing, keeping clutter out of the way so the author stays in charge.",
      feat1_t: "Read continuously across three layouts",
      feat1_d: "Switch between Inline, Side-by-Side, and Top-Bottom views without breaking paragraphs apart. Only actual changed words are highlighted, with red strikethrough for deletions.",
      feat2_t: "Six-color margin notes; approved edits fade to gray",
      feat2_d: "Six distinct highlight colors pair body edits with margin reasons while search and filters stay tucked in the top bar. Marking an edit Approved fades both text and card to subtle gray.",
      feat3_t: "Verify deleted or moved paragraphs in one click",
      feat3_d: "Whole-paragraph deletions, additions, and cross-section moves state where they came from or went. Click once to jump and verify, then jump right back.",
      feat4_t: "Auto-writes back to the same file, resume in place",
      feat4_d: "Every decision saves locally and auto-writes back silently once bound, while --strict catches vague reasons or broken jumps. When your AI regenerates the file, refreshing the tab (or --reload-tab on macOS) keeps your current view, filters, scroll position, and active note.",
      formats_title: "Compare almost any document you already write in",
      formats_lead: "No extra apps to install. Compare office files, web pages, e-books, notes, and papers directly, even across different formats.",
      fmt_word_t: "Microsoft Word",
      fmt_word_d: "Keeps headings, bold/italic, lists, and tables intact for modern and older Word files, reading final Track Changes text automatically.",
      fmt_md_t: "Notes & Academic Papers",
      fmt_md_d: "Supports popular note-taking and academic paper formats, preserving equations, figures, tables, and references.",
      fmt_odt_t: "Other Office & Rich Text",
      fmt_odt_d: "Reads documents from LibreOffice, WPS, and Apple TextEdit cleanly without garbled text.",
      fmt_web_t: "Web Pages & E-books",
      fmt_web_d: "Strips away web clutter and keeps clean chapters in reading order.",
      fmt_tech_t: "Knowledge Bases & Docs",
      fmt_tech_d: "Recognizes section headings automatically and compares cleanly with any other format.",
      fmt_txt_t: "Plain Text & PDF",
      fmt_txt_d: "Reads plain text without garbled characters (auto-splitting very long drafts) and supports comparing PDF text.",
      handoff_title: "Not just for AI drafts: easy to share with colleagues, advisors, or editors",
      handoff_lead: "No special tools to install and no long handoff emails. Send one self-contained web page showing the edits, the reasons, and all your review comments.",
      ho1_t: "Compare any two files directly",
      ho1_d: "No version-control setup needed—just hand the old and new files to your AI to build the review page.",
      ho2_t: "Double-click to open anywhere",
      ho2_d: "Your reviewer needs no plugins or apps. Open in any browser, add comments, sync back to the file, and send it back.",
      ho3_t: "Edits, reasons, and decisions in one place",
      ho3_d: "Approved and pending items are clear at a glance, whether reading section by section or by revision theme.",
      dev_title: "For developers: manual command-line usage",
      dev_lead: "Everyday users can skip this section completely. Requires Python 3.9+ with zero third-party packages.",
      dev_toggle: "Show CLI examples (including reading & inheriting saved reviews)",
      cmd1_t: "Word / Local Files",
      cmd2_t: "Read Saved Review & Next Round",
      cmd3_t: "Git Commit Range",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (MIT License)",
      footer_demos: "Demo Gallery",
      footer_demo: "Live Example",
      footer_skill: "AI Protocol (SKILL.md)",
      footer_version: "Version Manifest"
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

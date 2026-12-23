(function () {
  var STORAGE_KEY = "ai_doc_diff_site_lang";
  var PROMPTS = {
    zh: "请阅读 https://github.com/eunofield/ai-doc-diff 中的 SKILL.md，在本机独立工具目录克隆并配置好 ai-doc-diff（不要把工具文件混入我的文章仓库；如无法直连 GitHub，请提醒我下载压缩包后指定本地目录）。以后每次对我改写或润色各类文档（包括 Word .docx/.doc、Markdown、LaTeX、HTML、RTF、EPUB、TXT、PDF 等）后，先用 --list-sections 核对章节 ID，再严格按 SKILL.md 的格式生成 notes.json（及可选 rules.json），运行 --strict 质检通过后自动重生成单文件 HTML 审校面板（macOS 下如浏览器已打开该页可加 --reload-tab 原地刷新），并引导我打开审阅；当我在网页中标记「✓ 接受」/「✎ 需修改」并同步写回同一份 HTML 后，请用 --read-review 读取这份 HTML 中的审阅意见（不要随意改动已接受段落），每次完成修改后立即通过 --prev-review 继承审阅状态自动重生成新一轮审校页。后续如收到新版本提醒，请按 SKILL.md 的更新流程升级工具并重读最新说明。",
    en: "Please read SKILL.md in https://github.com/eunofield/ai-doc-diff and clone/configure ai-doc-diff in a standalone local tool directory on this machine (do not mix tool files into my manuscript repo; if GitHub is unreachable, let me download the ZIP and point you to the folder). Whenever you revise or polish any document for me (Word .docx/.doc, Markdown, LaTeX, HTML, RTF, EPUB, TXT, PDF, etc.), first run --list-sections to inspect exact section IDs, author notes.json (and optional rules.json) per SKILL.md, pass --strict validation to auto-regenerate the single-file HTML review panel after every edit (add --reload-tab on macOS to refresh the open browser tab in place), and share the path so I can review it. After I mark notes as Approved or Revise and sync them back to the HTML file, run --read-review on that HTML to read my feedback (keeping approved passages intact), then pass --prev-review to automatically regenerate the next round's review page as soon as edits finish. Whenever an update notice appears, follow SKILL.md to upgrade the tool and re-read the latest instructions."
  };

  var DEMOS = [
    { src: "./demo.html", capKey: "demo1_cap" },
    { src: "./demo-business.html", capKey: "demo2_cap" },
    { src: "./demo-academic.html", capKey: "demo3_cap" }
  ];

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
      page_title: "稿件对照 · AI Doc Diff — 让 AI 改过的每一处文字都清晰可核",
      meta_desc: "源码公开、个人免费、无需懂代码：把修改前后的 Word、纯文本、网页或 PDF 变成一个双击就能打开的审校网页，左看正文改动、右看修改理由，意见自动写回同一份网页。",
      skip_link: "跳至主要内容",
      iframe_title: "AI Doc Diff 交互审校演示",
      aria_home: "AI Doc Diff 首页",
      aria_nav: "主导航",
      aria_lang: "语言切换",
      aria_stage: "在线交互审校演示",
      aria_stage_tabs: "演示场景",
      aria_scenario_tabs: "日常使用场景",
      copy_failed: "复制失败，请手动复制",
      nav_stage: "在线体验",
      nav_howto: "怎么用",
      nav_features: "审校体验",
      nav_formats: "支持格式",
      nav_support: "支持项目",
      hero_title: "让 AI 改过的每一处文字，都一眼看清、逐条可核。",
      hero_subtitle: "把修改前后的 Word、纯文本、网页或 PDF 变成一个双击就能打开的审校网页：左边看正文改了哪里，右边看为什么要改，意见自动写回这份网页。",
      hero_trust: "源码公开 · 个人免费（非商业使用）· 全程本机运行，文稿不上传",
      cta_howto: "让 AI 帮你配好 ↓",
      demo1_t: "综合长文改稿",
      demo2_t: "Word 商业方案",
      demo3_t: "学术论文 LaTeX",
      demo1_cap: "可直接切换视图、筛选旁注、点击「✓ 接受 / ✎ 需修改」与双向跳转",
      demo2_cap: "原生解析 Word 标题、列表、预算表格与修订定稿，内置多轮批注示例",
      demo3_cap: "真实 LaTeX 源码对照，展示计量公式、回归表格与跨节论证拆分跳转",
      stage_open: "新窗口全屏打开 ↗",
      howto_title: "不用懂代码，把下面这段话发给你的 AI 助手就行",
      howto_lead: "只需要一个能帮你读写本机文件的 AI 助手（例如 Cursor、Claude Code、Codex、WorkBuddy、Trae、通义灵码等）。把下面这段话原样发给它一次，它会自动检测本机运行环境，缺什么都会直接提醒并帮你装好。",
      prompt_label: "首次配置指令（发给 AI 助手一次即可）",
      prompt_hint: "方框里的参数和文件名是写给 AI 助手看的，你不用逐字理解，原样复制发给它就行。如果电脑打不开 GitHub，也可以先下载压缩包解压，直接把文件夹路径告诉 AI。",
      btn_copy: "一键复制这段话",
      btn_copy_short: "复制",
      copied: "已复制 ✓",
      loop_title: "配好之后，日常怎样在网页里和 AI 持续配合？",
      loop_lead: "长文章往往要改好几轮。整个查看、批注和反馈过程都在同一个网页文件里完成，不用来回复制粘贴，也不用额外导出其他文件。",
      loop1_title: "AI 改稿并交给你一个审校网页",
      loop1_desc: "照常让 AI 润色或修改文稿，改完后它会生成一个审校网页。双击用浏览器打开，左边看正文改了哪里，右边看每一处为什么要这样改。",
      loop2_title: "逐条或批量点选表态",
      loop2_desc: "满意的改动点「✓ 接受」，正文和旁注卡片同步变浅灰，让视线留在剩余彩色高亮上；不满意的点「✎ 需修改」直接写意见，也支持「☑ 多选」批量勾选，或按修改主题、修改轮次整组确认。",
      loop3_title: "即时暂存，一键自动保存",
      loop3_desc: "每次点击和输入都会立刻暂存；首次点顶栏「💾 保存批注」选中当前网页后，后续改动会自动保存回同一份文件（默认保持原中文文件名，Safari/Firefox 可另存为单文件）。",
      loop4_title: "点「交给 AI」续改或阶段存档",
      loop4_desc: "审完点顶栏「📋 交给 AI」，弹窗只展示当前唯一适用的一条指令，一键复制发给 AI 即可。续改时自动锁定已接受段落；全部确认后，AI 会在本地保存阶段存档并设为下一轮对比起点。",
      usage_title: "平时遇到这 4 种情况，直接这样跟 AI 说",
      use1_tab: "改完稿出审校页",
      use2_tab: "看多轮累计改动",
      use3_tab: "对比两份文件",
      use4_tab: "按网页里的意见续改",
      dev_note_prefix: "需要手动命令行用法或完整参数表？",
      dev_note_link: "直接查看 GitHub README ↗",
      feat_title: "每一处改动和理由，摊开在一页里看清",
      feat_lead: "专为长文多轮修改设计，减少界面干扰，让你专心看稿、做决定。",
      feat1_t: "整篇文章连贯阅读，三种查看方式随时切",
      feat1_d: "可在「原文内直接标改」「左右并排对照」「上下逐段对照」之间一键切换，不把文章拆碎；只高亮真正改动的字词句，删掉的文字统一用红色删除线标出。",
      feat2_t: "6 色荧光旁注，搜索筛选收在顶栏",
      feat2_d: "6 种清晰的荧光色把正文改动和右侧理由一一对应，支持按修改阶段、修改脉络和审阅状态筛选，搜索与筛选收在顶栏，不遮挡正文阅读。",
      feat3_t: "整段删掉或挪到别处，点一下就能核实",
      feat3_d: "如果 AI 删掉一整段、新写了一段，或把某段拆分挪到了后面的章节，旁注卡片都会写明去向和由来；点一下直接跳过去核实，看完还能一键回到原处。",
      feat4_t: "表格、插图与图表直接嵌在网页里对照",
      feat4_d: "文档中的 Word 表格、本地图片与 LaTeX 矢量图会直接嵌入审校网页中，单元格数据与插图变化原地前后对照，无需在多个软件间反复切换。",
      feat5_t: "一键交给 AI 续改，自动留好阶段底稿",
      feat5_d: "顶栏内置「📋 交给 AI」弹窗，按当前进度只给出对应指令，没保存的批注会自动提醒；不用懂 Git，每轮定稿后也能一键让 AI 在本地留好阶段底稿，作为下一轮对比起点。",
      feat6_t: "离线单文件打开，联网自动提醒新版本",
      feat6_d: "整份审校页就是一个独立网页，默认不记录本机文件夹路径，断网也能正常查阅和批注，只有包含公式时才按需加载公式显示组件；联网时侧边栏会自动提醒新版本，一键复制指令即可让 AI 助手完成升级。",
      formats_title: "平时写文章用的文件，几乎都能直接对比",
      formats_lead: "不用装额外软件，常见的办公文档、网页、电子书、笔记和论文都能直接对照，不同格式之间也能互相比较。",
      fmt_word_t: "Word 文档",
      fmt_word_d: "自动保留标题、加粗斜体、列表和表格，支持新版与旧版 Word，有修订痕迹时自动按定稿内容对比。",
      fmt_md_t: "笔记与学术论文",
      fmt_md_d: "支持常见笔记软件与学术论文排版文件，完整保留数学公式、表格与参考文献，插图与 LaTeX 图表也能直接嵌在网页里前后对照。",
      fmt_odt_t: "其他办公与富文本",
      fmt_odt_d: "兼容 WPS、LibreOffice 和 Mac「文本编辑」保存的文档，中文内容正常显示不乱码。",
      fmt_web_t: "网页与电子书",
      fmt_web_d: "自动去掉网页里的多余代码和广告干扰，按章节顺序提取干净的正文来对比。",
      fmt_tech_t: "知识库与说明文档",
      fmt_tech_d: "自动识别章节标题并整理成清晰的对照结构，也支持和其他格式的文件互相比较。",
      fmt_txt_t: "纯文本与 PDF",
      fmt_txt_d: "纯文本自动识别中文编码不乱码（很长的文章会自动分段）；文字型 PDF 同样支持对比（首次遇到时如缺少解析组件，AI 会自动提醒安装；扫描件需先文字识别）。",
      handoff_title: "不只是给 AI 改稿用，也适合发给同事、导师或编辑",
      handoff_lead: "不用配置专业工具，也不用另写长篇修改说明邮件。把新旧两份文稿打包成一个网页文件发给对方，双击就能看到正文改动、修改理由和你的全部审阅意见。",
      ho1_t: "任意两份稿都能直接对照",
      ho1_d: "不需要懂版本管理，把修改前和修改后的两份文件交给 AI，就能打包成一份清晰的审校网页。",
      ho2_t: "发过去就能双击打开",
      ho2_d: "对方不用安装任何软件或插件，浏览器双击即看；审完直接写回或导出这份网页发回即可。",
      ho3_t: "改动、理由和审阅意见集中在一页",
      ho3_d: "哪些已经同意、哪些还要再改一目了然，既能逐段核对，也能按修改脉络快速看懂整轮思路。",
      faq_title: "常见问题",
      faq1_q: "需要付费吗？",
      faq1_a: "个人非商业使用免费，源码公开在 GitHub。禁止转售、付费分发或未经授权的商业使用；企业或商业授权请联系 hello@eunofield.com。",
      faq2_q: "我的稿件会上传到云端服务器吗？",
      faq2_a: "不会。对比和生成全部在你自己电脑上完成，生成的只是一份离线网页文件，默认也不会记录你电脑里的文件夹路径。",
      faq3_q: "需要我自己提前安装 Python 或其他软件吗？",
      faq3_a: "不用提前折腾。首次把配置指令发给 AI 助手后，它会自动检测本机环境，缺少运行环境时直接提醒并协助你装好（macOS 与 Windows 均可）。",
      faq4_q: "如果没有能读写本地文件的 AI 助手，能用吗？",
      faq4_a: "日常使用最省心的方式是配合支持本机文件的 AI 助手；如果你熟悉命令行，也可以按 GitHub README 直接在终端运行脚本生成审校网页。",
      faq5_q: "对比 PDF 有什么限制？",
      faq5_a: "支持提取并对比文字型 PDF；如本机尚未安装解析组件，首次对比 PDF 时 AI 会自动提醒安装。纯图片扫描版 PDF 需先做文字识别（OCR）。",
      faq6_q: "以后有新功能怎么更新？",
      faq6_a: "审校网页右上角会自动提示新版本，直接告诉你的 AI 助手“帮我更新 AI Doc Diff”即可自动升级，不会影响你已有的文稿和批注。",
      footer_copy: "© 2026 晴旷之野（Eunofield）· 稿件对照 (PolyForm Noncommercial 1.0.0)",
      footer_stage: "在线体验",
      footer_demo: "全屏交互演示",
      footer_skill: "AI 操作说明 (SKILL.md)",
      footer_version: "版本清单",
      tour_dock_label: "▶ 互动引导",
      tour_pill_0: "1. 切视图",
      tour_pill_1: "2. 接受变灰",
      tour_pill_2: "3. 跨节跳转",
      tour_pill_3: "4. 表格对照",
      tour_pill_4: "5. 交给 AI",
      tour_collapse: "收起引导",
      tour_expand: "展开引导",
      tour_badge_idle: "5 步上手",
      tour_intro: "点上方任意一步，下方演示页会实时高亮对应区域；也可以直接在下面自由操作。",
      tour_start_step: "开始第 1 步",
      tour_prev: "上一步",
      tour_next: "下一步",
      tour_done: "完成并清除高亮",
      footer_support: "支持项目"
    },
    en: {
      page_title: "AI Doc Diff: Verify Every AI Edit in One Web Page",
      meta_desc: "Source-available, free for personal use, no coding required: turn before-and-after Word docs, plain text, web pages, or PDFs into one double-click review web page with side-by-side rationale and self-saving feedback.",
      skip_link: "Skip to main content",
      iframe_title: "AI Doc Diff interactive review demo",
      aria_home: "AI Doc Diff home",
      aria_nav: "Primary navigation",
      aria_lang: "Language",
      aria_stage: "Live interactive review demo",
      aria_stage_tabs: "Demo scenarios",
      aria_scenario_tabs: "Usage scenarios",
      copy_failed: "Copy failed, please copy manually",
      nav_stage: "Live Demo",
      nav_howto: "How to Use",
      nav_features: "Experience",
      nav_formats: "Formats",
      nav_support: "Support",
      hero_title: "See every AI edit clearly, verified line by line.",
      hero_subtitle: "Turn any before-and-after Word doc, plain text file, web page, or PDF into one double-click review web page: see what changed on the left, why it changed on the right, and sync your review right back into the same file.",
      hero_trust: "Source-available · Free for personal & noncommercial use · Runs 100% locally, files never uploaded",
      cta_howto: "Set up with your AI ↓",
      demo1_t: "Long-Form Essay",
      demo2_t: "Word Proposal",
      demo3_t: "LaTeX Paper",
      demo1_cap: "Switch diff layouts, filter margin notes, test Approved / Revise marks, and follow jump links",
      demo2_cap: "Native Word headings, lists, KPI tables, and Track Changes with pre-loaded review notes",
      demo3_cap: "Real LaTeX source diff with econometric equations, regression tables, and cross-section jumps",
      stage_open: "Open Full Screen ↗",
      howto_title: "No coding required: send this one message to your AI assistant",
      howto_lead: "All you need is an AI assistant that can read and write local files (Cursor, Claude Code, Codex, WorkBuddy, Trae, Tongyi Lingma, and more). Send the message below once—your AI checks your local environment automatically and helps install anything missing.",
      prompt_label: "One-time setup message (send to your AI assistant once)",
      prompt_hint: "The flags and filenames inside the box are written for your AI assistant—just copy and send as-is. If GitHub is unreachable, download the ZIP and tell your AI the folder path.",
      btn_copy: "Copy Message",
      btn_copy_short: "Copy",
      copied: "Copied ✓",
      loop_title: "How you and your AI work together across rounds",
      loop_lead: "Long documents rarely finish in one pass. All your approvals and notes stay inside the same web page from round to round, with no copy-pasting or extra export files.",
      loop1_title: "AI revises and gives you a review page",
      loop1_desc: "Ask your AI to edit your document as usual. It creates a single review web page: double-click to see highlighted changes on the left and clear reasons on the right.",
      loop2_title: "Review item by item or in batches",
      loop2_desc: "Click Approved on edits you like and both the highlight and margin card fade to light gray. Click Revise to leave inline notes, or use Multi-select and whole-thread/round controls to decide in batches.",
      loop3_title: "Auto-saves locally; one-click file auto-save",
      loop3_desc: "Every click and note saves instantly in the browser. Click Save Notes once in Chrome/Edge/Arc to silently write all future feedback back to the same HTML file with its exact filename preserved (Safari/Firefox export a single file).",
      loop4_title: "Hand off to AI or save a local archive",
      loop4_desc: "Click Hand off to AI in the top bar—the focused modal shows only the single prompt that fits your current progress. Revision rounds lock approved passages; once finalized, your AI saves a local checkpoint and sets the next diff starting point.",
      usage_title: "What to say to your AI in 4 everyday situations",
      use1_tab: "Review After Edits",
      use2_tab: "Review Multiple Rounds",
      use3_tab: "Compare Two Files",
      use4_tab: "Apply Review Notes",
      dev_note_prefix: "Looking for manual CLI flags or full documentation?",
      dev_note_link: "Read the GitHub README ↗",
      feat_title: "Every edit and reason, clear on one page",
      feat_lead: "Built for multi-round long-form editing, with minimal distraction so you can focus on reading and deciding.",
      feat1_t: "Read continuously across three layouts",
      feat1_d: "Switch between Inline, Side-by-Side, and Top-Bottom views without breaking paragraphs apart. Only actual changed words are highlighted, with red strikethrough for deletions.",
      feat2_t: "Six-color margin notes with unobtrusive top-bar filters",
      feat2_d: "Six distinct highlight colors pair body edits with margin reasons. Search and filters by stage, theme, or review status stay neatly tucked in the top bar.",
      feat3_t: "Verify deleted or moved paragraphs in one click",
      feat3_d: "Whole-paragraph deletions, additions, and cross-section moves state where they came from or went. Click once to jump and verify, then jump right back.",
      feat4_t: "Compare tables, images, and figures right in the page",
      feat4_d: "Word tables, local images, and LaTeX vector diagrams render directly inside the review HTML so cell changes and figures stay side by side without switching apps.",
      feat5_t: "One-click AI handoff & local draft checkpoints",
      feat5_d: "The top-bar Hand off to AI modal surfaces only the one prompt you need right now, catches unsaved notes, and lets your AI save local checkpoints without learning Git.",
      feat6_t: "Single offline file with automatic update notices",
      feat6_d: "Everything lives in one standalone HTML file that omits local file paths by default, works offline, and loads the math engine only when formulas are present. When online, the sidebar notifies you of new releases with a one-click AI upgrade prompt.",
      formats_title: "Compare almost any document you already write in",
      formats_lead: "No extra apps to install. Compare office files, web pages, e-books, notes, and papers directly, even across different formats.",
      fmt_word_t: "Microsoft Word",
      fmt_word_d: "Keeps headings, bold/italic, lists, and tables intact for modern and older Word files, reading final Track Changes text automatically.",
      fmt_md_t: "Notes & Academic Papers",
      fmt_md_d: "Supports popular note-taking and academic paper formats, preserving equations, tables, references, and inline before/after figures.",
      fmt_odt_t: "Other Office & Rich Text",
      fmt_odt_d: "Reads documents from LibreOffice, WPS, and Apple TextEdit cleanly without garbled text.",
      fmt_web_t: "Web Pages & E-books",
      fmt_web_d: "Strips away web clutter and keeps clean chapters in reading order.",
      fmt_tech_t: "Knowledge Bases & Docs",
      fmt_tech_d: "Recognizes section headings automatically and compares cleanly with any other format.",
      fmt_txt_t: "Plain Text & PDF",
      fmt_txt_d: "Reads plain text without garbled characters (auto-splitting very long drafts) and compares text-based PDFs (your AI prompts to install the parser on demand if missing; scanned PDFs require OCR first).",
      handoff_title: "Not just for AI drafts: easy to share with colleagues, advisors, or editors",
      handoff_lead: "No special tools to install and no long handoff emails. Send one self-contained web page showing the edits, the reasons, and all your review comments.",
      ho1_t: "Compare any two drafts directly",
      ho1_d: "No version-control setup needed—hand the old and new files to your AI to package into one review web page.",
      ho2_t: "Double-click to open anywhere",
      ho2_d: "Your reviewer needs no plugins or apps. Open in any browser, add comments, and write back or export the same file to return.",
      ho3_t: "Edits, reasons, and decisions in one place",
      ho3_d: "Approved and pending items are clear at a glance, whether reading section by section or by revision theme.",
      faq_title: "FAQ",
      faq1_q: "Is it free to use?",
      faq1_a: "Free for personal and noncommercial use, with source code publicly available on GitHub (PolyForm Noncommercial 1.0.0). Reselling or commercial use requires a separate license; contact hello@eunofield.com.",
      faq2_q: "Are my manuscripts ever uploaded to a server?",
      faq2_a: "Never. Diffing and HTML generation run 100% locally on your computer, producing a single offline HTML file that omits your local file paths by default.",
      faq3_q: "Do I need to install Python or other software myself first?",
      faq3_a: "No prep needed. Once you send the setup message to your AI assistant, it checks your local environment automatically and walks you through installing anything missing (macOS and Windows supported).",
      faq4_q: "Can I use it without a file-capable AI assistant?",
      faq4_a: "Using a file-capable AI assistant is the smoothest path; if you are comfortable with a terminal, you can also run the script directly following the GitHub README.",
      faq5_q: "What are the limits for comparing PDFs?",
      faq5_a: "Text-based PDFs are supported directly—if the local PDF parser is missing, your AI offers to install it the first time you compare a PDF. Image-only scanned PDFs need OCR first.",
      faq6_q: "How do I update when new features arrive?",
      faq6_a: "Review pages notify you automatically when a newer version is available. Just ask your AI assistant to update AI Doc Diff—your existing manuscripts and review notes stay untouched.",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (PolyForm Noncommercial 1.0.0)",
      footer_stage: "Live Demo",
      footer_demo: "Full-Screen Demo",
      footer_skill: "AI Guide (SKILL.md)",
      footer_version: "Version Manifest",
      tour_dock_label: "▶ Guided Tour",
      tour_pill_0: "1. Views",
      tour_pill_1: "2. Approve",
      tour_pill_2: "3. Jump",
      tour_pill_3: "4. Tables",
      tour_pill_4: "5. Hand off",
      tour_collapse: "Hide Guide",
      tour_expand: "Show Guide",
      tour_badge_idle: "5-Step Guide",
      tour_intro: "Click any step above to highlight that feature live in the demo below—or explore freely.",
      tour_start_step: "Start Step 1",
      tour_prev: "Previous",
      tour_next: "Next",
      tour_done: "Done",
      footer_support: "Support"
    }
  };

  var currentLang = "zh";
  var currentDemo = 0;
  var currentScenario = 0;

  function applyDemo(idx) {
    if (!DEMOS[idx]) idx = 0;
    currentDemo = idx;
    var item = DEMOS[idx];
    var frame = document.getElementById("live-demo-frame");
    var openLink = document.getElementById("stage-open-link");
    var caption = document.getElementById("stage-caption");
    var embedSrc = item.src + "?embed=1&v=20261223a";
    if (frame && frame.getAttribute("src") !== embedSrc) {
      frame.setAttribute("src", embedSrc);
    }
    if (openLink) openLink.setAttribute("href", item.src);
    if (caption && COPY[currentLang] && COPY[currentLang][item.capKey]) {
      caption.textContent = COPY[currentLang][item.capKey];
    }
    var stagePanel = document.getElementById("stage-panel");
    var tabs = document.querySelectorAll(".stage-tab");
    for (var i = 0; i < tabs.length; i++) {
      var active = i === idx;
      tabs[i].classList.toggle("is-active", active);
      tabs[i].setAttribute("aria-selected", active ? "true" : "false");
      tabs[i].setAttribute("tabindex", active ? "0" : "-1");
    }
    if (stagePanel && tabs[idx]) {
      stagePanel.setAttribute("aria-labelledby", tabs[idx].id);
    }
  }

  function applyLang(lang) {
    if (!COPY[lang]) lang = "zh";
    currentLang = lang;
    var dict = COPY[lang];
    document.documentElement.lang = lang === "zh" ? "zh-Hans" : "en";
    document.title = dict.page_title;

    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && dict.meta_desc) metaDesc.setAttribute("content", dict.meta_desc);
    var frame = document.getElementById("live-demo-frame");
    if (frame && dict.iframe_title) frame.setAttribute("title", dict.iframe_title);
    var brand = document.querySelector(".brand-group");
    if (brand && dict.aria_home) brand.setAttribute("aria-label", dict.aria_home);
    var nav = document.querySelector(".site-nav");
    if (nav && dict.aria_nav) nav.setAttribute("aria-label", dict.aria_nav);
    var langGrp = document.querySelector(".lang-switch");
    if (langGrp && dict.aria_lang) langGrp.setAttribute("aria-label", dict.aria_lang);
    var stageShell = document.querySelector(".stage-shell");
    if (stageShell && dict.aria_stage) stageShell.setAttribute("aria-label", dict.aria_stage);
    var stageTabs = document.querySelector(".stage-tabs");
    if (stageTabs && dict.aria_stage_tabs) stageTabs.setAttribute("aria-label", dict.aria_stage_tabs);
    var scTabs = document.querySelector(".scenario-tabs");
    if (scTabs && dict.aria_scenario_tabs) scTabs.setAttribute("aria-label", dict.aria_scenario_tabs);

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      if (key && dict[key] !== undefined) {
        nodes[i].textContent = dict[key];
      }
    }

    var promptEl = document.getElementById("agent-prompt-text");
    if (promptEl) promptEl.textContent = PROMPTS[lang];

    var scEl = document.getElementById("scenario-prompt-text");
    if (scEl) scEl.textContent = SCENARIOS[lang][currentScenario] || SCENARIOS[lang][0];

    var caption = document.getElementById("stage-caption");
    var item = DEMOS[currentDemo] || DEMOS[0];
    if (caption && dict[item.capKey]) {
      caption.textContent = dict[item.capKey];
    }

    var btns = document.querySelectorAll(".lang-option");
    for (var j = 0; j < btns.length; j++) {
      var active = btns[j].getAttribute("data-lang") === lang;
      btns[j].classList.toggle("is-active", active);
      btns[j].setAttribute("aria-pressed", active ? "true" : "false");
    }

    if (typeof renderTourBar === "function") renderTourBar();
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

  function wireTablistKeyboard(tabs, onSelect) {
    for (var i = 0; i < tabs.length; i++) {
      (function (tab, idx) {
        tab.addEventListener("keydown", function (e) {
          var nextIdx = -1;
          if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
          else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
          else if (e.key === "Home") nextIdx = 0;
          else if (e.key === "End") nextIdx = tabs.length - 1;
          if (nextIdx >= 0) {
            e.preventDefault();
            onSelect(nextIdx);
            tabs[nextIdx].focus();
          }
        });
      })(tabs[i], i);
    }
  }

  function initStageTabs() {
    var tabs = document.querySelectorAll(".stage-tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () {
        var idx = parseInt(this.getAttribute("data-demo-idx"), 10) || 0;
        applyDemo(idx);
      });
    }
    wireTablistKeyboard(tabs, applyDemo);
  }

  function applyScenario(idx) {
    var tabs = document.querySelectorAll(".scenario-tab");
    var out = document.getElementById("scenario-prompt-text");
    var panel = document.getElementById("scenario-panel");
    currentScenario = idx;
    for (var j = 0; j < tabs.length; j++) {
      var active = j === idx;
      tabs[j].classList.toggle("is-active", active);
      tabs[j].setAttribute("aria-selected", active ? "true" : "false");
      tabs[j].setAttribute("tabindex", active ? "0" : "-1");
    }
    if (panel && tabs[idx]) panel.setAttribute("aria-labelledby", tabs[idx].id);
    if (out) out.textContent = SCENARIOS[currentLang][idx] || SCENARIOS[currentLang][0];
  }

  function initScenarioTabs() {
    var tabs = document.querySelectorAll(".scenario-tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () {
        var idx = parseInt(this.getAttribute("data-scenario"), 10) || 0;
        applyScenario(idx);
      });
    }
    wireTablistKeyboard(tabs, applyScenario);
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

  function announceLive(msg) {
    var live = document.getElementById("a11y-live");
    if (!live) return;
    live.textContent = "";
    setTimeout(function () { live.textContent = msg; }, 10);
  }

  function copyText(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { onDone(true); }, function () {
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
    var ok = false;
    try {
      ok = !!document.execCommand("copy");
    } catch (_) {}
    document.body.removeChild(ta);
    onDone(ok);
  }

  function initCopyButtons() {
    var buttons = document.querySelectorAll("[data-copy-target]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function () {
        var btn = this;
        var target = document.getElementById(btn.getAttribute("data-copy-target"));
        if (!target) return;
        var key = btn.getAttribute("data-i18n") || "btn_copy";
        copyText(target.textContent, function (ok) {
          var label = ok ? COPY[currentLang].copied : COPY[currentLang].copy_failed;
          btn.textContent = label;
          announceLive(label);
          if (btn._copyTimer) clearTimeout(btn._copyTimer);
          btn._copyTimer = setTimeout(function () {
            btn.textContent = COPY[currentLang][key] || COPY[currentLang].btn_copy;
            btn._copyTimer = null;
          }, 1600);
        });
      });
    }
  }

  var TOUR_STEPS = [
    {
      demoIdx: 0,
      action: "layout",
      zh: "已为你切到「左右分栏」视图——点上方绿框标出的「对照」按钮，可随时在行内标改、左右分栏和上下对照之间切换。",
      en: "Switched to Side-by-Side view—click the highlighted Layout menu in the toolbar anytime to switch between Inline, Side-by-Side, and Top-Bottom."
    },
    {
      demoIdx: 0,
      action: "accept",
      zh: "试试点击绿框标出的旁注卡片里的「✓ 接受」：正文高亮和旁注卡片会立刻同步变浅灰，让你专心看还没审的改动。",
      en: "Try clicking Approved on the highlighted margin card: both the text highlight and card fade to light gray so your eyes stay on pending edits."
    },
    {
      demoIdx: 2,
      action: "jump",
      zh: "已切到「学术论文 LaTeX」——点绿框卡片里的跳转按钮，可直接跳到挪动后的章节核实，看完还能一键回到原处。",
      en: "Switched to the LaTeX paper demo—click the jump link on the highlighted card to verify moved text across sections, then jump right back."
    },
    {
      demoIdx: 1,
      action: "table",
      zh: "已切到「Word 商业方案」——原有标题、列表与数据表格都直接保留在网页里对比，不用在 Word 和浏览器之间来回切。",
      en: "Switched to the Word proposal demo—headings, lists, and KPI tables stay intact right inside the review page."
    },
    {
      demoIdx: 0,
      action: "handoff",
      zh: "审完稿后点顶栏绿框标出的「💾 保存批注」写回网页，再点「📋 交给 AI」一键复制指令，就能让 AI 按你的意见继续改。",
      en: "When finished, click Save Notes to write feedback back to this HTML, then click Hand off to AI to copy the exact next-round prompt."
    }
  ];

  var tourExpanded = true;
  var tourStep = -1;
  var pendingTourAction = null;

  function sendTourAction(action, stepIdx) {
    var frame = document.getElementById("live-demo-frame");
    if (!frame || !frame.contentWindow) return;
    var payload = { type: "ai-doc-diff-tour", step: action, lang: currentLang };
    if (typeof stepIdx === "number" && TOUR_STEPS[stepIdx]) {
      var st = TOUR_STEPS[stepIdx];
      var dict = COPY[currentLang] || COPY.zh;
      payload.stepNum = stepIdx + 1;
      payload.total = TOUR_STEPS.length;
      payload.title = dict["tour_pill_" + stepIdx] || "";
      payload.body = currentLang === "en" ? st.en : st.zh;
    }
    try {
      frame.contentWindow.postMessage(payload, "*");
    } catch (_) {}
  }

  function renderTourBar() {
    var dock = document.getElementById("stage-tour-dock");
    var detail = document.getElementById("stage-tour-detail");
    var toggleBtn = document.getElementById("stage-tour-toggle");
    var badge = document.getElementById("stage-tour-badge");
    var txt = document.getElementById("stage-tour-text");
    var prevBtn = document.getElementById("stage-tour-prev");
    var nextBtn = document.getElementById("stage-tour-next");
    var pills = document.querySelectorAll(".tour-step-pill");
    var dict = COPY[currentLang] || COPY.zh;
    if (!dock || !detail) return;

    dock.classList.toggle("is-collapsed", !tourExpanded);
    detail.hidden = !tourExpanded;
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", tourExpanded ? "true" : "false");
      toggleBtn.textContent = tourExpanded ? dict.tour_collapse : dict.tour_expand;
    }

    for (var i = 0; i < pills.length; i++) {
      var pIdx = parseInt(pills[i].getAttribute("data-tour-step"), 10);
      pills[i].classList.toggle("is-active", pIdx === tourStep);
    }

    if (tourStep < 0) {
      if (badge) badge.textContent = dict.tour_badge_idle;
      if (txt) txt.textContent = dict.tour_intro;
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.textContent = dict.tour_start_step;
      return;
    }

    var item = TOUR_STEPS[tourStep] || TOUR_STEPS[0];
    if (badge) badge.textContent = (tourStep + 1) + " / " + TOUR_STEPS.length;
    if (txt) txt.textContent = currentLang === "en" ? item.en : item.zh;
    if (prevBtn) prevBtn.disabled = tourStep <= 0;
    if (nextBtn) nextBtn.textContent = tourStep >= TOUR_STEPS.length - 1 ? dict.tour_done : dict.tour_next;
  }

  function goTourStep(stepIdx) {
    if (stepIdx < 0 || stepIdx >= TOUR_STEPS.length) {
      resetTour(false);
      return;
    }
    tourExpanded = true;
    tourStep = stepIdx;
    var item = TOUR_STEPS[tourStep];
    var frame = document.getElementById("live-demo-frame");
    var targetEmbedSrc = DEMOS[item.demoIdx].src + "?embed=1&v=20261223a";
    var needReload = frame && frame.getAttribute("src") !== targetEmbedSrc;
    if (needReload) {
      pendingTourAction = { action: item.action, idx: tourStep };
      applyDemo(item.demoIdx);
    } else {
      pendingTourAction = null;
      sendTourAction(item.action, tourStep);
    }
    renderTourBar();
  }

  function resetTour(collapse) {
    tourStep = -1;
    if (collapse) tourExpanded = false;
    pendingTourAction = null;
    sendTourAction("clear");
    renderTourBar();
  }

  function initDemoJumpLinks() {
    function flushPendingTour() {
      if (!pendingTourAction) return;
      var p = pendingTourAction;
      pendingTourAction = null;
      setTimeout(function () { sendTourAction(p.action, p.idx); }, 180);
    }
    var frame = document.getElementById("live-demo-frame");
    if (frame) {
      frame.addEventListener("load", flushPendingTour);
    }
    window.addEventListener("message", function (ev) {
      var d = ev && ev.data;
      if (!d) return;
      if (d.type === "ai-doc-diff-demo-ready") {
        flushPendingTour();
      } else if (d.type === "ai-doc-diff-tour-dismiss") {
        resetTour(false);
      }
    });
    var toggleBtn = document.getElementById("stage-tour-toggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", function () {
        if (tourExpanded) {
          resetTour(true);
        } else {
          tourExpanded = true;
          renderTourBar();
        }
      });
    }
    var prevBtn = document.getElementById("stage-tour-prev");
    if (prevBtn) prevBtn.addEventListener("click", function () { goTourStep(tourStep - 1); });
    var nextBtn = document.getElementById("stage-tour-next");
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        if (tourStep < 0) goTourStep(0);
        else goTourStep(tourStep + 1);
      });
    }

    var pills = document.querySelectorAll(".tour-step-pill");
    for (var i = 0; i < pills.length; i++) {
      pills[i].addEventListener("click", function () {
        var stepIdx = parseInt(this.getAttribute("data-tour-step"), 10) || 0;
        goTourStep(stepIdx);
      });
    }
    renderTourBar();
  }

  initHeaderScroll();
  initStageTabs();
  initScenarioTabs();
  initLang();
  initCopyButtons();
  initDemoJumpLinks();
})();
